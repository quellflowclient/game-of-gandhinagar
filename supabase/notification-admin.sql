-- BRO notification controls. Run after notifications.sql.
create table if not exists public.notification_settings (
  id boolean primary key default true check(id),
  push_enabled boolean not null default true,
  call_enabled boolean not null default true,
  message_reminder_minutes integer not null default 120 check(message_reminder_minutes between 0 and 10080),
  email_enabled boolean not null default true,
  email_delay_minutes integer not null default 300 check(email_delay_minutes between 0 and 10080),
  updated_at timestamptz not null default now()
);
insert into public.notification_settings(id) values(true) on conflict(id) do nothing;
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from public, anon, authenticated;

create or replace function public.admin_notification_settings() returns jsonb
language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return (select to_jsonb(s) - 'id' from public.notification_settings s where s.id=true);
end $$;

create or replace function public.admin_save_notification_settings(
  ppush_enabled boolean,
  pcall_enabled boolean,
  pmessage_reminder_minutes integer,
  pemail_enabled boolean,
  pemail_delay_minutes integer
) returns jsonb
language plpgsql security definer set search_path=public as $$
declare out_row public.notification_settings;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if pmessage_reminder_minutes not between 0 and 10080 or pemail_delay_minutes not between 0 and 10080 then
    raise exception 'Notification delay must be between 0 and 10080 minutes.';
  end if;
  update public.notification_settings set
    push_enabled=ppush_enabled, call_enabled=pcall_enabled,
    message_reminder_minutes=pmessage_reminder_minutes,
    email_enabled=pemail_enabled, email_delay_minutes=pemail_delay_minutes,
    updated_at=now()
  where id=true returning * into out_row;
  update public.notification_jobs j set due_at = case
    when j.stage='reminder' then m.created_at + make_interval(mins=>pmessage_reminder_minutes)
    when j.stage='email' then m.created_at + make_interval(mins=>pemail_delay_minutes)
    else j.due_at end
  from public.messages m
  where j.message_id=m.id and j.status in ('pending','processing') and j.stage in ('reminder','email');
  return (to_jsonb(out_row) - 'id');
end $$;

revoke all on function public.admin_notification_settings(), public.admin_save_notification_settings(boolean,boolean,integer,boolean,integer) from public, anon;
grant execute on function public.admin_notification_settings(), public.admin_save_notification_settings(boolean,boolean,integer,boolean,integer) to authenticated;
