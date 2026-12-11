-- Durable private-message/call notifications. Only service_role may dispatch.
-- Apply after schema.sql, voice.sql and push.sql. Existing messages are not queued.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The admin migration adds this singleton. Keep a safe default here so the
-- notification functions also work during a rolling deployment.
create table if not exists public.notification_settings (
 id boolean primary key default true check(id),
 push_enabled boolean not null default true,
 call_enabled boolean not null default true,
 message_reminder_minutes integer not null default 120,
 message_second_reminder_minutes integer not null default 300 check(message_second_reminder_minutes between 0 and 10080),
 email_enabled boolean not null default true,
 email_delay_minutes integer not null default 300,
 updated_at timestamptz not null default now()
);
insert into public.notification_settings(id) values(true) on conflict(id) do nothing;
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from public, anon, authenticated;

alter table public.messages add column if not exists read_at timestamptz;
alter table public.notification_settings add column if not exists message_second_reminder_minutes integer not null default 300;
alter table public.notification_settings drop constraint if exists notification_settings_message_second_reminder_minutes_check;
alter table public.notification_settings add constraint notification_settings_message_second_reminder_minutes_check check(message_second_reminder_minutes between 0 and 10080);
create table if not exists public.notification_jobs (
 id bigint generated always as identity primary key,
 event_key text not null unique,
 kind text not null check(kind in ('message','call')),
 stage text not null check(stage in ('immediate','reminder','reminder_2','email')),
 recipient uuid not null references public.profiles(id) on delete cascade,
 message_id bigint references public.messages(id) on delete cascade,
 call_id uuid references public.voice_calls(id) on delete cascade,
 due_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','processing','sent','cancelled','failed')),
 attempts int not null default 0,
 lease_token uuid, lease_until timestamptz,
 sent_at timestamptz, last_error text,
 check((kind='message' and message_id is not null and call_id is null) or (kind='call' and call_id is not null and message_id is null and stage='immediate'))
);
create index if not exists notification_jobs_due on public.notification_jobs(due_at) where status in ('pending','processing');
create index if not exists notification_jobs_message on public.notification_jobs(message_id) where status in ('pending','processing');
alter table public.notification_jobs drop constraint if exists notification_jobs_stage_check;
alter table public.notification_jobs add constraint notification_jobs_stage_check check(stage in ('immediate','reminder','reminder_2','email'));
update public.notification_jobs set status='cancelled',lease_token=null,lease_until=null
 where stage='email' and status in ('pending','processing');
alter table public.notification_jobs enable row level security;
revoke all on public.notification_jobs from anon,authenticated;
grant all on public.notification_jobs to service_role;
grant usage,select on sequence public.notification_jobs_id_seq to service_role;

create or replace function public.notification_job_eligible(j public.notification_jobs) returns boolean
language sql stable security definer set search_path='' as $$
 select case when j.kind='message' then exists(
  select 1 from public.messages m join public.threads t on t.id=m.thread
  join public.profiles p on p.id=j.recipient join auth.users u on u.id=p.id
   where m.id=j.message_id and m.read_at is null and j.recipient in(t.a,t.b) and m.sender<>j.recipient
   and not public.is_blocked(m.sender,j.recipient)
   and j.stage in ('immediate','reminder','reminder_2')
   and (j.stage<>'reminder' or (select push_enabled and message_reminder_minutes>0 from public.notification_settings where id=true))
   and (j.stage<>'reminder_2' or (select push_enabled and message_second_reminder_minutes>0 from public.notification_settings where id=true))
 ) else exists(
  select 1 from public.voice_calls c where c.id=j.call_id and c.callee=j.recipient
   and c.status='ringing' and c.created_at>now()-interval '45 seconds' and not public.is_blocked(c.caller,c.callee)
   and (select push_enabled and call_enabled from public.notification_settings where id=true)
 ) end;
$$;

create or replace function public.wake_notification_dispatch() returns void
language plpgsql security definer set search_path='' as $$
declare secret text; endpoint text;
begin
 select decrypted_secret into secret from vault.decrypted_secrets where name='bro_notification_dispatch_secret' limit 1;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='bro_notification_dispatch_url' limit 1;
 if secret is null or endpoint is null then return; end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),body:='{}'::jsonb,timeout_milliseconds:=10000);
end $$;

create or replace function public.notification_dispatch_configured() returns boolean
language sql security definer set search_path='' as $$
 select exists(select 1 from vault.decrypted_secrets where name='bro_notification_dispatch_secret')
    and exists(select 1 from vault.decrypted_secrets where name='bro_notification_dispatch_url');
$$;

