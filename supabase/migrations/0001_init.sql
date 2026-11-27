-- MyWarmBox CRM + bot schema.
-- Every table has RLS enabled and NO policies: only the server (service role key)
-- can read or write. The browser never talks to the database directly.

create extension if not exists pgcrypto;

-- ───────────────────────── Products ─────────────────────────
create table if not exists products (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,                 -- Russian name
  name_ky          text,                          -- Kyrgyz name (optional)
  description      text,                          -- Russian description (what's inside the box)
  description_ky   text,                          -- Kyrgyz description (optional)
  price            numeric(12,2) not null check (price >= 0),          -- selling price, KGS
  cost_price       numeric(12,2) not null default 0 check (cost_price >= 0),     -- what the contents cost
  packaging_cost   numeric(12,2) not null default 0 check (packaging_cost >= 0), -- box, ribbon, card…
  stock            integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 2,
  photo_url        text,
  active           boolean not null default true,  -- inactive = hidden from the bot
  sort             integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ───────────────────────── Conversations ─────────────────────────
create table if not exists conversations (
  id                 uuid primary key default gen_random_uuid(),
  channel            text not null check (channel in ('instagram','whatsapp','threads')),
  external_id        text not null,             -- IG scoped id / WhatsApp phone
  username           text,                      -- @handle on Instagram
  display_name       text,
  language           text not null default 'ru' check (language in ('ru','ky')),
  history            jsonb not null default '[]'::jsonb,  -- Claude message history (no thinking blocks)
  bot_paused_until   timestamptz,               -- owner took over the chat
  needs_human        boolean not null default false,
  processing_until   timestamptz,               -- lock so two replies never run at once
  last_customer_message_at timestamptz,
  last_message_preview text,
  customer_message_count integer not null default 0,
  order_count        integer not null default 0,
  created_at         timestamptz not null default now(),
  unique (channel, external_id)
);

create table if not exists messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references conversations(id) on delete cascade,
  role            text not null check (role in ('customer','bot','owner')),
  text            text,
  media           jsonb,                      -- [{type:'image', url|wa_media_id}]
  external_id     text,                       -- platform message id
  handled         boolean not null default false,  -- customer msg already answered by bot
  created_at      timestamptz not null default now()
);
create index if not exists messages_conv_idx on messages (conversation_id, id);

-- ───────────────────────── Orders ─────────────────────────
create table if not exists orders (
  id               bigint generated always as identity (start with 1001) primary key,
  channel          text not null check (channel in ('instagram','whatsapp','threads','manual')),
  conversation_id  uuid references conversations(id) on delete set null,
  customer_handle  text,       -- @instagram or phone
  customer_name    text,
  phone            text,
  city             text,
  region_type      text check (region_type in ('bishkek','osh','region','pickup')),
  address          text,
  delivery_method  text check (delivery_method in ('yandex','courier','pickup')),
  delivery_date    text,       -- free text: "завтра до 18:00"
  gift_note        text,       -- postcard text / recipient info
  delivery_fee     numeric(12,2) not null default 0,   -- charged to the customer
  delivery_cost    numeric(12,2) not null default 0,   -- paid by the business (free delivery etc.)
  discount         numeric(12,2) not null default 0,
  items_total      numeric(12,2) not null default 0,
  total            numeric(12,2) not null default 0,   -- items_total - discount + delivery_fee
  cost_total       numeric(12,2) not null default 0,   -- sum(unit_cost * qty)
  status           text not null default 'new'
                   check (status in ('new','confirmed','shipped','delivered','cancelled')),
  source           text not null default 'unknown' check (source in ('ad','organic','repeat','unknown')),
  created_by       text not null default 'bot' check (created_by in ('bot','owner')),
  note             text,
  created_at       timestamptz not null default now(),
  cancelled_at     timestamptz
);
create index if not exists orders_created_idx on orders (created_at);
create index if not exists orders_conversation_idx on orders (conversation_id);

create table if not exists order_items (
  id           bigint generated always as identity primary key,
  order_id     bigint not null references orders(id) on delete cascade,
  product_id   uuid references products(id) on delete set null,
  product_name text not null,
  qty          integer not null check (qty > 0),
  unit_price   numeric(12,2) not null,
  unit_cost    numeric(12,2) not null
);
create index if not exists order_items_order_idx on order_items (order_id);
create index if not exists order_items_product_idx on order_items (product_id);

create table if not exists stock_movements (
  id         bigint generated always as identity primary key,
  product_id uuid not null references products(id) on delete cascade,
  delta      integer not null,
  reason     text not null check (reason in ('order','cancel','restock','correction')),
  order_id   bigint references orders(id) on delete set null,
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists stock_movements_product_idx on stock_movements (product_id);
create index if not exists stock_movements_order_idx on stock_movements (order_id);

-- ───────────────────────── Expenses ─────────────────────────
create table if not exists expenses (
  id         bigint generated always as identity primary key,
  spent_on   date not null default ((now() at time zone 'Asia/Bishkek')::date),
  category   text not null check (category in ('ads','purchase','packaging','delivery','salary','rent','other')),
  platform   text check (platform in ('instagram','threads','whatsapp','other')),
  campaign   text,
  amount     numeric(12,2) not null check (amount > 0),
  -- optional ad results, typed from Meta Ads Manager
  ad_reach   integer,
  ad_clicks  integer,
  ad_messages integer,
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_idx on expenses (spent_on);

-- ───────────────────────── Settings & dedupe ─────────────────────────
create table if not exists settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists processed_events (
  id         text primary key,
  created_at timestamptz not null default now()
);

alter table products         enable row level security;
alter table conversations    enable row level security;
alter table messages         enable row level security;
alter table orders           enable row level security;
alter table order_items      enable row level security;
alter table stock_movements  enable row level security;
alter table expenses         enable row level security;
alter table settings         enable row level security;
alter table processed_events enable row level security;

-- ───────────────────────── Functions ─────────────────────────

-- Create an order and take the items out of stock, all-or-nothing.
-- p: { channel, conversation_id, customer_handle, customer_name, phone, city, region_type,
--      address, delivery_method, delivery_date, gift_note, delivery_fee, delivery_cost,
--      discount, source, created_by, note, items: [{product_id, qty}] }
-- Raises 'OUT_OF_STOCK:<name>:<available>' or 'PRODUCT_NOT_FOUND:<id>'.
create or replace function create_order(p jsonb) returns orders
language plpgsql security definer set search_path = public as $$
declare
  v_order orders;
  v_item jsonb;
  v_prod products;
  v_qty int;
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

    update products set stock = stock - v_qty, updated_at = now() where id = v_prod.id;
    insert into stock_movements (product_id, delta, reason, order_id)
      values (v_prod.id, -v_qty, 'order', v_order.id);
    insert into order_items (order_id, product_id, product_name, qty, unit_price, unit_cost)
      values (v_order.id, v_prod.id, v_prod.name, v_qty, v_prod.price,
              v_prod.cost_price + v_prod.packaging_cost);

    v_items_total := v_items_total + v_prod.price * v_qty;
    v_cost_total  := v_cost_total + (v_prod.cost_price + v_prod.packaging_cost) * v_qty;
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

-- Cancel an order and put its items back in stock (only once).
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
      update products set stock = stock + v_item.qty, updated_at = now() where id = v_item.product_id;
      insert into stock_movements (product_id, delta, reason, order_id)
        values (v_item.product_id, v_item.qty, 'cancel', p_order_id);
    end if;
  end loop;

  update orders set status = 'cancelled', cancelled_at = now() where id = p_order_id
  returning * into v_order;
  return v_order;
end $$;

-- Manual stock change from the CRM (restock or correction).
create or replace function adjust_stock(p_product_id uuid, p_delta int, p_reason text, p_note text)
returns products language plpgsql security definer set search_path = public as $$
declare v_prod products;
begin
  update products set stock = stock + p_delta, updated_at = now()
  where id = p_product_id and stock + p_delta >= 0
  returning * into v_prod;
  if not found then raise exception 'STOCK_WOULD_BE_NEGATIVE'; end if;
  insert into stock_movements (product_id, delta, reason, note) values (p_product_id, p_delta, p_reason, p_note);
  return v_prod;
end $$;

-- Take the per-conversation reply lock. Returns true when acquired.
create or replace function acquire_conversation_lock(p_id uuid, p_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update conversations set processing_until = now() + make_interval(secs => p_seconds)
  where id = p_id and (processing_until is null or processing_until < now());
  return found;
end $$;

revoke execute on function create_order(jsonb) from public, anon, authenticated;
revoke execute on function cancel_order(bigint) from public, anon, authenticated;
revoke execute on function adjust_stock(uuid, int, text, text) from public, anon, authenticated;
revoke execute on function acquire_conversation_lock(uuid, int) from public, anon, authenticated;

-- Public bucket for product photos (the bot sends these URLs to customers).
insert into storage.buckets (id, name, public) values ('products', 'products', true)
on conflict (id) do nothing;

-- Newer Supabase projects grant no table access by default, not even to service_role.
-- Only the server (service_role) may touch the data; browsers (anon/authenticated) get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function create_order(jsonb), cancel_order(bigint), adjust_stock(uuid, int, text, text), acquire_conversation_lock(uuid, int) to service_role;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
