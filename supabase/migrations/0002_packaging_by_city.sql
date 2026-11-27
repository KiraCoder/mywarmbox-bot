-- Packaging is paid in some cities (Bishkek) and free in others (Osh: packed in-house).
-- create_order now takes p.charge_packaging (default true): when false, the box's
-- packaging_cost is not added to the order's cost.
create or replace function create_order(p jsonb) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item jsonb;
  v_prod products;
  v_qty int;
  v_unit_cost numeric;
  v_pack boolean := coalesce((p->>'charge_packaging')::boolean, true);
  v_items_total numeric := 0;
  v_cost_total numeric := 0;
begin
  if jsonb_array_length(coalesce(p->'items','[]'::jsonb)) = 0 then
    raise exception 'NO_ITEMS';
  end if;

  insert into orders (channel, conversation_id, customer_handle, customer_name, phone, city,
                      region_type, address, delivery_method, delivery_date, gift_note,
                      delivery_fee, delivery_cost, discount, source, created_by, note)
  values (p->>'channel', nullif(p->>'conversation_id','')::uuid, p->>'customer_handle',
          p->>'customer_name', p->>'phone', p->>'city', p->>'region_type', p->>'address',
          p->>'delivery_method', p->>'delivery_date', p->>'gift_note',
          coalesce((p->>'delivery_fee')::numeric,0), coalesce((p->>'delivery_cost')::numeric,0),
          coalesce((p->>'discount')::numeric,0), coalesce(p->>'source','unknown'),
          coalesce(p->>'created_by','bot'), p->>'note')
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty <= 0 then raise exception 'BAD_QTY'; end if;

    select * into v_prod from products where id = (v_item->>'product_id')::uuid for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND:%', v_item->>'product_id'; end if;
    if v_prod.stock < v_qty then
      raise exception 'OUT_OF_STOCK:%:%', v_prod.name, v_prod.stock;
    end if;

    v_unit_cost := v_prod.cost_price + case when v_pack then v_prod.packaging_cost else 0 end;

    update products set stock = stock - v_qty, updated_at = now() where id = v_prod.id;
    insert into stock_movements (product_id, delta, reason, order_id)
      values (v_prod.id, -v_qty, 'order', v_order.id);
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

revoke execute on function create_order(jsonb) from public, anon, authenticated;
grant execute on function create_order(jsonb) to service_role;
