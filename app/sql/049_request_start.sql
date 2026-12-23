-- SPDX-License-Identifier: Apache-2.0
-- Sending the same start twice makes one case, for a process that keeps no register row (048 does the same for one that does).
-- One line per submission, written before the engine is asked. run stays null until the engine confirms the instance, whose
-- business key is this id. Safe to run many times.
create table if not exists api.request_start (
  id uuid primary key default gen_random_uuid(),
  person text not null,
  request uuid not null,
  process_key text not null,
  run text unique,
  created_at timestamptz not null default now(),
  attempted_at timestamptz not null default now(),
  unique(person,request)
);
-- What was sent. A line from before this column keeps null and counts as the same submission.
alter table api.request_start add column if not exists digest text;
create index if not exists request_start_created on api.request_start(created_at);
revoke all on api.request_start from public,anon,app_user,app_service;
grant select on api.request_start to app_service;

-- Only the caller that gets 'reserved' may start the engine. A reservation is kept 30 days: nobody presses again later than that.
-- conflict: this id was sent with other values, or for another process. Those values are not in the case it became.
drop function if exists api.request_reserve(text,uuid,text);
create or replace function api.request_reserve(p_person text,p_request uuid,p_process text,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s api.request_start;
begin
  delete from api.request_start where id in (select o.id from api.request_start o
    where o.created_at<now()-interval '30 days' order by o.created_at limit 100 for update skip locked);
  insert into api.request_start(person,request,process_key,digest) values(p_person,p_request,p_process,p_digest)
    on conflict(person,request) do nothing returning * into s;
  if found then return jsonb_build_object('state','reserved','id',s.id); end if;
  select * into s from api.request_start where person=p_person and request=p_request;
  -- Freed between the two statements: the next press reserves it.
  if not found then return '{"state":"busy"}'; end if;
  return jsonb_build_object('state',case when s.process_key=p_process and coalesce(s.digest,p_digest)=p_digest then 'repeat' else 'conflict' end,'id',s.id,'run',s.run);
end $$;

-- Records the instance together with the sender's request line, so a half-finished start can be completed by any retry.
-- Null: the submission holds another instance, or its request line was removed since.
create or replace function api.request_attach(p_id uuid,p_run text,p_title text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s api.request_start;
begin
  select * into s from api.request_start where id=p_id for update;
  if not found or s.run<>p_run then return null; end if;
  if s.run is null then
    update api.request_start set run=p_run where id=p_id;
    insert into api.requests(owner,process_instance_id,process_key,title) values(s.person,p_run,s.process_key,p_title);
  end if;
  return (select to_jsonb(q) from api.requests q where q.process_instance_id=p_run);
end $$;

-- The engine refused the start: the same submission may be corrected and sent again.
create or replace function api.request_release(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  delete from api.request_start where id=p_id and run is null;
  return found;
end $$;

-- An attempt the engine does not know after ten minutes never reached it (every call times out long before). One caller takes over.
create or replace function api.request_retry(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update api.request_start set attempted_at=now() where id=p_id and run is null and attempted_at<now()-interval '10 minutes';
  return found;
end $$;

revoke all on function api.request_reserve(text,uuid,text,text),api.request_attach(uuid,text,text),api.request_release(uuid),api.request_retry(uuid) from public,anon,app_user;
grant execute on function api.request_reserve(text,uuid,text,text),api.request_attach(uuid,text,text),api.request_release(uuid),api.request_retry(uuid) to app_service;
NOTIFY pgrst, 'reload schema';
