-- SPDX-License-Identifier: Apache-2.0
-- A case can belong to a register row that outlives it. A deployed definition only names the register, which proves nothing
-- about who allowed it: the owner's own publication records that here, for one process key and the columns it may fill and show.
create table if not exists api.register_workflow (
  book uuid not null references api.register_book(id),
  process_key text not null,
  owner text not null,
  columns int[] not null,
  allowed_at timestamptz not null default now(),
  primary key(book,process_key)
);
-- One line per submission. run stays null until the engine confirms the instance, whose business key is this id.
create table if not exists api.register_case (
  id uuid primary key default gen_random_uuid(),
  book uuid not null,
  item uuid not null,
  actor text not null,
  request uuid not null,
  process_key text not null,
  definition text not null,
  digest text not null,
  run text unique,
  created_at timestamptz not null default now(),
  attempted_at timestamptz not null default now(),
  unique(actor,request),
  foreign key(book,item) references api.register_row(book,id)
);
-- made: this submission added the row, so the row goes again if nothing ever starts on it.
alter table api.register_case add column if not exists made boolean not null default false;
-- ended: the engine said this case is over. Asked only when its sender is at the limit of new rows, so false may be out of date.
alter table api.register_case add column if not exists ended boolean not null default false;
-- withdrawn: its sender took the request back. The line stays while the row does, to tell what happened to the row.
alter table api.register_case add column if not exists withdrawn boolean not null default false;
create index if not exists register_case_row on api.register_case(book,item,created_at desc);
revoke all on api.register_workflow,api.register_case from public,anon,app_user,app_service;
grant select on api.register_workflow,api.register_case to app_service;

-- The owner opens the register to a process, and closes it again with null columns. Publishing again only adds columns: the release
-- in use until then, or one rolled back to later, may fill others. Anyone else only learns whether these columns are already open.
create or replace function api.register_allow(p_book uuid,p_actor text,p_process text,p_columns int[])
returns boolean language plpgsql security definer set search_path='' as $$
declare b api.register_book;
begin
  select * into b from api.register_book where id=p_book for update;
  if not found or coalesce(p_process,'')='' or (b.retired_at is not null and p_columns is not null) then return false; end if;
  if b.owner=p_actor then
    if p_columns is null then delete from api.register_workflow where book=p_book and process_key=p_process; return true; end if;
    insert into api.register_workflow(book,process_key,owner,columns) values(p_book,p_process,p_actor,p_columns)
      on conflict(book,process_key) do update set owner=excluded.owner,allowed_at=now(),
        columns=case when api.register_workflow.owner=excluded.owner
          then array(select distinct c from unnest(api.register_workflow.columns||excluded.columns) c order by c) else excluded.columns end;
    return true;
  end if;
  return exists(select from api.register_workflow w where w.book=p_book and w.process_key=p_process and w.owner=b.owner and p_columns<@w.columns);
end $$;

