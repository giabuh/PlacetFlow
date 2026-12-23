-- SPDX-License-Identifier: Apache-2.0
-- Register owners opt in. Each new binding starts after the last committed change.
create table if not exists api.register_rule (
  book uuid primary key references api.register_book,
  version int not null,
  config jsonb,
  after_revision int not null,
  activated_at timestamptz not null default now()
);
create table if not exists api.register_run (
  book uuid references api.register_book,
  version int not null,
  origin text not null,
  actor text not null,
  occurrence text not null,
  day date not null,
  revision int not null,
  config jsonb not null,
  result jsonb not null,
  items jsonb not null,
  finished_at timestamptz not null default now(),
  primary key(book,version,origin,actor,occurrence)
);
-- Open exceptions are assigned to the book owner. A skip is scoped to this deadline and rule.
create table if not exists api.register_exception (
  book uuid not null,
  version int not null,
  item uuid not null,
  due date not null,
  skipped_by text,
  skipped_at timestamptz,
  primary key(book,version,item,due),
  foreign key(book,item) references api.register_row(book,id)
);
revoke all on api.register_exception from public,anon,app_user,app_service;
create table if not exists api.register_notice (
  book uuid not null,
  item uuid not null,
  due date not null,
  recipient text not null,
  created_at timestamptz not null default now(),
  primary key(book,item,due),
  foreign key(book,item) references api.register_row(book,id)
);
revoke all on api.register_rule,api.register_run,api.register_notice from public,anon,app_user,app_service;
grant select on api.register_rule to app_service;