create or replace function public.enqueue_private_notification() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient_id uuid;
begin
 if tg_table_name='messages' then
  select case when a=new.sender then b else a end into recipient_id from public.threads where id=new.thread and new.sender in(a,b);
  if recipient_id is null then return new; end if;
  if (select push_enabled from public.notification_settings where id=true) then
    insert into public.notification_jobs(event_key,kind,stage,recipient,message_id,due_at)
    values ('message:'||new.id,'message','immediate',recipient_id,new.id,new.created_at) on conflict(event_key) do nothing;
  end if;
  if (select push_enabled and message_reminder_minutes>0 from public.notification_settings where id=true) then
    insert into public.notification_jobs(event_key,kind,stage,recipient,message_id,due_at)
    values ('message:'||new.id||':reminder','message','reminder',recipient_id,new.id,new.created_at+make_interval(mins=>(select message_reminder_minutes from public.notification_settings where id=true))) on conflict(event_key) do nothing;
  end if;
  if (select push_enabled and message_second_reminder_minutes>0 from public.notification_settings where id=true) then
    insert into public.notification_jobs(event_key,kind,stage,recipient,message_id,due_at)
    values ('message:'||new.id||':reminder_2','message','reminder_2',recipient_id,new.id,new.created_at+make_interval(mins=>(select message_second_reminder_minutes from public.notification_settings where id=true))) on conflict(event_key) do nothing;
  end if;
 else
  if new.status<>'ringing' then
   update public.notification_jobs set status='cancelled',lease_token=null,lease_until=null where call_id=new.id and status in('pending','processing');return new;
  end if;
  if (select push_enabled and call_enabled from public.notification_settings where id=true) then
    insert into public.notification_jobs(event_key,kind,stage,recipient,call_id,due_at)
     values('call:'||new.id,'call','immediate',new.callee,new.id,new.created_at) on conflict(event_key) do nothing;
  end if;
 end if;
 perform public.wake_notification_dispatch();return new;
end $$;
drop trigger if exists notify_private_message on public.messages;
create trigger notify_private_message after insert on public.messages for each row execute function public.enqueue_private_notification();
drop trigger if exists notify_private_call on public.voice_calls;
create trigger notify_private_call after insert or update of status on public.voice_calls for each row execute function public.enqueue_private_notification();

create or replace function public.mark_messages_read(other_user uuid,through_message bigint) returns void
language plpgsql security definer set search_path='' as $$
declare thread_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 select m.thread into thread_id from public.messages m join public.threads t on t.id=m.thread
  where m.id=through_message and m.sender=other_user and auth.uid() in(t.a,t.b) and other_user in(t.a,t.b) and other_user<>auth.uid();
 if thread_id is null then raise exception 'Message access required.'; end if;
 update public.messages set read_at=now() where thread=thread_id and sender=other_user and id<=through_message and read_at is null;
 update public.notification_jobs j set status='cancelled',lease_token=null,lease_until=null
  where j.recipient=auth.uid() and j.status in('pending','processing')
   and exists(select 1 from public.messages m where m.id=j.message_id and m.thread=thread_id and m.read_at is not null);
end $$;

create or replace function public.notification_claim_jobs(batch_size int default 40) returns setof public.notification_jobs
language plpgsql security definer set search_path='' as $$
begin
 update public.notification_jobs j set status='cancelled',lease_token=null,lease_until=null
  where j.status in('pending','processing') and j.due_at<=now() and not public.notification_job_eligible(j);
 return query with due as (
  select j.id from public.notification_jobs j where j.status in('pending','processing') and j.due_at<=now()
   and (j.lease_until is null or j.lease_until<now()) and j.attempts<8 and public.notification_job_eligible(j)
   order by j.due_at,j.id for update skip locked limit greatest(1,least(batch_size,100))
 ) update public.notification_jobs j set status='processing',attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
   from due where j.id=due.id returning j.*;
end $$;

create or replace function public.notification_job_payload(job_id bigint,lease uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',j.id,'event_key',j.event_key,'kind',j.kind,'stage',j.stage,'recipient',j.recipient,
  'message_id',j.message_id,'call_id',j.call_id,'thread',m.thread,'created_at',coalesce(m.created_at,c.created_at),
  'sender_name',coalesce(case when j.kind='message' then sp.name else cp.name end,'Someone'))
 from public.notification_jobs j left join public.messages m on m.id=j.message_id left join public.voice_calls c on c.id=j.call_id
 join auth.users u on u.id=j.recipient
 left join public.profiles sp on sp.id=m.sender
 left join public.profiles cp on cp.id=c.caller
 where j.id=job_id and j.lease_token=lease and j.status='processing' and j.lease_until>now() and public.notification_job_eligible(j);
$$;

create or replace function public.notification_finish_job(job_id bigint,lease uuid,outcome text,error_code text default null) returns void
language sql security definer set search_path='' as $$
 update public.notification_jobs set
  status=case when outcome='sent' then 'sent' when outcome='cancelled' then 'cancelled' when attempts>=8 then 'failed' else 'pending' end,
  sent_at=case when outcome='sent' then now() else sent_at end,
  due_at=case when outcome='retry' then now()+make_interval(secs=>least(3600,60*power(2,least(attempts,6))::int)) else due_at end,
  lease_token=null,lease_until=null,last_error=left(error_code,80)
 where id=job_id and lease_token=lease and status='processing';
$$;

revoke all on function public.notification_job_eligible(public.notification_jobs),public.wake_notification_dispatch(),public.notification_dispatch_configured(),public.enqueue_private_notification(),public.mark_messages_read(uuid,bigint),public.notification_claim_jobs(int),public.notification_job_payload(bigint,uuid),public.notification_finish_job(bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.mark_messages_read(uuid,bigint) to authenticated;
grant execute on function public.notification_claim_jobs(int),public.notification_job_payload(bigint,uuid),public.notification_finish_job(bigint,uuid,text,text) to service_role;
grant execute on function public.wake_notification_dispatch(),public.notification_dispatch_configured() to service_role;

-- A minute-resolution server schedule works even when every phone is closed.
select cron.schedule('bro-unread-notifications','* * * * *',$job$select public.wake_notification_dispatch();$job$);
