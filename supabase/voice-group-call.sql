-- Safe follow-up for databases where voice.sql was run before group-call support.
-- Run this in Supabase SQL Editor. It only adds/updates the group-call objects.

create table if not exists public.group_call_events(
 id bigint generated always as identity primary key,
 sender uuid not null references public.profiles(id) on delete cascade,
 recipient uuid not null references public.profiles(id) on delete cascade,
 event_type text not null check(event_type in('invite','request')),
 payload jsonb not null check(octet_length(payload::text)<12000),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 check(sender<>recipient)
);
alter table public.group_call_events enable row level security;
drop policy if exists "group call participants read" on public.group_call_events;
create policy "group call participants read" on public.group_call_events
 for select to authenticated using(auth.uid() in(sender,recipient));
revoke all on public.group_call_events from anon,authenticated;
grant select on public.group_call_events to authenticated;

create or replace function public.send_group_call_event(target uuid,event_type text,payload jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare e public.group_call_events;body jsonb;
begin
 if auth.uid() is null or target is null or target=auth.uid() then raise exception 'Group call recipient unavailable.';end if;
 if event_type not in('invite','request') then raise exception 'Invalid group call event.';end if;
 if not exists(select 1 from public.profiles where id=target and visible and name<>'') or public.is_blocked(auth.uid(),target) then raise exception 'That player is unavailable.';end if;
 body=jsonb_build_object('type',event_type,'roomId',left(coalesce(payload->>'roomId',''),120),'label',left(coalesce(payload->>'label','Table voice'),80),'ownerId',payload->>'ownerId','ownerName',left(coalesce(payload->>'ownerName','Player'),80),'requesterId',payload->>'requesterId','requesterName',left(coalesce(payload->>'requesterName','Player'),80),'expiresAt',extract(epoch from now()+interval '90 seconds')*1000);
 insert into public.group_call_events(sender,recipient,event_type,payload,expires_at)
 values(auth.uid(),target,event_type,body,now()+interval '90 seconds') returning * into e;
 perform realtime.send(jsonb_build_object('id',e.id,'from',e.sender,'to',e.recipient)||e.payload,'group-call','user:'||target::text,true);
 return jsonb_build_object('ok',true,'id',e.id);
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception 'Invalid group call request.';
end $$;
revoke all on function public.send_group_call_event(uuid,text,jsonb) from public,anon;
grant execute on function public.send_group_call_event(uuid,text,jsonb) to authenticated;

do $$ declare n text; begin
 foreach n in array array['group_call_events'] loop
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=n) then
   execute format('alter publication supabase_realtime add table public.%I',n);
  end if;
 end loop;
end $$;