create or replace function api.register_configure(p_book uuid,p_actor text,p_version int,p_config jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare b api.register_book; v int;
begin
  select * into b from api.register_book where id=p_book and owner=p_actor for update;
  if not found then return null; end if;
  select version into v from api.register_rule where book=p_book;
  if coalesce(v,0) is distinct from p_version then return null; end if;
  if p_config#>>'{schedule,zone}' is not null and not exists
    (select from pg_timezone_names where name=p_config#>>'{schedule,zone}') then return null; end if;
  if p_config#>>'{plugin,id}' is not null and not exists
    (select from api.plugin where id=p_config#>>'{plugin,id}' and version=p_config#>>'{plugin,version}' and enabled and removed_at is null)
    then return null; end if;
  insert into api.register_rule(book,version,config,after_revision) values(b.id,p_version+1,p_config,b.revision)
    on conflict(book) do update set version=excluded.version,config=excluded.config,
    after_revision=excluded.after_revision,activated_at=now();
  return p_version+1;
end $$;

-- Local daily time. A missed window is caught up on the same local day only.
-- A repeated wall-clock hour retains one occurrence. A skipped hour fires on the first later tick.
create or replace function api.register_pending()
returns table(book uuid,version int,origin text,actor text,occurrence text,day date)
language sql stable security definer set search_path='' as $$
  with events as (
    select c.book,r.version,
      case when c.action in ('insert','edit') then 'data' else 'workflow' end as origin,
      c.actor,c.revision::text as occurrence,
      (c.changed_at at time zone coalesce(r.config#>>'{schedule,zone}','UTC'))::date as day
    from api.register_rule r join api.register_book b on b.id=r.book and b.retired_at is null
      join api.register_change c on c.book=r.book and c.revision>r.after_revision
    where (c.action in ('insert','edit') and r.config->'data'='true'::jsonb)
       or (c.action in ('request-retirement','approve-retirement','decline-retirement') and r.config->'workflow'='true'::jsonb)
    union all
    select r.book,r.version,'schedule','scheduler',to_char(t.local_time,'YYYY-MM-DD'),t.local_time::date
    from api.register_rule r join api.register_book b on b.id=r.book and b.retired_at is null cross join lateral
      (select now() at time zone (r.config#>>'{schedule,zone}') as local_time) t
    where t.local_time::time >= (r.config#>>'{schedule,time}')::time
      and (r.activated_at at time zone (r.config#>>'{schedule,zone}')) <=
        t.local_time::date + (r.config#>>'{schedule,time}')::time
  )
  select e.* from events e where not exists (
    select from api.register_run x where (x.book,x.version,x.origin,x.actor,x.occurrence)=(e.book,e.version,e.origin,e.actor,e.occurrence)
  ) order by e.day,e.book,e.origin,e.occurrence limit 100
$$;

create or replace function api.register_execute(p_event jsonb,p_revision int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b api.register_book; r api.register_rule; prior api.register_run;
  who text:=p_event->>'actor'; k text:=p_event->>'occurrence'; src text:=p_event->>'origin';
  d date:=(p_event->>'day')::date; outcome jsonb; outcomes jsonb; life int;
begin
  select * into b from api.register_book where id=(p_event->>'book')::uuid for update;
  if not found or b.retired_at is not null or who is null or who='' then return null; end if;
  select * into r from api.register_rule where book=b.id and version=(p_event->>'version')::int;
  if not found or r.config is null then return null; end if;
  if d>(now() at time zone coalesce(r.config#>>'{schedule,zone}','UTC'))::date then return null; end if;
  if src='plugin' and not exists (select from api.plugin where id=r.config#>>'{plugin,id}'
    and version=r.config#>>'{plugin,version}' and who='plugin-'||id and enabled and removed_at is null) then return null; end if;
  if src in ('schedule','data','workflow') then
    if not exists (select from api.register_pending() e where e.book=b.id and e.version=r.version
      and e.actor=who and e.occurrence=k and e.origin=src and e.day=d) then return null; end if;
  elsif src='recovery' then
    if b.owner<>who or b.revision is distinct from p_revision then return null; end if;
  elsif src not in ('api','manual','webhook','plugin') or b.revision is distinct from p_revision then return null;
  end if;
  select * into prior from api.register_run where book=b.id and version=r.version and actor=who and occurrence=k and origin=src;
  if found then
    if prior.day<>d then return null; end if;
    return prior.result || '{"duplicate":true}'::jsonb;
  end if;
  if src='recovery' and not exists (
    select from api.register_exception e where e.book=b.id and e.version=r.version
    and e.item=(p_event->>'item')::uuid and e.due=d and e.skipped_at is null
  ) then return null; end if;
  select n::int-1 into life from jsonb_array_elements(b.fields) with ordinality f(def,n) where f.def->>'type'='lifecycle';
  -- A team column names any group of the organization; a column of free text only one the register is shared with.
  with due as (
    select item.id,(item.fields->>(r.config->>'due')::int)::date as deadline,g.ma
    from api.register_row item left join api.vai_tro g on g.ma=item.fields->>(r.config->>'team')::int
      and (g.ma in (b.reader,b.editor) or b.fields->(r.config->>'team')::int->>'type'='team')
    where item.book=b.id and nullif(item.fields->>(r.config->>'due')::int,'')::date<=d
      and (life is null or item.fields->>life='Đang sử dụng')
      and (src<>'recovery' or (item.id=(p_event->>'item')::uuid and (item.fields->>(r.config->>'due')::int)::date=d))
      and not exists(select from api.register_exception x where x.book=b.id and x.version=r.version and x.item=item.id
        and x.due=(item.fields->>(r.config->>'due')::int)::date and x.skipped_at is not null)
  ), escalate as (
    insert into api.register_exception(book,version,item,due)
      select b.id,r.version,id,deadline from due where ma is null on conflict do nothing
  ), resolved as (
    delete from api.register_exception x using due where x.book=b.id and x.version=r.version
      and x.item=due.id and x.due=due.deadline and due.ma is not null and x.skipped_at is null
  ), sent as (
    insert into api.register_notice(book,item,due,recipient) select b.id,id,deadline,ma from due where ma is not null
      on conflict(book,item,due) do update set recipient=excluded.recipient,created_at=now()
      where api.register_notice.recipient is distinct from excluded.recipient returning item
  )
  select jsonb_build_object('due',count(*),'unmatched',count(*) filter(where ma is null),
    'created',(select count(*) from sent),'duplicate',false),
    coalesce(jsonb_object_agg(id,case when ma is null then 'unmatched'
      when exists(select from sent where sent.item=due.id) then 'created' else 'already-sent' end),'{}'::jsonb)
    into outcome,outcomes from due;
  if src='recovery' and outcome->>'due'='0' then return null; end if;
  insert into api.register_run(book,version,origin,actor,occurrence,day,revision,config,result,items)
    values(b.id,r.version,src,who,k,d,b.revision,r.config,outcome,outcomes);
  return outcome;
end $$;

-- The rows that wait for a group of this person. Being named in a row gives no right to the register: only who may read it is told.
drop function if exists api.register_notices(text[]);
create or replace function api.register_notices(p_roles text[],p_user text default null,p_item uuid default null)
returns table(book uuid,name text,item uuid,code text,label text,due date,recipient text) language sql stable security definer set search_path='' as $$
  select n.book,b.name,n.item,i.code,(
      select i.fields->>(k::int-1) from jsonb_array_elements(b.fields) with ordinality f(def,k)
      where f.def->>'type'='text' and f.def->'hidden' is distinct from 'true'::jsonb and k::int-1<>(r.config->>'team')::int and i.fields->>(k::int-1)<>'' order by k limit 1
    ),n.due,n.recipient from api.register_notice n
  join api.register_book b on b.id=n.book join api.register_row i on i.book=n.book and i.id=n.item
  join api.register_rule r on r.book=n.book
  where n.recipient=any(p_roles) and (n.recipient in (b.reader,b.editor) or b.fields->(r.config->>'team')::int->>'type'='team')
    and (b.reader=any(p_roles) or b.editor=any(p_roles) or b.owner=p_user) and b.retired_at is null
    and (p_item is null or n.item=p_item)
    and not exists(select from api.register_exception x where x.book=n.book and x.item=n.item
      and x.version=r.version and x.due=n.due and x.skipped_at is not null)
    and i.fields->>(r.config->>'team')::int=n.recipient
    and i.fields->>(r.config->>'due')::int=to_char(n.due,'YYYY-MM-DD')
    and not exists(select from jsonb_array_elements(b.fields) with ordinality f(def,k)
      where f.def->>'type'='lifecycle' and i.fields->>(k::int-1)<>'Đang sử dụng')
  order by n.due,n.book,i.code limit 100
$$;
revoke all on function api.register_configure(uuid,text,int,jsonb),api.register_pending(),api.register_execute(jsonb,int),api.register_notices(text[],text,uuid) from public,anon,app_user;
grant execute on function api.register_configure(uuid,text,int,jsonb),api.register_pending(),api.register_execute(jsonb,int),api.register_notices(text[],text,uuid) to app_service;


create index if not exists register_run_history on api.register_run(book,finished_at desc);
create or replace function api.register_history(p_book uuid,p_owner text)
returns table(origin text,day date,finished_at timestamptz,result jsonb)
language sql stable security definer set search_path='' as $$
  select x.origin,x.day,x.finished_at,x.result from api.register_run x
  join api.register_book b on x.book=b.id
  where x.book=p_book and b.owner=p_owner order by x.finished_at desc limit 10
$$;
revoke all on function api.register_history(uuid,text) from public,anon,app_user;
grant execute on function api.register_history(uuid,text) to app_service;

create or replace function api.register_exceptions(p_book uuid,p_owner text)
returns table(item uuid, code text, due date, version int)
language sql stable security definer set search_path='' as $$
  select e.item,i.code,e.due,e.version from api.register_exception e
  join api.register_book b on b.id=e.book and b.owner=p_owner
  join api.register_rule r on r.book=b.id and r.version=e.version and r.config is not null
  join api.register_row i on i.book=b.id and i.id=e.item
  where b.id=p_book and e.skipped_at is null
    and i.fields->>(r.config->>'due')::int=to_char(e.due,'YYYY-MM-DD')
    and not exists(select from jsonb_array_elements(b.fields) with ordinality f(def,k)
      where f.def->>'type'='lifecycle' and i.fields->>(k::int-1)<>'Đang sử dụng')
  order by e.due,i.code limit 1000
$$;
create or replace function api.register_skip(p_book uuid,p_owner text,p_version int,p_revision int,p_item uuid,p_day date)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform from api.register_book where id=p_book and owner=p_owner and revision=p_revision for update;
  if not found or not exists(select from api.register_exceptions(p_book,p_owner) x
    where x.version=p_version and x.item=p_item and x.due=p_day) then return false; end if;
  update api.register_exception set skipped_by=p_owner,skipped_at=now()
    where book=p_book and item=p_item and due=p_day and version=p_version and skipped_at is null;
  return found;
end $$;
revoke all on function api.register_exceptions(uuid,text),api.register_skip(uuid,text,int,int,uuid,date) from public,anon,app_user;
grant execute on function api.register_exceptions(uuid,text),api.register_skip(uuid,text,int,int,uuid,date) to app_service;
