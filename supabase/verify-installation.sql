-- BRO Supabase installation check (read-only).
-- Run this in Supabase SQL Editor. Every row should return READY.

-- 1) Required tables
select 'table' as kind, name,
       case when to_regclass('public.'||name) is null then 'MISSING' else 'READY' end as status
from unnest(array[
  'profiles','threads','messages','waves','world_messages','player_presence',
  'voice_calls','voice_signals','admins','push_subscriptions','push_deliveries',
  'notification_settings','notification_jobs','game_content','city_seats',
  'entertainment_settings','concert_events','concert_members','venue_presence'
]) as names(name)
order by name;

-- 2) Required extensions
select 'extension' as kind, name,
       case when exists(select 1 from pg_extension where extname=name) then 'READY' else 'MISSING' end as status
from unnest(array['pgcrypto','pg_cron','pg_net']) as names(name)
order by name;

-- 3) Required functions and their exact signatures
select 'function' as kind, signature,
       case when to_regprocedure(signature) is null then 'MISSING' else 'READY' end as status
from unnest(array[
  'public.is_admin()',
  'public.update_player_presence(real,real,real,real,text,text)',
  'public.positions_snapshot(text,integer,integer)',
  'public.online_players_near(text,real,real)',
  'public.start_voice_call(uuid)',
  'public.set_voice_call(uuid,text)',
  'public.send_voice_signal(uuid,jsonb)',
  'public.send_group_call_event(uuid,text,jsonb)',
  'public.admin_notification_settings()',
  'public.admin_save_notification_settings(boolean,boolean,integer,integer)',
  'public.mark_messages_read(uuid,bigint)',
  'public.notification_claim_jobs(integer)',
  'public.notification_job_payload(bigint,uuid)',
  'public.notification_finish_job(bigint,uuid,text,text)',
  'public.notification_dispatch_configured()',
  'public.wake_notification_dispatch()',
  'public.admin_read_game_content()',
  'public.admin_save_game_content(jsonb,bigint,boolean)',
  'public.entertainment_catalog()',
  'public.table_action(text,text,real,real,real)'
]) as functions(signature)
order by signature;

-- 4) Required triggers
select 'trigger' as kind, tgname as name, c.relname as table_name,
       case when t.tgenabled <> 'D' then 'READY' else 'DISABLED' end as status
from pg_trigger t
join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
where not t.tgisinternal
  and n.nspname='public'
  and tgname in (
    'notify_private_message','notify_private_call','rt_message','rt_wave','rt_call','rt_signal',
    'on_auth_user_created','event_catalog_changed','club_catalog_changed'
  )
order by table_name,name;

-- 5) Notification settings currently stored in the database.
-- The temporary result keeps this checker running even before notifications.sql.
create temporary table bro_notification_setting_check(
  kind text, push_enabled boolean, call_enabled boolean,
  first_reminder_minutes integer, second_reminder_minutes integer,
  updated_at timestamptz, status text
) on commit drop;
do $$
begin
  if to_regclass('public.notification_settings') is null then
    insert into bro_notification_setting_check(kind,status)
    values('setting','MISSING');
  else
    execute $q$
      insert into bro_notification_setting_check(kind,push_enabled,call_enabled,first_reminder_minutes,second_reminder_minutes,updated_at,status)
      select 'setting',push_enabled,call_enabled,message_reminder_minutes,message_second_reminder_minutes,updated_at,'READY'
      from public.notification_settings where id=true
    $q$;
  end if;
end $$;
select * from bro_notification_setting_check;

-- 6) Cron jobs. These rows are required for background delivery and 7-day cleanup.
-- If this query errors because cron.job is missing, pg_cron was not installed.
select 'cron' as kind, jobname, schedule, active,
       case when active then 'READY' else 'DISABLED' end as status
from cron.job
where jobname in ('bro-unread-notifications','private-message-retention')
order by jobname;

-- 7) Notification dispatch secrets are checked without revealing their values.
select 'vault' as kind, secret_name,
       case when exists(select 1 from vault.decrypted_secrets where name=secret_name) then 'READY' else 'MISSING' end as status
from unnest(array['bro_notification_dispatch_secret','bro_notification_dispatch_url']) as secrets(secret_name)
order by secret_name;
