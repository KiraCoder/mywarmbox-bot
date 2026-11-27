-- One row per bot reply: tokens used and the cost in USD (for the AI cost block in analytics).
create table if not exists bot_runs (
  id              bigint generated always as identity primary key,
  conversation_id uuid references conversations(id) on delete set null,
  model           text not null,
  api_calls       integer not null default 1,
  input_tokens    integer not null default 0,
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  output_tokens   integer not null default 0,
  cost_usd        numeric(10,5) not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists bot_runs_created_idx on bot_runs (created_at);
alter table bot_runs enable row level security;
grant select, insert, update, delete on bot_runs to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on bot_runs from anon, authenticated;
