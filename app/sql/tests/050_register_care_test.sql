-- SPDX-License-Identifier: Apache-2.0
-- What an owner does with a register after making it (050_register_care.sql), and who is told that a row is due (044).
BEGIN;
SET LOCAL ROLE app_service;
DO $$
DECLARE
  k uuid := '00000000-0000-4000-8000-000000000501'; child uuid := '00000000-0000-4000-8000-000000000502'; a uuid; b uuid; c uuid; rev int; f jsonb;
  yesterday date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1; run jsonb;
BEGIN
  INSERT INTO api.register_book(id,owner,name,fields) VALUES
    (k,'u-chu','Máy','[{"name":"Tên","type":"text","required":true},{"name":"Đội","type":"team","required":false},{"name":"Hạn","type":"date","required":false}]');
  INSERT INTO api.register_book(id,owner,name,fields,parent) VALUES (child,'u-chu','Sửa chữa','[{"name":"Việc","type":"text","required":false}]',k);
  ASSERT api.register_apply(k,1,'u-chu','insert',jsonb_build_array(
    jsonb_build_object('code','M1','fields',jsonb_build_array('Máy in','ctsv',yesterday::text)),
    jsonb_build_object('code','M2','fields',jsonb_build_array('Máy chiếu','','2099-01-01')),
    jsonb_build_object('code','M3','fields',jsonb_build_array('Quạt','','2099-01-01'))));
  SELECT id INTO a FROM api.register_row WHERE book=k AND code='M1';
  SELECT id INTO b FROM api.register_row WHERE book=k AND code='M2';
  SELECT id INTO c FROM api.register_row WHERE book=k AND code='M3';

  ASSERT api.register_care(k,'u-khac',2,'rename','{"name":"X"}')='stale', 'only the owner';
  ASSERT api.register_care(k,'u-chu',1,'rename','{"name":"X"}')='stale', 'only on what the owner saw';
  ASSERT api.register_care(k,'u-chu',2,'rename','{"name":" "}')='invalid';
  ASSERT api.register_care(k,'u-chu',2,'rename','{"name":"Máy móc"}')='ok';
  ASSERT (SELECT name||revision FROM api.register_book WHERE id=k)='Máy móc3';

  -- Columns: what there is keeps place and type; new ones reach every row.
  SELECT fields INTO f FROM api.register_book WHERE id=k;
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',f-0))='invalid', 'a column is never removed';
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',jsonb_set(f,'{0,type}','"number"')))='invalid', 'nor changes its type';
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',f||'[{"name":"Mới","type":"text","required":true}]'))='invalid', 'a new one may stay empty';
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',f||'[{"name":"Mới","type":"la","required":false}]'))='invalid';
  f := jsonb_set(jsonb_set(f,'{0,name}','"Tên máy"'),'{0,hidden}','true')||'[{"name":"Duyệt","type":"status","required":true},{"name":"Nơi đặt","type":"text","required":false},{"name":"Còn dùng","type":"lifecycle","required":true}]';
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',jsonb_set(f,'{5,hidden}','true')))='invalid', 'the column that says what is in use is always shown';
  ASSERT api.register_care(k,'u-chu',3,'columns',jsonb_build_object('fields',f))='ok';
  ASSERT (SELECT fields FROM api.register_row WHERE id=b)='["Máy chiếu","","2099-01-01","Chờ xử lý","","Đang sử dụng"]'::jsonb, 'a hidden column keeps what it holds';
  -- A workflow still adds a row, also when the hidden column was required.
  ASSERT api.register_allow(k,'u-chu','zz-flow','{4}');
  ASSERT api.register_reserve(k,'zz-lan','u-lan','00000000-0000-4000-8000-000000000511','zz-flow','zz-flow:1','d','M9','{"4":"Kho"}')->>'state'='reserved';
  ASSERT (SELECT fields->>0||'|'||(fields->>3)||'|'||(fields->>4) FROM api.register_row WHERE book=k AND code='M9')='|Chờ xử lý|Kho';

  SELECT revision INTO rev FROM api.register_book WHERE id=k;
  ASSERT api.register_care(k,'u-chu',rev,'code',jsonb_build_object('id',b,'code','m1'))='taken', 'codes match without their case';
  ASSERT api.register_care(k,'u-chu',rev,'code',jsonb_build_object('id',b,'code','M-02'))='ok';
  ASSERT (SELECT code FROM api.register_row WHERE id=b)='M-02';
  ASSERT api.register_care(k,'u-chu',rev+1,'fill','{"column":3,"value":"x"}')='invalid', 'a protected column is not filled';
  ASSERT api.register_care(k,'u-chu',rev+1,'fill','{"column":1,"value":"ctsv"}')='ok';
  ASSERT (SELECT count(*) FROM api.register_row WHERE book=k AND fields->>1='ctsv')=4;
  ASSERT api.register_care(k,'u-chu',rev+2,'fill','{"column":1,"value":"ctsv"}')='stale', 'nothing is empty any more';

  -- Reminders. A team column reaches a group the register is not shared with, but only people who may read the register.
  ASSERT api.register_configure(k,'u-chu',0,'{"due":2,"team":1,"api":null,"webhook":null,"plugin":null,"data":false,"workflow":false,"schedule":null}')=1;
  SELECT revision INTO rev FROM api.register_book WHERE id=k;
  ASSERT api.register_care(k,'u-chu',rev,'columns',jsonb_build_object('fields',jsonb_set(f,'{2,hidden}','true')))='reminder', 'the date of the reminder stays';
  run := api.register_execute(jsonb_build_object('book',k,'version',1,'origin','manual','actor','u-chu','occurrence','1','day',yesterday),rev);
  ASSERT run->>'created'='1' AND run->>'unmatched'='0', run::text;
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{ctsv}','u-an')), 'being named in a row does not open the register';
  ASSERT (SELECT code||coalesce(label,'-') FROM api.register_notices('{ctsv}','u-chu'))='M1-', 'the owner may read it; a hidden column is not shown';
  ASSERT api.register_checked(k,a,yesterday,yesterday+400,'u-an','{ctsv}')='gone';
  ASSERT api.register_apply(k,rev,'u-chu','share','{"readers":["nhan-vien"],"editor":null}');
  ASSERT (SELECT count(*) FROM api.register_notices('{ctsv,nhan-vien}','u-an'))=1 AND NOT EXISTS(SELECT FROM api.register_notices('{nhan-vien}','u-an'));
  ASSERT api.register_checked(k,a,yesterday,yesterday+1,'u-an','{ctsv,nhan-vien}')='early', 'today is not later';
  ASSERT api.register_checked(k,a,yesterday-1,yesterday+400,'u-an','{ctsv,nhan-vien}')='gone', 'only the day it waits for';
  ASSERT api.register_checked(k,b,yesterday,yesterday+400,'u-an','{ctsv,nhan-vien}')='gone', 'only a row that waits';
  ASSERT api.register_checked(k,a,yesterday,yesterday+400,'u-an','{ctsv,nhan-vien}')='ok';
  ASSERT (SELECT fields->>2 FROM api.register_row WHERE id=a)=(yesterday+400)::text;
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{ctsv,nhan-vien}','u-an'));
  ASSERT api.register_checked(k,a,yesterday,yesterday+500,'u-an','{ctsv,nhan-vien}')='gone', 'once';

  -- Deleting a row.
  SELECT revision INTO rev FROM api.register_book WHERE id=k;
  ASSERT api.register_care(k,'u-chu',rev,'remove',jsonb_build_object('id',(SELECT id FROM api.register_row WHERE book=k AND code='M9')))='used';
  ASSERT api.register_apply(child,1,'u-chu','insert',jsonb_build_array(jsonb_build_object('code','S1','fields','["x"]'::jsonb,'linked',b)));
  ASSERT api.register_care(k,'u-chu',rev,'remove',jsonb_build_object('id',b))='linked';
  ASSERT api.register_care(k,'u-chu',rev,'remove',jsonb_build_object('id',a))='ok', 'its reminders go with it';
  ASSERT api.register_care(k,'u-chu',rev+1,'remove',jsonb_build_object('id',a))='stale';
  ASSERT (SELECT size FROM api.register_sizes(array[k]))=3;

  -- Out of use, and back.
  rev := rev+1;
  ASSERT api.register_care(k,'u-chu',rev,'retire','{}')='open', 'a workflow would fail without a word';
  ASSERT api.register_allow(k,'u-chu','zz-flow',NULL);
  ASSERT api.register_care(k,'u-chu',rev,'retire','{}')='parent';
  ASSERT api.register_care(child,'u-chu',2,'retire','{}')='ok';
  ASSERT api.register_care(k,'u-chu',rev,'retire','{}')='ok';
  ASSERT NOT api.register_allow(k,'u-chu','zz-flow','{4}'), 'no workflow opens it';
  ASSERT api.register_care(k,'u-chu',rev+1,'rename','{"name":"X"}')='stale';
  ASSERT api.register_execute(jsonb_build_object('book',k,'version',1,'origin','manual','actor','u-chu','occurrence','2','day',yesterday),rev+1) IS NULL, 'nor reminds anybody';
  ASSERT api.register_care(child,'u-chu',3,'reopen','{}')='parent-retired';
  ASSERT api.register_care(k,'u-chu',rev+1,'reopen','{}')='ok' AND api.register_care(child,'u-chu',3,'reopen','{}')='ok';
  ASSERT (SELECT count(*) FROM api.register_row WHERE book=k)=3, 'with every row';

  -- The history, for the owner only.
  ASSERT NOT EXISTS(SELECT FROM api.register_changes(k,'u-khac'));
  ASSERT (SELECT string_agg(action,' ' ORDER BY changed_at,action)  IS NOT NULL FROM api.register_changes(k,'u-chu'));
  ASSERT (SELECT array_agg(action) @> '{retire,reopen,remove,checked,share,fill,code,columns,rename,insert}' FROM api.register_changes(k,'u-chu'));
  ASSERT (SELECT array_agg(action) FROM api.register_changes(k,'u-chu',b))='{fill,code,insert}', 'one row, newest first';
  ASSERT (SELECT actor FROM api.register_changes(k,'u-chu',a) WHERE action='checked')='u-an', 'with the person';
  ASSERT (SELECT details->>'count' FROM api.register_changes(k,'u-chu') WHERE action='fill')='3';
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT NOT has_function_privilege('app_user','api.register_care(uuid,text,int,text,jsonb)','EXECUTE') AND NOT has_function_privilege('anon','api.register_checked(uuid,uuid,date,date,text,text[],text)','EXECUTE')
    AND NOT has_function_privilege('app_user','api.register_notices(text[],text,uuid,text)','EXECUTE') AND NOT has_function_privilege('app_user','api.register_changes(uuid,text,uuid)','EXECUTE');
  ASSERT NOT has_table_privilege('app_service','api.register_row','UPDATE,DELETE') AND NOT has_table_privilege('app_service','api.register_change','SELECT');
END $$;
ROLLBACK;
