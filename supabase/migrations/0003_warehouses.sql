-- Two warehouses (Bishkek, Osh) with separate stock per box.
-- Every order is fulfilled from exactly one warehouse; packaging cost follows the warehouse.

create table if not exists product_stock (
  product_id uuid not null references products(id) on delete cascade,
  warehouse  text not null check (warehouse in ('bishkek','osh')),
  stock      integer not null default 0 check (stock >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, warehouse)
);
alter table product_stock enable row level security;

-- Existing stock goes to Bishkek; every product gets both rows.
insert into product_stock (product_id, warehouse, stock)
  select id, 'bishkek', stock from products
on conflict do nothing;
insert into product_stock (product_id, warehouse, stock)
  select id, 'osh', 0 from products
on conflict do nothing;

alter table orders add column if not exists warehouse text not null default 'bishkek'
  check (warehouse in ('bishkek','osh'));
alter table stock_movements add column if not exists warehouse text not null default 'bishkek'
  check (warehouse in ('bishkek','osh'));

-- New products automatically get an empty row in both warehouses.
create or replace function products_init_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into product_stock (product_id, warehouse, stock) values (new.id, 'bishkek', 0), (new.id, 'osh', 0)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists products_init_stock on products;
create trigger products_init_stock after insert on products for each row execute function products_init_stock();

-- p.warehouse: 'bishkek' | 'osh' (required). p.charge_packaging: add packaging cost (default true).
-- Raises 'OUT_OF_STOCK:<name>:<left>:<warehouse>' when the chosen warehouse doesn't have enough.
create or replace function create_order(p jsonb) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item jsonb;
  v_prod products;
  v_left int;
  v_qty int;
  v_unit_cost numeric;
  v_wh text := coalesce(p->>'warehouse', 'bishkek');
  v_pack boolean := coalesce((p->>'charge_packaging')::boolean, true);
  v_items_total numeric := 0;
  v_cost_total numeric := 0;
begin
  if v_wh not in ('bishkek','osh') then raise exception 'BAD_WAREHOUSE'; end if;
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then
    raise exception 'NO_ITEMS';
  end if;

  insert into orders (channel, conversation_id, customer_handle, customer_name, phone, city,
                      region_type, address, delivery_method, delivery_date, gift_note,
                      delivery_fee, delivery_cost, discount, source, created_by, note, warehouse)
  values (p->>'channel', nullif(p->>'conversation_id','')::uuid, p->>'customer_handle',
          p->>'customer_name', p->>'phone', p->>'city', p->>'region_type', p->>'address',
          p->>'delivery_method', p->>'delivery_date', p->>'gift_note',
          coalesce((p->>'delivery_fee')::numeric,0), coalesce((p->>'delivery_cost')::numeric,0),
          coalesce((p->>'discount')::numeric,0), coalesce(p->>'source','unknown'),
          coalesce(p->>'created_by','bot'), p->>'note', v_wh)
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty <= 0 then raise exception 'BAD_QTY'; end if;

    select * into v_prod from products where id = (v_item->>'product_id')::uuid;
    if not found then raise exception 'PRODUCT_NOT_FOUND:%', v_item->>'product_id'; end if;

    select stock into v_left from product_stock
      where product_id = v_prod.id and warehouse = v_wh for update;
    if coalesce(v_left, 0) < v_qty then
      raise exception 'OUT_OF_STOCK:%:%:%', v_prod.name, coalesce(v_left, 0), v_wh;
    end if;

    v_unit_cost := v_prod.cost_price + case when v_pack then v_prod.packaging_cost else 0 end;

    update product_stock set stock = stock - v_qty, updated_at = now()
      where product_id = v_prod.id and warehouse = v_wh;
    insert into stock_movements (product_id, delta, reason, order_id, warehouse)
      values (v_prod.id, -v_qty, 'order', v_order.id, v_wh);
    insert into order_items (order_id, product_id, product_name, qty, unit_price, unit_cost)
      values (v_order.id, v_prod.id, v_prod.name, v_qty, v_prod.price, v_unit_cost);

    v_items_total := v_items_total + v_prod.price * v_qty;
    v_cost_total  := v_cost_total + v_unit_cost * v_qty;
  end loop;

  update orders set
    items_total = v_items_total,
    cost_total  = v_cost_total,
    total       = greatest(v_items_total - discount, 0) + delivery_fee
  where id = v_order.id
  returning * into v_order;

  if v_order.conversation_id is not null then
    update conversations set order_count = order_count + 1 where id = v_order.conversation_id;
  end if;

  return v_order;
end $$;

-- Cancel: put the items back into the warehouse the order came from (only once).
create or replace function cancel_order(p_order_id bigint) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item order_items;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status = 'cancelled' then return v_order; end if;

  for v_item in select * from order_items where order_id = p_order_id loop
    if v_item.product_id is not null then
      insert into product_stock (product_id, warehouse, stock) values (v_item.product_id, v_order.warehouse, v_item.qty)
      on conflict (product_id, warehouse) do update set stock = product_stock.stock + excluded.stock, updated_at = now();
      insert into stock_movements (product_id, delta, reason, order_id, warehouse)
        values (v_item.product_id, v_item.qty, 'cancel', p_order_id, v_order.warehouse);
    end if;
  end loop;

  update orders set status = 'cancelled', cancelled_at = now() where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- Manual stock change for one warehouse.
drop function if exists adjust_stock(uuid, int, text, text);
create or replace function adjust_stock(p_product_id uuid, p_warehouse text, p_delta int, p_reason text, p_note text)
returns product_stock language plpgsql security definer set search_path = public as $$
declare v_row product_stock;
begin
  insert into product_stock (product_id, warehouse, stock) values (p_product_id, p_warehouse, 0)
  on conflict do nothing;
  update product_stock set stock = stock + p_delta, updated_at = now()
  where product_id = p_product_id and warehouse = p_warehouse and stock + p_delta >= 0
  returning * into v_row;
  if not found then raise exception 'STOCK_WOULD_BE_NEGATIVE'; end if;
  insert into stock_movements (product_id, delta, reason, note, warehouse)
    values (p_product_id, p_delta, p_reason, p_note, p_warehouse);
  return v_row;
end $$;

revoke execute on function create_order(jsonb) from public, anon, authenticated;
revoke execute on function cancel_order(bigint) from public, anon, authenticated;
revoke execute on function adjust_stock(uuid, text, int, text, text) from public, anon, authenticated;
revoke execute on function products_init_stock() from public, anon, authenticated;
grant execute on function create_order(jsonb), cancel_order(bigint), adjust_stock(uuid, text, int, text, text) to service_role;
grant select, insert, update, delete on product_stock to service_role;
revoke all on product_stock from anon, authenticated;

-- products.stock is no longer used (stock lives in product_stock per warehouse).
alter table products alter column stock set default 0;
