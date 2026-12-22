-- SPDX-License-Identifier: Apache-2.0
alter table api.register_row add column if not exists retirement_reason text;

-- Serialize the complete batch against the revision used for rights and duplicate checks.
create or replace function api.register_apply(p_book uuid,p_revision int,p_actor text,p_action text,p_data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare b api.register_book; changed jsonb; pos int; old_fields jsonb; phase text; next_phase text;
begin
  select * into b from api.register_book where id=p_book and revision=p_revision for update;
  if not found then return false; end if;
  if p_action='share' then
    if b.owner<>p_actor then return false; end if;
    update api.register_book set reader=p_data->>'reader', editor=p_data->>'editor' where id=p_book;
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
    changed:=p_data-'fields';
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
revoke all on function api.register_apply(uuid,int,text,text,jsonb) from public,anon,app_user;
grant execute on function api.register_apply(uuid,int,text,text,jsonb) to app_service;
