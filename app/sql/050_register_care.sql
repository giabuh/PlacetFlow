-- SPDX-License-Identifier: Apache-2.0
-- What an owner does with a register after making it, and what the person responsible for a row that is due does with it.
-- Each is one revision and one line of the history. Safe to run many times.

-- 'ok', 'stale' (someone changed the register since, or this is not its owner), or what stands in the way.
create or replace function api.register_care(p_book uuid,p_owner text,p_revision int,p_action text,p_data jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare b api.register_book; r api.register_row; item uuid:=(p_data->>'id')::uuid; col int:=(p_data->>'column')::int; next_fields jsonb:=p_data->'fields'; n int; changed jsonb;
begin
  select * into b from api.register_book where id=p_book and owner=p_owner and revision=p_revision for update;
  if not found or (b.retired_at is not null)<>(p_action='reopen') then return 'stale'; end if;
  n:=jsonb_array_length(b.fields);
  if p_action='rename' then
    if coalesce(length(btrim(p_data->>'name')),0) not between 1 and 80 then return 'invalid'; end if;
    update api.register_book set name=p_data->>'name' where id=p_book;
    changed:=jsonb_build_object('before',b.name,'after',p_data->>'name');

  elsif p_action='columns' then
    -- What there is keeps its place, type and duty; it can only be renamed, hidden and shown. New ones stand behind it and may stay empty.
    if jsonb_typeof(next_fields) is distinct from 'array' or jsonb_array_length(next_fields) not between n and 20 or exists(
      select from jsonb_array_elements(next_fields) with ordinality f(def,k) where
        case when k<=n then (def-'name'-'hidden') is distinct from (b.fields->(k::int-1))-'name'-'hidden'
          else coalesce(def->>'type','') not in ('text','number','date','team','status','lifecycle') or (def->'required'='true'::jsonb and def->>'type' not in ('status','lifecycle')) end
        or coalesce(length(btrim(def->>'name')),0) not between 1 and 60 or (def->>'type'='lifecycle' and def->'hidden'='true'::jsonb))
      or (select count(*) from jsonb_array_elements(next_fields) d where d->>'type'='lifecycle')>1 then return 'invalid'; end if;
    if exists(select from api.register_rule x where x.book=p_book and jsonb_typeof(x.config)='object'
      and 'true'::jsonb in (next_fields->(x.config->>'due')::int->'hidden',next_fields->(x.config->>'team')::int->'hidden')) then return 'reminder'; end if;
    if jsonb_array_length(next_fields)>n then
      update api.register_row set fields=fields||(select jsonb_agg(case def->>'type' when 'status' then 'Chờ xử lý' when 'lifecycle' then 'Đang sử dụng' else '' end order by k)
        from jsonb_array_elements(next_fields) with ordinality f(def,k) where k>n) where book=p_book;
    end if;
    -- The names before the last template no longer fit once a column is added, hidden or shown.
    update api.register_book set fields=next_fields,previous_template=case when not exists(
      select from jsonb_array_elements(next_fields) with ordinality f(def,k) where (def-'name') is distinct from (b.fields->(k::int-1))-'name') then previous_template end where id=p_book;
    changed:=jsonb_build_object('before',b.fields,'after',next_fields);

  elsif p_action='code' then
    select * into r from api.register_row where book=p_book and id=item;
    if not found then return 'stale'; end if;
    if coalesce(length(btrim(p_data->>'code')),0) not between 1 and 80 then return 'invalid'; end if;
    -- Codes match as in register_reserve.
    if exists(select from api.register_row x where x.book=p_book and x.id<>item and lower(normalize(btrim(x.code),NFC) collate pg_catalog."und-x-icu")
      =lower(normalize(p_data->>'code',NFC) collate pg_catalog."und-x-icu")) then return 'taken'; end if;
    update api.register_row set code=p_data->>'code' where book=p_book and id=item;
    changed:=jsonb_build_object('id',item,'before',r.code,'after',p_data->>'code');

  -- One value for every row that has none in this column yet.
  elsif p_action='fill' then
    if col is null or col not between 0 and n-1 or b.fields->col->>'type' in ('status','lifecycle') or coalesce(p_data->>'value','')='' then return 'invalid'; end if;
    with filled as (update api.register_row set fields=jsonb_set(fields,array[col::text],p_data->'value') where book=p_book and coalesce(fields->>col,'')='' returning id)
      select jsonb_build_object('column',col,'ids',jsonb_agg(id)) into changed from filled;
    if changed->'ids'='null'::jsonb then return 'stale'; end if;

  elsif p_action='remove' then
    select * into r from api.register_row where book=p_book and id=item;
    if not found then return 'stale'; end if;
    if exists(select from api.register_case x where x.book=p_book and x.item=r.id and not x.withdrawn) then return 'used'; end if;
    if exists(select from api.register_row x where x.parent=p_book and x.linked=item) then return 'linked'; end if;
    delete from api.register_case x where x.book=p_book and x.item=r.id;
    delete from api.register_notice x where x.book=p_book and x.item=r.id;
    delete from api.register_exception x where x.book=p_book and x.item=r.id;
    delete from api.register_row where book=p_book and id=item;
    changed:=jsonb_build_object('id',item,'code',r.code);

  elsif p_action='retire' then
    if exists(select from api.register_workflow w where w.book=p_book and w.owner=b.owner) then return 'open'; end if;
    if exists(select from api.register_book x where x.parent=p_book and x.retired_at is null) then return 'parent'; end if;
    update api.register_book set retired_at=now() where id=p_book;
    changed:='{}';
  elsif p_action='reopen' then
    if exists(select from api.register_book x where x.id=b.parent and x.retired_at is not null) then return 'parent-retired'; end if;
    update api.register_book set retired_at=null where id=p_book;
    changed:='{}';
  else return 'invalid';
  end if;
  update api.register_book set revision=revision+1 where id=p_book;
  insert into api.register_change(book,revision,actor,action,details) values(p_book,p_revision+1,p_owner,p_action,changed);
  return 'ok';
end $$;

-- "Đã kiểm tra": whoever a row waits for writes when it is due next, that one cell and nothing else, also when their group may only read.
-- The row must still wait for them on that day, so two people cannot both do it.
create or replace function api.register_checked(p_book uuid,p_item uuid,p_due date,p_next date,p_user text,p_roles text[])
returns text language plpgsql security definer set search_path='' as $$
declare b api.register_book; col int; rev int;
begin
  select * into b from api.register_book where id=p_book for update;
  if not found or not exists(select from api.register_notices(p_roles,p_user,p_item) n where n.book=p_book and n.due=p_due) then return 'gone'; end if;
  if p_next is null or p_next<=p_due or p_next<=(now() at time zone 'Asia/Ho_Chi_Minh')::date then return 'early'; end if;
  select (config->>'due')::int into col from api.register_rule where book=p_book;
  update api.register_row set fields=jsonb_set(fields,array[col::text],to_jsonb(to_char(p_next,'YYYY-MM-DD'))) where book=p_book and id=p_item;
  update api.register_book set revision=revision+1 where id=p_book returning revision into rev;
  insert into api.register_change(book,revision,actor,action,details)
    values(p_book,rev,p_user,'checked',jsonb_build_object('id',p_item,'column',col,'before',p_due,'after',p_next));
  return 'ok';
end $$;

-- How many rows each register holds.
create or replace function api.register_sizes(p_books uuid[])
returns table(book uuid,size int) language sql stable security definer set search_path='' as $$
  select r.book,count(*)::int from api.register_row r where r.book=any(p_books) group by r.book
$$;

-- What was done with a register, or with one row of it, newest first. For its owner only: reasons and names are in it.
create or replace function api.register_changes(p_book uuid,p_owner text,p_item uuid default null)
returns table(changed_at timestamptz,actor text,action text,details jsonb)
language sql stable security definer set search_path='' as $$
  select c.changed_at,c.actor,c.action,case when jsonb_typeof(c.details)='array' then jsonb_build_object('count',jsonb_array_length(c.details))
      when c.details ? 'ids' then c.details-'ids'||jsonb_build_object('count',jsonb_array_length(c.details->'ids')) else c.details end
  from api.register_change c join api.register_book b on b.id=c.book and b.owner=p_owner
  where c.book=p_book and (p_item is null or c.details->>'id'=p_item::text or c.details @> to_jsonb(array[p_item]) or c.details->'ids' @> to_jsonb(array[p_item]))
  order by c.revision desc limit 50
$$;
revoke all on function api.register_care(uuid,text,int,text,jsonb),api.register_checked(uuid,uuid,date,date,text,text[]),api.register_sizes(uuid[]),api.register_changes(uuid,text,uuid) from public,anon,app_user;
grant execute on function api.register_care(uuid,text,int,text,jsonb),api.register_checked(uuid,uuid,date,date,text,text[]),api.register_sizes(uuid[]),api.register_changes(uuid,text,uuid) to app_service;
NOTIFY pgrst, 'reload schema';
