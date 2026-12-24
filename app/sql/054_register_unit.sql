-- SPDX-License-Identifier: Apache-2.0
-- A register for everybody in a unit (D67): to read or to edit, and to be reminded. Who is in the unit is read from the staff list each
-- time, so whoever leaves it loses the register at once. The history of a cell keeps what it held before and after. Safe to run many times.
alter table api.register_book add column if not exists unit text;
alter table api.register_book add column if not exists unit_edit boolean not null default false;

create or replace function api.register_member(p_unit text,p_login text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from api.ns_can_bo c where c.ma_cb=p_login and c.don_vi=p_unit)
$$;

-- These take the login and the groups of the person now. The older files make their short forms again on every run.
drop function if exists api.register_apply(uuid,int,text,text,jsonb);
drop function if exists api.register_checked(uuid,uuid,date,date,text,text[]);
drop function if exists api.register_notices(text[],text,uuid);

-- As in 043, with who may edit and share, and the two values of an edited cell.
create or replace function api.register_apply(p_book uuid,p_revision int,p_actor text,p_action text,p_data jsonb,p_login text default null,p_roles text[] default '{}')
returns boolean language plpgsql security definer set search_path='' as $$
declare b api.register_book; changed jsonb; pos int; old_fields jsonb; phase text; next_phase text;
begin
  p_roles:=coalesce(p_roles,'{}');
  select * into b from api.register_book where id=p_book and revision=p_revision for update;
  if not found then return false; end if;
  -- The owner, or somebody who may edit at this moment: the group of the register, or a member of the unit it is open to.
  if b.owner<>p_actor and (p_action='share' or not (coalesce(b.editor=any(p_roles),false) or (b.unit_edit and api.register_member(b.unit,p_login)))) then return false; end if;
  if p_action='share' then
    -- Only a unit this person heads, and no editing outside it, except by whoever administers processes. Any group may read.
    if p_data->>'unit' is not null and p_data->>'unit' is distinct from b.unit
       and not exists(select from api.ns_don_vi u where u.ma_dv=p_data->>'unit' and u.nhom_truong=any(p_roles)) then return false; end if;
    if p_data->>'editor' is not null and not 'quan-tri-quy-trinh'=any(p_roles)
       and not exists(select from api.ns_don_vi u where u.nhom_truong=p_data->>'editor' and u.nhom_truong=any(p_roles)) then return false; end if;
    update api.register_book set reader=p_data->>'reader', editor=p_data->>'editor', unit=p_data->>'unit',
      unit_edit=p_data->>'unit' is not null and coalesce((p_data->>'unit_edit')::boolean,false) where id=p_book;
    changed:=p_data;
  elsif p_action='insert' then
    if jsonb_array_length(p_data) not between 1 and 500 or
       (select count(*) from api.register_row where book=p_book)+jsonb_array_length(p_data)>1000 then return false; end if;
    if exists (
      select from jsonb_array_elements(p_data) item
      cross join jsonb_array_elements(b.fields) with ordinality f(def,n)
      where f.def->>'type'='lifecycle' and item->'fields'->>(n::int-1) is distinct from 'Đang sử dụng'
    ) then return false; end if;
    with added as (
      insert into api.register_row(book,code,fields,parent,linked)
      select p_book,x->>'code',x->'fields',b.parent,(x->>'linked')::uuid from jsonb_array_elements(p_data) x
      where (b.parent is null) = (x->>'linked' is null)
      returning id
    ) select jsonb_agg(id) into changed from added;
    if coalesce(jsonb_array_length(changed),0)<>jsonb_array_length(p_data) then raise exception 'Incomplete import'; end if;
  elsif p_action='edit' then
    pos := (p_data->>'column')::int;
    select fields into old_fields from api.register_row where book=p_book and id=(p_data->>'id')::uuid;
    if not found or pos is null or pos<0 or pos>=jsonb_array_length(b.fields)
       or b.fields->pos->>'type'='lifecycle'
       or jsonb_set(old_fields,array[pos::text],p_data->'fields'->pos) is distinct from p_data->'fields'
       or p_data->'fields'->pos is null then return false; end if;
    update api.register_row set fields=p_data->'fields' where book=p_book and id=(p_data->>'id')::uuid;
    if not found then return false; end if;
    changed:=p_data-'fields'||jsonb_build_object('before',old_fields->pos,'after',p_data->'fields'->pos);
  elsif p_action in ('request-retirement','approve-retirement','decline-retirement') then
    pos := (p_data->>'column')::int;
    if pos<0 or b.fields->pos->>'type' is distinct from 'lifecycle'
       or coalesce(length(trim(p_data->>'reason')),0) not between 1 and 250 then return false; end if;
    select fields->>pos into phase from api.register_row where book=p_book and id=(p_data->>'id')::uuid;
    if not found then return false; end if;
    if p_action='request-retirement' and phase='Đang sử dụng' and p_actor<>b.owner then
      next_phase := 'Chờ duyệt ngừng sử dụng';
    elsif p_action<>'request-retirement' and phase='Chờ duyệt ngừng sử dụng' and p_actor=b.owner then
      next_phase := case when p_action='approve-retirement' then 'Đã ngừng sử dụng' else 'Đang sử dụng' end;
    else return false; end if;
    update api.register_row set fields=jsonb_set(fields,array[pos::text],to_jsonb(next_phase)),
      retirement_reason=case when p_action='request-retirement' then p_data->>'reason' end
      where book=p_book and id=(p_data->>'id')::uuid;
    changed:=p_data || jsonb_build_object('before',phase,'after',next_phase);
  else return false;
  end if;
  update api.register_book set revision=revision+1 where id=p_book;
  insert into api.register_change(book,revision,actor,action,details) values(p_book,p_revision+1,p_actor,p_action,changed);
  return true;
