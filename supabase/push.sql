-- Run once after schema.sql. Endpoints and encryption keys stay server-only.
create table if not exists public.push_subscriptions (
  endpoint text primary key check(length(endpoint)<2048),
  user_id uuid not null references public.profiles(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;
create table if not exists public.push_deliveries (
  event_key text primary key,
  created_at timestamptz not null default now()
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;
grant all on public.push_deliveries to service_role;
-- Optional periodic maintenance: delete from push_deliveries where created_at < now()-interval '7 days';
