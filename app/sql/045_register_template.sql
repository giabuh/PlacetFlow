-- SPDX-License-Identifier: Apache-2.0
-- Only the portable schema is retained. Grants, schedules and rows remain local.
alter table api.register_book add column if not exists template jsonb;
alter table api.register_book add column if not exists previous_template jsonb;

create or replace function api.register_template(p_book uuid,p_owner text,p_revision int,p_action text,p_data jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare b api.register_book; prior jsonb;
begin
  select * into b from api.register_book where id=p_book and owner=p_owner and revision=p_revision for update;
  if not found or p_action not in ('upgrade','detach','restore-template') then return false; end if;
  prior := jsonb_build_object('name',b.name,'fields',b.fields,'template',b.template);
  if p_action='restore-template' then
    if b.previous_template is null then return false; end if;
    p_data := b.previous_template;
  elsif b.template is null then return false;
  elsif p_action='detach' then p_data := prior || '{"template":null}'::jsonb;
  end if;
  if jsonb_array_length(p_data->'fields') is distinct from jsonb_array_length(b.fields) or exists (
    select from jsonb_array_elements(b.fields) with ordinality f(def,k)
    where (def-'name') is distinct from ((p_data->'fields'->(k::int-1))-'name')
  ) then return false; end if;
  update api.register_book set name=p_data->>'name',fields=p_data->'fields',template=nullif(p_data->'template','null'::jsonb),
    previous_template=case when p_action<>'restore-template' then prior end,revision=revision+1 where id=p_book;
  insert into api.register_change(book,revision,actor,action,details)
    values(p_book,p_revision+1,p_owner,p_action,jsonb_build_object('before',b.template->>'version','after',p_data#>>'{template,version}'));
  return true;
end $$;
revoke all on function api.register_template(uuid,text,int,text,jsonb) from public,anon,app_user;
grant execute on function api.register_template(uuid,text,int,text,jsonb) to app_service;
