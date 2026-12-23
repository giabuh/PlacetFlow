-- SPDX-License-Identifier: Apache-2.0
-- A standalone register is a private workspace until its owner grants a group access.
create table if not exists api.register_book (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  name text not null,
  fields jsonb not null,
  parent uuid references api.register_book(id),
  reader text references api.vai_tro(ma),
  editor text references api.vai_tro(ma),
  revision int not null default 1,
  unique(id,parent)
);
-- Out of use: only its owner still sees it (server/registers/model.ts access), and can bring it back.
alter table api.register_book add column if not exists retired_at timestamptz;
create index if not exists register_owner on api.register_book(owner);
create table if not exists api.register_row (
  book uuid references api.register_book(id) not null,
  id uuid default gen_random_uuid() not null,
  code text not null,
  fields jsonb not null,
  parent uuid,
  linked uuid,
  primary key(book,id),
  unique(book,code),
  check ((parent is null) = (linked is null)),
  foreign key(book,parent) references api.register_book(id,parent),
  foreign key(parent,linked) references api.register_row(book,id)
);
create index if not exists register_link on api.register_row(parent,linked);
create table if not exists api.register_change (
  book uuid references api.register_book(id),
  revision int not null,
  actor text not null,
  action text not null,
  changed_at timestamptz default now(),
  details jsonb not null,
  primary key(book,revision)
);
revoke all on api.register_book,api.register_row,api.register_change from public, anon, app_user, app_service;
grant select,insert on api.register_book to app_service;
grant select on api.register_row to app_service;

-- Serialize the complete batch against the revision used for rights and duplicate checks.
create or replace function api.register_apply(p_book uuid,p_revision int,p_actor text,p_action text,p_data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare b api.register_book; changed jsonb;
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
    with added as (
      insert into api.register_row(book,code,fields,parent,linked)
      select p_book,x->>'code',x->'fields',b.parent,(x->>'linked')::uuid from jsonb_array_elements(p_data) x
      where (b.parent is null) = (x->>'linked' is null)
      returning id
    ) select jsonb_agg(id) into changed from added;
    if coalesce(jsonb_array_length(changed),0)<>jsonb_array_length(p_data) then raise exception 'Incomplete import'; end if;
  elsif p_action='edit' then
    update api.register_row set fields=p_data->'fields' where book=p_book and id=(p_data->>'id')::uuid;
    if not found then return false; end if;
    changed:=p_data-'fields';
  else return false;
  end if;
  update api.register_book set revision=revision+1 where id=p_book;
  insert into api.register_change(book,revision,actor,action,details) values(p_book,p_revision+1,p_actor,p_action,changed);
  return true;
end $$;
revoke all on function api.register_apply(uuid,int,text,text,jsonb) from public,anon,app_user;
grant execute on function api.register_apply(uuid,int,text,text,jsonb) to app_service;
