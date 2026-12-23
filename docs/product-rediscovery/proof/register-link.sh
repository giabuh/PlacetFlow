#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Concurrency and rights of app/sql/048_register_link.sql. Only the disposable database created here receives SQL.
set -euo pipefail
cd "$(dirname "$0")/../../.."
db=$(docker run --rm -d --name "pf-register-link-$$-$RANDOM" --network none --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -e POSTGRES_HOST_AUTH_METHOD=trust pgvector/pgvector:pg17)
out=$(mktemp -d)
trap 'docker rm -f "$db" >/dev/null; rm -rf "$out"' EXIT
for _ in {1..120}; do
  if docker exec "$db" pg_isready -q -h 127.0.0.1 -U postgres; then break; fi
  sleep 0.5
done
sql() { docker exec -i "$db" psql -X -q -At -U postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon; create role app_user; create role app_service;
create schema api;
grant usage on schema api to app_service, app_user, anon;
alter default privileges in schema api grant select, insert, update, delete on tables to app_user;
create table api.vai_tro(ma text primary key);
create table api.plugin(id text, version text, enabled boolean, removed_at timestamptz);
SQL
for _ in 1 2; do
  for f in 001_app 038_registers 043_register_retirement 044_register_automation 045_register_template 048_register_link; do sql <"app/sql/$f.sql"; done
done
book=11111111-1111-4111-8111-111111111111
full=22222222-2222-4222-8222-222222222222
child=33333333-3333-4333-8333-333333333333
sql <<SQL
insert into api.register_book(id,owner,name,fields) values
  ('$book','u-owner','A','[{"name":"Name","type":"text","required":true},{"name":"Amount","type":"number","required":false},{"name":"Checked","type":"status","required":true},{"name":"Use","type":"lifecycle","required":true}]'),
  ('$full','u-owner','Full','[{"name":"Name","type":"text","required":false}]');
insert into api.register_book(id,owner,name,fields,parent) values ('$child','u-owner','Child','[{"name":"Name","type":"text","required":false}]','$book');
insert into api.register_rule(book,version,config,after_revision) values ('$book',1,'{"due":0,"team":0,"data":true,"workflow":false}',1);
insert into api.register_row(book,code,fields) select '$full','R'||i,'["x"]' from generate_series(1,1000) i;
do \$\$ begin
  assert not api.register_allow('$book','u-other','flow','{0}'), 'another administrator cannot open the register';
  assert api.register_allow('$book','u-owner','flow','{0,1,2,3}') and api.register_allow('$book','u-owner','narrow','{0}'), 'the owner can';
  assert api.register_allow('$book','u-other','narrow','{0}'), 'a later publisher uses the grant that exists';
  assert not api.register_allow('$book','u-other','narrow','{0,1}'), 'but cannot widen it';
  assert not api.register_allow('$book','u-other','narrow',null), 'or withdraw it';
  assert api.register_allow('$book','u-owner','union','{1}') and api.register_allow('$book','u-owner','union','{0}');
  assert (select columns from api.register_workflow where process_key='union')='{0,1}', 'publishing again keeps the columns of the release before';
  assert api.register_allow('$full','u-owner','flow','{0}') and api.register_allow('$child','u-owner','flow','{0}');
end \$\$;
SQL
reserve() { # book request code columns [actor] [process] [digest]
  sql -c "set role app_service" -c "select api.register_reserve('$1','${5:-lan}','u-lan','$2','${6:-flow}','${6:-flow}:1:x','${7:-d}','$3','$4')"
}
state() { reserve "$@" | sed -E 's/.*"state": "([a-z-]+)".*/\1/'; }
is() { [[ "$2" == "$3" ]] || { echo "FAIL $1: expected $3, got $2" >&2; exit 1; }; echo "ok $1"; }
uuid() { cat /proc/sys/kernel/random/uuid; }

# Twenty people submit the same new code at once, in both letter cases, each with their own request.
for i in {1..20}; do code='ĐT-01'; if ((i % 2)); then code='đt-01'; fi; reserve "$book" "$(uuid)" "$code" '{"0":"An","1":5}' >"$out/new$i" & done
wait
is 'one row for one new code' "$(sql -c "select count(*) from api.register_row where book='$book'")" 1
is 'every case is linked' "$(sql -c "select count(*) from api.register_case where book='$book'")" 20
is 'only one submission created the row' "$(cat "$out"/new* | grep -c '"created": true')" 1
is 'the revision moved once' "$(sql -c "select revision from api.register_book where id='$book'")" 2
is 'the change is an insert by the sender' "$(sql -c "select action||' '||actor||' '||jsonb_array_length(details) from api.register_change where book='$book'")" 'insert u-lan 1'
is 'the automation sees new data' "$(sql -c "select origin||' '||occurrence from api.register_pending()")" 'data 2'
is 'controlled columns start at their default' "$(sql -c "select fields->>2||'|'||(fields->>3) from api.register_row where book='$book'")" 'Chờ xử lý|Đang sử dụng'

# One submission sent twenty times.
r=$(uuid)
for i in {1..20}; do reserve "$book" "$r" 'NEW' '{"0":"Bình"}' >"$out/same$i" & done
wait
is 'one reservation for one submission' "$(cat "$out"/same* | grep -c '"state": "reserved"')" 1
is 'the rest are repeats' "$(cat "$out"/same* | grep -c '"state": "repeat"')" 19
is 'changed values under the same submission' "$(state "$book" "$r" 'NEW' '{"0":"Khác"}' lan flow other)" conflict
first=$(sql -c "select id from api.register_case where request='$r' and actor='lan'")
is 'which names the case it was' "$(reserve "$book" "$r" 'NEW' '{"0":"Khác"}' lan flow other | grep -c "$first")" 1
is 'another person may reuse the uuid' "$(state "$book" "$r" 'NEW' '{"0":"Bình"}' mai)" reserved

# The row wins over what was typed.
got=$(reserve "$book" "$(uuid)" 'new' '{"0":"Chi","1":""}')
is 'differences are returned' "$(grep -o '"differences": [^]]*]' <<<"$got")" '"differences": [0]'
is 'without what the register holds' "$(grep -c 'Bình' <<<"$got" || true)" 0
is 'the row is kept' "$(sql -c "select fields->>0 from api.register_row where code='NEW'")" 'Bình'

is 'no grant' "$(state "$book" "$(uuid)" 'NEW' '{"0":"x"}' lan elsewhere)" not-allowed
is 'a column the owner did not open' "$(state "$book" "$(uuid)" 'NEW' '{"0":"x","1":5}' lan narrow)" not-allowed
withdrawn=$(uuid)
is 'an allowed column' "$(state "$book" "$withdrawn" 'NEW' '{"0":"Bình"}' lan narrow)" reserved
sql -c "select api.register_allow('$book','u-owner','narrow',null)" >/dev/null
is 'withdrawn after publication' "$(state "$book" "$(uuid)" 'NEW' '{"0":"Bình"}' lan narrow)" not-allowed
is 'a submission already received is still found' "$(state "$book" "$withdrawn" 'NEW' '{"0":"Bình"}' lan narrow)" repeat
is 'unknown register' "$(state 99999999-9999-4999-8999-999999999999 "$(uuid)" 'NEW' '{}')" missing
is 'status column' "$(state "$book" "$(uuid)" 'C1' '{"0":"x","2":"Đã xác nhận"}')" invalid
is 'lifecycle column on an existing row' "$(state "$book" "$(uuid)" 'NEW' '{"3":"Đã ngừng sử dụng"}')" invalid
is 'column out of range' "$(state "$book" "$(uuid)" 'C1' '{"0":"x","9":"x"}')" invalid
is 'text in a number column' "$(state "$book" "$(uuid)" 'C1' '{"0":"x","1":"x"}')" invalid
is 'required column left blank' "$(state "$book" "$(uuid)" 'C1' '{"0":""}')" required
is 'the 1,000 row limit' "$(state "$full" "$(uuid)" 'ONE-MORE' '{"0":"x"}')" full
is 'a full register still links' "$(state "$full" "$(uuid)" 'r1000' '{"0":"x"}')" reserved
is 'a child register has no link code to use' "$(state "$child" "$(uuid)" 'C1' '{"0":"x"}')" parent
sql -c "update api.register_row set fields=jsonb_set(fields,'{3}','\"Đã ngừng sử dụng\"') where code='NEW'"
is 'a retired row' "$(state "$book" "$(uuid)" 'new' '{"0":"Bình"}')" retired
is 'a repeat survives retirement' "$(state "$book" "$r" 'NEW' '{"0":"Bình"}')" repeat
sql -c "insert into api.register_row(book,code,fields) values ('$full','dup','[\"x\"]')" -c "update api.register_row set code='DUP' where book='$full' and code='R5'"
is 'two legacy rows that fold together' "$(state "$full" "$(uuid)" 'Dup' '{}')" ambiguous
is 'nothing refused was written' "$(sql -c "select count(*) from api.register_row where code in ('C1','ONE-MORE')")" 0

sql <<SQL
do \$\$ declare c api.register_case; other uuid; r jsonb; begin
  select * into c from api.register_case where request='$r' and actor='lan';
  select id into other from api.register_case where request='$r' and actor='mai';
  assert api.register_retry(c.id)='wait', 'a fresh attempt cannot be taken over';
  update api.register_case set attempted_at=now()-interval '11 minutes' where id=c.id;
  begin
    assert api.register_retry(c.id)='retired', 'nothing starts on a retired row';
    assert not exists(select from api.register_case where id=c.id), 'and the refused submission is let go';
    raise exception using errcode='P0099';
  exception when sqlstate 'P0099' then null; end;
  update api.register_row set fields=jsonb_set(fields,'{3}','"Đang sử dụng"') where code='NEW';
  update api.register_workflow set owner='u-before' where book='$book' and process_key='flow';
  begin
    assert api.register_retry(c.id)='not-allowed', 'or without the permission of the owner there is now';
    assert not exists(select from api.register_case where id=c.id);
    raise exception using errcode='P0099';
  exception when sqlstate 'P0099' then null; end;
  update api.register_workflow set owner='u-owner' where book='$book' and process_key='flow';
  assert api.register_retry(c.id)='retry' and api.register_retry(c.id)='wait', 'one caller takes over an old attempt';
  r := api.register_attach(c.id,'p1','Title');
  assert r->>'owner'='lan' and r->>'process_instance_id'='p1' and r->>'process_key'='flow' and r->>'title'='Title';
  assert api.register_attach(c.id,'p1','Again') = r, 'attaching twice changes nothing';
  assert api.register_attach(c.id,'p2','Title') is null, 'a case keeps its instance';
  assert not api.register_release(c.id), 'a started case cannot be released';
  begin perform api.register_attach(other,'p1','Title'); assert false, 'one instance, one row'; exception when unique_violation then null; end;
  assert api.register_release(other), 'an attempt that never started can be';
  delete from api.requests;
  assert api.register_attach(c.id,'p1','Title') is null, 'a removed request does not come back';
  begin insert into api.register_case(book,item,actor,request,process_key,definition,digest) values('$book',gen_random_uuid(),'a',gen_random_uuid(),'f','f','d');
    assert false, 'a link needs its row'; exception when foreign_key_violation then null; end;
  assert not has_table_privilege('app_user','api.register_case','SELECT') and not has_table_privilege('app_user','api.register_workflow','SELECT');
  assert has_table_privilege('app_service','api.register_case','SELECT') and not has_table_privilege('app_service','api.register_case','INSERT,UPDATE,DELETE');
  assert not has_table_privilege('app_service','api.register_workflow','INSERT,UPDATE,DELETE');
  assert (select bool_and(has_function_privilege('app_service',p.oid,'EXECUTE') and not has_function_privilege('app_user',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE'))
    and count(*)=7 from pg_proc p where p.proname in ('register_allow','register_reserve','register_attach','register_release','register_retry','register_ended','register_withdraw'));
  assert not has_function_privilege('app_service','api.register_take_back(api.register_case)','EXECUTE');
end \$\$;
SQL
# A refused start takes back the row it added, and only that.
release() { sql -c "select api.register_release((select id from api.register_case where request='$1'))" >/dev/null; }
rows() { sql -c "select count(*) from api.register_row where book='$book' and code='$1'"; }
one=$(uuid); two=$(uuid)
reserve "$book" "$one" 'GONE' '{"0":"x"}' >/dev/null; reserve "$book" "$two" 'GONE' '{"0":"x"}' >/dev/null
release "$one"
is 'another submission still needs the row' "$(rows GONE)" 1
release "$two"
is 'the last refusal takes the row back' "$(rows GONE)" 0
is 'and the log says so' "$(sql -c "select action||' '||actor from api.register_change where book='$book' order by revision desc limit 1")" 'withdraw u-lan'
is 'at the revision of the register' "$(sql -c "select b.revision=max(c.revision) from api.register_book b join api.register_change c on c.book=b.id where b.id='$book' group by b.revision")" t
is 'the corrected submission starts over' "$(state "$book" "$one" 'GONE' '{"0":"y"}')" reserved
sql -c "select api.register_attach((select id from api.register_case where request='$one'),'p-gone','Title')" >/dev/null
three=$(uuid); reserve "$book" "$three" 'GONE' '{"0":"y"}' >/dev/null; release "$three"
is 'a row with a running case stays' "$(rows GONE)" 1
four=$(uuid); reserve "$book" "$four" 'KEPT' '{"0":"x"}' >/dev/null
sql -c "select api.register_apply('$book',(select revision from api.register_book where id='$book'),'u-owner','edit',(select jsonb_build_object('id',id,'column',0,'fields',jsonb_set(fields,'{0}','\"Edited\"')) from api.register_row where code='KEPT'))" >/dev/null
release "$four"
is 'a row someone edited stays' "$(rows KEPT)" 1
five=$(uuid); reserve "$full" "$five" 'r7' '{"0":"x"}' >/dev/null; release "$five"
is 'a row that was there before stays' "$(sql -c "select count(*) from api.register_row where book='$full' and code='R7'")" 1

# A request its sender takes back takes the row it added with it, and only that.
run() { reserve "$book" "$1" "$2" '{"0":"x"}' >/dev/null; sql -c "select api.register_attach((select id from api.register_case where request='$1'),'$3','Title')" >/dev/null; }
withdraw() { sql -c "set role app_service" -c "select api.register_withdraw('$1')" >/dev/null; }
six=$(uuid); seven=$(uuid); run "$six" 'BACK' p-back; run "$seven" 'BACK' p-back-2
withdraw p-back
is 'a row another case uses stays' "$(rows BACK)" 1
is 'the case taken back stays in the history of the row' "$(sql -c "select withdrawn||' '||made||' '||ended from api.register_case where run='p-back'")" 'true false true'
withdraw p-back; withdraw p-back-2; withdraw p-back-2; withdraw p-unknown
is 'the last one takes the row with it' "$(rows BACK) $(sql -c "select count(*) from api.register_case where run in ('p-back','p-back-2')")" '0 0'
is 'once, at the revision of the register' "$(sql -c "select b.revision=max(c.revision) from api.register_book b join api.register_change c on c.book=b.id where b.id='$book' group by b.revision")" t
eight=$(uuid); run "$eight" 'KEPT' p-kept; withdraw p-kept
is 'a row that was there before keeps the case' "$(rows KEPT) $(sql -c "select withdrawn from api.register_case where run='p-kept'")" '1 t'
nine=$(uuid); ten=$(uuid); run "$nine" 'HEIR' p-heir; run "$ten" 'HEIR' p-heir-2
withdraw p-heir-2; withdraw p-heir
is 'a case taken back before does not hold the row' "$(rows HEIR)" 0

# A take-over that is refused leaves nothing behind either.
late=$(uuid); reserve "$book" "$late" 'LATE' '{"0":"x"}' >/dev/null
sql -c "update api.register_case set attempted_at=now()-interval '11 minutes' where request='$late'" -c "update api.register_workflow set owner='u-before' where book='$book' and process_key='flow'"
is 'a refused take-over' "$(sql -c "select api.register_retry((select id from api.register_case where request='$late'))")" not-allowed
is 'takes its row back' "$(rows LATE)" 0
sql -c "update api.register_workflow set owner='u-owner' where book='$book' and process_key='flow'"

# One person cannot fill a register with cases that are still open.
sql -c "do \$\$ begin for i in 1..100 loop perform api.register_reserve('$book','many','u-many',gen_random_uuid(),'flow','flow:1:x','d','M'||i,'{\"0\":\"x\"}'); end loop; end \$\$"
sql -c "update api.register_case set run='m-'||id where actor='many' and item in (select id from api.register_row where code in ('M1','M2'))"
is 'the limit of new rows for one person' "$(state "$book" "$(uuid)" 'M101' '{"0":"x"}' many)" many
is 'it lists the started cases' "$(reserve "$book" "$(uuid)" 'M101' '{"0":"x"}' many | grep -o 'm-' | wc -l)" 2
is 'a row that exists is not counted' "$(state "$book" "$(uuid)" 'M1' '{"0":"x"}' many)" reserved
is 'another person is not affected' "$(state "$book" "$(uuid)" 'M101' '{"0":"x"}' mai)" reserved
sql -c "select api.register_ended(array(select run from api.register_case where actor='many' and run is not null limit 1))" >/dev/null
is 'one finished case makes room for one' "$(state "$book" "$(uuid)" 'M102' '{"0":"x"}' many) $(state "$book" "$(uuid)" 'M103' '{"0":"x"}' many)" 'reserved many'

# A new owner: the old owner's permission lapses, open cases do not.
open=$(uuid)
sent=$(uuid)
is 'before the change of owner' "$(state "$book" "$open" 'OWN' '{"0":"x"}')" reserved
is 'and one that is already running' "$(state "$book" "$sent" 'OWN' '{"0":"x"}')" reserved
sql <<SQL
do \$\$ begin
  assert api.register_attach((select id from api.register_case where request='$sent'),'p-run','Title') is not null;
  update api.register_book set owner='u-new' where id='$book';
  assert not api.register_allow('$book','u-owner','flow','{0}'), 'the former owner cannot open it';
  assert not api.register_allow('$book','u-owner','flow',null), 'or close it';
end \$\$;
SQL
is 'new starts stop' "$(state "$book" "$(uuid)" 'OWN' '{"0":"x"}')" not-allowed
is 'a start in flight is still found' "$(state "$book" "$open" 'OWN' '{"0":"x"}')" repeat
sql <<SQL
do \$\$ begin
  assert api.register_attach((select id from api.register_case where request='$open'),'p-late','Title') is not null, 'and can finish';
  assert (select count(*) from api.register_case where run in ('p-run','p-late'))=2 and (select count(*) from api.requests where process_instance_id in ('p-run','p-late'))=2, 'running cases stay';
  assert api.register_allow('$book','u-new','flow','{0}');
end \$\$;
SQL
is 'the new owner opens it again' "$(state "$book" "$(uuid)" 'OWN' '{"0":"x"}')" reserved
echo 'Register links: concurrency, refusals, recovery and privileges passed.'