-- Finds or creates the row, then reserves the start. Only the caller that gets 'reserved' may start the engine.
-- Codes match as registers/model.ts folds them. The ICU collation lowers Vietnamese letters whatever the database locale.
create or replace function api.register_reserve(p_book uuid,p_actor text,p_user text,p_request uuid,p_process text,
  p_definition text,p_digest text,p_code text,p_columns jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b api.register_book; c api.register_case; r api.register_row; hits int; made boolean:=false; missing text; allowed int[]; adding int; runs jsonb;
begin
  select * into b from api.register_book where id=p_book for update;
  if not found then return '{"state":"missing"}'; end if;
  select * into c from api.register_case where actor=p_actor and request=p_request;
  if found then
    if c.book<>p_book or c.digest<>p_digest then return jsonb_build_object('state','conflict','id',c.id,'run',c.run); end if;
    return jsonb_build_object('state','repeat','id',c.id,'run',c.run,
      'code',(select code from api.register_row where book=c.book and id=c.item));
  end if;
  select w.columns into allowed from api.register_workflow w where w.book=p_book and w.process_key=p_process and w.owner=b.owner;
  if not found then return '{"state":"not-allowed"}'; end if;
  if p_code is null or p_code<>btrim(p_code) or length(p_code) not between 1 and 80 or p_code ~ '[\x01-\x1f]'
     or jsonb_typeof(p_columns) is distinct from 'object' then return '{"state":"invalid"}'; end if;
  if exists (
    select from jsonb_each(p_columns) x
    cross join lateral (select case when x.key ~ '^[0-9]{1,2}$' then b.fields->(x.key::int)->>'type' end as type) f
    where case when f.type in ('text','date','team') then jsonb_typeof(x.value)<>'string'
      when f.type='number' then jsonb_typeof(x.value)<>'number' and x.value<>'""'::jsonb
      else true end
  ) then return '{"state":"invalid"}'; end if;
  if exists(select from jsonb_object_keys(p_columns) k where k::int<>all(allowed)) then return '{"state":"not-allowed"}'; end if;

  select count(*) into hits from api.register_row where book=p_book
    and lower(normalize(btrim(code),NFC) collate pg_catalog."und-x-icu")=lower(normalize(p_code,NFC) collate pg_catalog."und-x-icu");
  if hits>1 then return '{"state":"ambiguous"}'; end if;
  if hits=1 then
    select * into r from api.register_row where book=p_book
      and lower(normalize(btrim(code),NFC) collate pg_catalog."und-x-icu")=lower(normalize(p_code,NFC) collate pg_catalog."und-x-icu");
    if exists(select from jsonb_array_elements(b.fields) with ordinality f(def,n)
      where f.def->>'type'='lifecycle' and r.fields->>(n::int-1)='Đã ngừng sử dụng') then return '{"state":"retired"}'; end if;
  else
    if b.parent is not null then return '{"state":"parent"}'; end if;
    if (select count(*) from api.register_row where book=p_book)>=1000 then return '{"state":"full"}'; end if;
    -- One person's open cases may not use up the rows everyone shares.
    select count(*),coalesce(jsonb_agg(x.run) filter (where x.run is not null),'[]') into adding,runs
      from api.register_case x where x.actor=p_actor and x.book=p_book and x.made and not x.ended;
    if adding>=100 then return jsonb_build_object('state','many','runs',runs); end if;
    select f.def->>'name' into missing from jsonb_array_elements(b.fields) with ordinality f(def,n)
      where f.def->>'type' not in ('status','lifecycle') and (f.def->'required')='true'::jsonb and f.def->'hidden' is distinct from 'true'::jsonb
        and coalesce(p_columns->>((n-1)::text),'')='' order by n limit 1;
    if missing is not null then return jsonb_build_object('state','required','column',missing); end if;
    insert into api.register_row(book,code,fields)
      select p_book,normalize(p_code,NFC),jsonb_agg(case f.def->>'type' when 'status' then '"Chờ xử lý"'::jsonb
        when 'lifecycle' then '"Đang sử dụng"'::jsonb else coalesce(p_columns->((n-1)::text),'""'::jsonb) end order by n)
      from jsonb_array_elements(b.fields) with ordinality f(def,n)
      returning * into r;
    made:=true;
    update api.register_book set revision=revision+1 where id=p_book;
    insert into api.register_change(book,revision,actor,action,details)
      values(p_book,b.revision+1,p_user,'insert',jsonb_build_array(r.id));
  end if;

  insert into api.register_case(book,item,actor,request,process_key,definition,digest,made)
    values(p_book,r.id,p_actor,p_request,p_process,p_definition,p_digest,made) returning * into c;
  return jsonb_build_object('state','reserved','id',c.id,'code',r.code,'created',made,'differences',coalesce((
    select jsonb_agg(x.key::int order by x.key::int)
    from jsonb_each(p_columns) x where x.value<>'""'::jsonb and x.value is distinct from r.fields->(x.key::int)),'[]'::jsonb));
end $$;

create or replace function api.register_ended(p_runs text[])
returns void language sql security definer set search_path='' as $$
  update api.register_case set ended=true where run=any(p_runs);
$$;

-- Records the instance together with the sender's request line, so a half-finished start can be completed by any retry.
-- Null: the case holds another instance, or its request was removed since.
create or replace function api.register_attach(p_id uuid,p_run text,p_title text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c api.register_case;
begin
  select * into c from api.register_case where id=p_id for update;
  if not found or c.run<>p_run then return null; end if;
  if c.run is null then
    update api.register_case set run=p_run where id=p_id;
    insert into api.requests(owner,process_instance_id,process_key,title) values(c.actor,p_run,c.process_key,p_title);
  end if;
  return (select to_jsonb(q) from api.requests q where q.process_instance_id=p_run);
end $$;

-- Takes back the row that submission c added, unless someone changed it or it is used elsewhere. Another submission on that row
-- inherits the duty. For the functions below, which hold the register and have let go of c.
create or replace function api.register_take_back(c api.register_case)
returns void language plpgsql security definer set search_path='' as $$
declare rev int;
begin
  update api.register_case set made=true where id=(select id from api.register_case where book=c.book and item=c.item and id<>c.id and not withdrawn order by run nulls last,created_at limit 1);
  if found or exists(select from api.register_change h where h.book=c.book and h.action<>'insert' and h.details->>'id'=c.item::text) then return; end if;
  begin
    delete from api.register_case where book=c.book and item=c.item and withdrawn;
    delete from api.register_row where book=c.book and id=c.item;
  exception when foreign_key_violation then return;
  end;
  update api.register_book set revision=revision+1 where id=c.book returning revision into rev;
  insert into api.register_change(book,revision,actor,action,details)
    select c.book,rev,h.actor,'withdraw',jsonb_build_array(c.item) from api.register_change h
    where h.book=c.book and h.action='insert' and h.details @> jsonb_build_array(c.item) limit 1;
end $$;

-- The engine refused the start: the same submission may be corrected and sent again. The row it added goes too.
create or replace function api.register_release(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare c api.register_case;
begin
  perform from api.register_book k join api.register_case x on x.book=k.id where x.id=p_id for update of k;
  delete from api.register_case where id=p_id and run is null returning * into c;
  if not found then return false; end if;
  if c.made then perform api.register_take_back(c); end if;
  return true;
end $$;

-- The sender takes back a request nobody has worked on (server/requests/withdraw.ts). Safe to call twice, and for a case with no row.
create or replace function api.register_withdraw(p_run text)
returns void language plpgsql security definer set search_path='' as $$
declare c api.register_case;
begin
  perform from api.register_book k join api.register_case x on x.book=k.id where x.run=p_run for update of k;
  select * into c from api.register_case where run=p_run and not withdrawn;
  if not found then return; end if;
  update api.register_case set withdrawn=true,ended=true,made=false where id=c.id;
  if c.made then perform api.register_take_back(c); end if;
end $$;

-- An attempt the engine does not know after ten minutes never reached it (every call times out long before). One caller takes over
-- ('retry'), if a new submission would still be allowed: the owner's permission holds and the row is in use. If not, the submission
-- is let go under the same lock, with the row it added.
drop function if exists api.register_retry(uuid);
create function api.register_retry(p_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare b api.register_book; c api.register_case;
begin
  select k.* into b from api.register_book k join api.register_case x on x.book=k.id where x.id=p_id for update of k;
  select * into c from api.register_case where id=p_id and run is null and attempted_at<now()-interval '10 minutes' for update;
  if not found then return 'wait'; end if;
  if not exists(select from api.register_workflow w where w.book=c.book and w.process_key=c.process_key and w.owner=b.owner) then perform api.register_release(p_id); return 'not-allowed'; end if;
  if exists(select from api.register_row r, jsonb_array_elements(b.fields) with ordinality f(def,n)
    where r.book=c.book and r.id=c.item and f.def->>'type'='lifecycle' and r.fields->>(n::int-1)='Đã ngừng sử dụng') then perform api.register_release(p_id); return 'retired'; end if;
  update api.register_case set attempted_at=now() where id=p_id;
  return 'retry';
end $$;

revoke all on function api.register_allow(uuid,text,text,int[]),api.register_reserve(uuid,text,text,uuid,text,text,text,text,jsonb),
  api.register_attach(uuid,text,text),api.register_release(uuid),api.register_retry(uuid),api.register_ended(text[]),api.register_withdraw(text) from public,anon,app_user;
revoke all on function api.register_take_back(api.register_case) from public,anon,app_user,app_service;
grant execute on function api.register_allow(uuid,text,text,int[]),api.register_reserve(uuid,text,text,uuid,text,text,text,text,jsonb),
  api.register_attach(uuid,text,text),api.register_release(uuid),api.register_retry(uuid),api.register_ended(text[]),api.register_withdraw(text) to app_service;
NOTIFY pgrst, 'reload schema';
