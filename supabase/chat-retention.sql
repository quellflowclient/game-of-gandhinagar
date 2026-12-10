-- Run once on the live Supabase project after schema.sql.
-- Private message bodies disappear after seven days; accepted connection rows
-- remain so the chat list still shows the relationship and can receive a new
-- message later.
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.cleanup_private_chat_retention()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.messages
  where created_at < now() - interval '7 days';
$$;

do $retention$
declare old_job bigint;
begin
  select jobid into old_job from cron.job where jobname = 'private-message-retention' limit 1;
  if old_job is not null then perform cron.unschedule(old_job); end if;
  perform cron.schedule(
    'private-message-retention',
    '15 3 * * *',
    $$select public.cleanup_private_chat_retention();$$
  );
end $retention$;
