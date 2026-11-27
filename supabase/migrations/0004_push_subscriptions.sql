-- Web push subscriptions: one row per phone/browser where the owner enabled notifications.
create table if not exists push_subscriptions (
  endpoint    text primary key,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);
alter table push_subscriptions enable row level security;
grant select, insert, update, delete on push_subscriptions to service_role;
revoke all on push_subscriptions from anon, authenticated;
