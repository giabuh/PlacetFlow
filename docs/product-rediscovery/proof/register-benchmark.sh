#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
set -euo pipefail
pg=$(docker run -d --rm --network none -e POSTGRES_HOST_AUTH_METHOD=trust pgvector/pgvector:pg17)
trap 'docker rm -fv "$pg" >/dev/null' EXIT
for _ in {1..60}; do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i "$pg" psql -X -U postgres -qAt -v ON_ERROR_STOP=1 <<'SQL'
select version();
set jit=off;
set max_parallel_workers_per_gather=0;
create table typed(book int,id bigint,code text,team int,due date,cost int,note text,primary key(book,id),unique(book,code));
create table flexible(book int,id bigint,code text,team int,fields jsonb,primary key(book,id),unique(book,code));
create table catalog(book int,field text,kind text,primary key(book,field));
insert into typed select 1,n,'EQ-'||n,n%100,date '2026-01-01'+(n%365),n%997,'Note '||n from generate_series(1,100000)n;
insert into flexible select book,id,code,team,jsonb_build_object('due',due,'cost',cost,'note',note) from typed;
create index on typed(book,due);
create index on flexible(book,(fields->>'due'));
analyze typed;
analyze flexible;
select 'bytes including indexes',pg_total_relation_size('typed'),pg_total_relation_size('flexible');
create temp table timings(op text,variant text,iteration int,ms numeric);
create function bench(op text,variant text,i int,statement text) returns void language plpgsql as $$
declare t timestamptz; elapsed numeric;
begin
  -- Each trial starts from the same logical state. Exclude the subtransaction rollback.
  begin
    t:=clock_timestamp();
    execute statement;
    elapsed:=extract(epoch from clock_timestamp()-t)*1000;
    raise exception sqlstate 'Z0001';
  exception when sqlstate 'Z0001' then null;
  end;
  insert into timings values(op,variant,i,elapsed);
end $$;
do $$
declare r record; i int;
begin
  for r in select * from (values
    ('lookup 1000', $q$select (select note from typed where book=1 and code='EQ-'||(n*97)) from generate_series(1,1000)n$q$,
      $q$select (select fields->>'note' from flexible where book=1 and code='EQ-'||(n*97)) from generate_series(1,1000)n$q$),
    ('report', $q$select team,sum(cost) from typed where book=1 and due<'2026-04-01' group by team$q$,
      $q$select team,sum((fields->>'cost')::int) from flexible where book=1 and fields->>'due'<'2026-04-01' group by team$q$),
    ('write 1000', $q$update typed set note='New' where book=1 and id<=1000$q$,
      $q$update flexible set fields=jsonb_set(fields,'{note}','"New"') where book=1 and id<=1000$q$),
    ('optional field', $q$alter table typed add column supplier text$q$,
      $q$insert into catalog values(1,'supplier','text')$q$),
    ('change cost type', $q$alter table typed alter column cost type text using cost::text$q$,
      $q$update flexible set fields=jsonb_set(fields,'{cost}',to_jsonb(fields->>'cost')) where book=1$q$)
  ) as workloads(op,a,b) loop
    for i in 0..5 loop
      if i%2=0 then perform bench(r.op,'typed',i,r.a); end if;
      perform bench(r.op,'flexible',i,r.b);
      if i%2=1 then perform bench(r.op,'typed',i,r.a); end if;
    end loop;
  end loop;
end $$;
select op,variant,percentile_cont(0.5) within group(order by ms),array_agg(ms order by iteration)
from timings where iteration>0 group by op,variant order by op,variant;
select 'mismatches',count(*) from typed t full join flexible f using(book,id,code,team)
where (t.due,t.cost,t.note) is distinct from ((fields->>'due')::date,(fields->>'cost')::int,fields->>'note');
SQL