end $$;

-- As in 044, with the unit among those a row can name.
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
  -- A team column names any group of the organization, or everybody in the unit the register is open to; a column of free text only a
  -- group the register is shared with.
  with due as (
    select item.id,(item.fields->>(r.config->>'due')::int)::date as deadline,
      case when 'don-vi:'||b.unit=item.fields->>(r.config->>'team')::int and b.fields->(r.config->>'team')::int->>'type'='team' then 'don-vi:'||b.unit else g.ma end as ma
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

-- As in 044, with the unit: its people, and the owner as long as they head it.
create or replace function api.register_notices(p_roles text[],p_user text default null,p_item uuid default null,p_login text default null)
returns table(book uuid,name text,item uuid,code text,label text,due date,recipient text) language sql stable security definer set search_path='' as $$
  select n.book,b.name,n.item,i.code,(
      select i.fields->>(k::int-1) from jsonb_array_elements(b.fields) with ordinality f(def,k)
      where f.def->>'type'='text' and f.def->'hidden' is distinct from 'true'::jsonb and k::int-1<>(r.config->>'team')::int and i.fields->>(k::int-1)<>'' order by k limit 1
    ),n.due,n.recipient from api.register_notice n
  join api.register_book b on b.id=n.book join api.register_row i on i.book=n.book and i.id=n.item
  join api.register_rule r on r.book=n.book
  where (n.recipient=any(p_roles) and (n.recipient in (b.reader,b.editor) or b.fields->(r.config->>'team')::int->>'type'='team')
      and (b.reader=any(p_roles) or b.editor=any(p_roles) or b.owner=p_user or api.register_member(b.unit,p_login))
    or n.recipient='don-vi:'||b.unit and (api.register_member(b.unit,p_login)
      or b.owner=p_user and exists(select from api.ns_don_vi u where u.ma_dv=b.unit and u.nhom_truong=any(p_roles)))) and b.retired_at is null
    and (p_item is null or n.item=p_item)
    and not exists(select from api.register_exception x where x.book=n.book and x.item=n.item
      and x.version=r.version and x.due=n.due and x.skipped_at is not null)
    and i.fields->>(r.config->>'team')::int=n.recipient
    and i.fields->>(r.config->>'due')::int=to_char(n.due,'YYYY-MM-DD')
    and not exists(select from jsonb_array_elements(b.fields) with ordinality f(def,k)
      where f.def->>'type'='lifecycle' and i.fields->>(k::int-1)<>'Đang sử dụng')
  order by n.due,n.book,i.code limit 100
$$;

-- As in 050.
create or replace function api.register_checked(p_book uuid,p_item uuid,p_due date,p_next date,p_user text,p_roles text[],p_login text default null)
returns text language plpgsql security definer set search_path='' as $$
declare b api.register_book; col int; rev int;
begin
  select * into b from api.register_book where id=p_book for update;
  if not found or not exists(select from api.register_notices(p_roles,p_user,p_item,p_login) n where n.book=p_book and n.due=p_due) then return 'gone'; end if;
  if p_next is null or p_next<=p_due or p_next<=(now() at time zone 'Asia/Ho_Chi_Minh')::date then return 'early'; end if;
  select (config->>'due')::int into col from api.register_rule where book=p_book;
  update api.register_row set fields=jsonb_set(fields,array[col::text],to_jsonb(to_char(p_next,'YYYY-MM-DD'))) where book=p_book and id=p_item;
  update api.register_book set revision=revision+1 where id=p_book returning revision into rev;
  insert into api.register_change(book,revision,actor,action,details)
    values(p_book,rev,p_user,'checked',jsonb_build_object('id',p_item,'column',col,'before',p_due,'after',p_next));
  return 'ok';
end $$;

revoke all on function api.register_member(text,text),api.register_apply(uuid,int,text,text,jsonb,text,text[]),api.register_execute(jsonb,int),
  api.register_notices(text[],text,uuid,text),api.register_checked(uuid,uuid,date,date,text,text[],text) from public,anon,app_user,app_service;
grant execute on function api.register_apply(uuid,int,text,text,jsonb,text,text[]),api.register_execute(jsonb,int),
  api.register_notices(text[],text,uuid,text),api.register_checked(uuid,uuid,date,date,text,text[],text) to app_service;
NOTIFY pgrst, 'reload schema';
