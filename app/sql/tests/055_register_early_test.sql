-- SPDX-License-Identifier: Apache-2.0
-- Reminders before the day and several groups that read (055_register_early.sql).
BEGIN;
INSERT INTO api.vai_tro(ma,ten) VALUES ('zz-kho','Kho'),('zz-mua','Mua hàng'),('zz-ktt','Kế toán trưởng'),('zz-la','Nhóm khác');
SET LOCAL ROLE app_service;
DO $$
DECLARE
  k uuid := '00000000-0000-4000-8000-000000000551'; near uuid; run jsonb; v int;
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  config jsonb := '{"due":2,"team":1,"api":null,"webhook":null,"plugin":null,"data":false,"workflow":false,"schedule":{"time":"00:00","zone":"Asia/Ho_Chi_Minh"}}';
  nobody jsonb := '{"readers":[],"editor":null,"unit":null,"unit_edit":false}';
BEGIN
  INSERT INTO api.register_book(id,owner,name,fields) VALUES
    (k,'u-chu','Hợp đồng','[{"name":"Tên","type":"text","required":false},{"name":"Nhóm","type":"team","required":false},{"name":"Hết hạn","type":"date","required":false}]');
  ASSERT api.register_apply(k,1,'u-chu','insert',jsonb_build_array(
    jsonb_build_object('code','DUNG','fields',jsonb_build_array('Đúng 30 ngày','zz-ktt',(today+30)::text)),
    jsonb_build_object('code','XA','fields',jsonb_build_array('Hơn 30 ngày','zz-ktt',(today+31)::text)),
    jsonb_build_object('code','TRONG','fields',jsonb_build_array('Chưa ghi ngày','zz-ktt','')),
    jsonb_build_object('code','AI','fields',jsonb_build_array('Chưa giao','',(today+5)::text))));
  SELECT id INTO near FROM api.register_row WHERE book=k AND code='DUNG';

  -- Several groups read; each code must exist, and a list is asked for.
  ASSERT NOT api.register_apply(k,2,'u-chu','share',nobody||'{"readers":["zz-mua","khong-co"]}'), 'an unknown group';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',(nobody-'readers')||'{"reader":"zz-mua"}'), 'the old form does not take away every group unnoticed';
  ASSERT api.register_apply(k,2,'u-chu','share',nobody||'{"readers":["zz-ktt","zz-mua","zz-mua"]}');
  ASSERT (SELECT readers='{zz-ktt,zz-mua}' AND reader IS NULL FROM api.register_book WHERE id=k);
  ASSERT NOT api.register_apply(k,3,'u-mua','edit',jsonb_build_object('id',near,'column',0,'fields',jsonb_build_array('X','zz-ktt',(today+30)::text)),'mua','{zz-mua}'), 'reading is not editing';

  -- On the day: nothing is due yet.
  v := api.register_configure(k,'u-chu',0,config);
  run := api.register_execute(jsonb_build_object('book',k,'version',v,'origin','manual','actor','u-chu','occurrence','1','day',today),3);
  ASSERT run->>'due'='0', run::text;
  -- Thirty days before: the thirtieth day counts, the thirty-first does not.
  v := api.register_configure(k,'u-chu',v,config||'{"before":30}');
  run := api.register_execute(jsonb_build_object('book',k,'version',v,'origin','manual','actor','u-chu','occurrence','2','day',today),3);
  ASSERT run->>'due'='2' AND run->>'created'='1' AND run->>'unmatched'='1', run::text;
  ASSERT (SELECT array_agg(code) FROM api.register_notices('{zz-ktt}','u-ktt'))='{DUNG}';
  -- A row nobody is named for can be tried again before its day.
  ASSERT api.register_care(k,'u-chu',3,'fill','{"column":1,"value":"zz-ktt"}')='ok';
  run := api.register_execute(jsonb_build_object('book',k,'version',v,'origin','recovery','actor','u-chu','occurrence','r1','day',today+5,'item',(SELECT id FROM api.register_row WHERE book=k AND code='AI')),4);
  ASSERT run->>'created'='1', coalesce(run::text,'refused');
  -- Whoever does it early writes a day after the one it was due on.
  ASSERT api.register_checked(k,near,today+30,today+30,'u-ktt','{zz-ktt}')='early';
  -- Set back to seven days, the row told too early waits again.
  v := api.register_configure(k,'u-chu',v,config||'{"before":7}');
  ASSERT (SELECT array_agg(code) FROM api.register_notices('{zz-ktt}','u-ktt'))='{AI}';
  ASSERT api.register_checked(k,near,today+30,today+400,'u-ktt','{zz-ktt}')='gone';
  -- A group that is taken away loses the reminder at once, the other keeps it.
  ASSERT api.register_apply(k,4,'u-chu','share',nobody||'{"readers":["zz-mua"]}');
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{zz-ktt}','u-ktt'));
  ASSERT EXISTS(SELECT FROM api.register_notices('{zz-ktt,zz-mua}','u-ca-hai'));
END $$;
RESET ROLE;
DO $$ BEGIN
  DELETE FROM api.vai_tro WHERE ma='zz-la';
  BEGIN DELETE FROM api.vai_tro WHERE ma='zz-mua'; ASSERT false, 'a group that reads a register was deleted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  ASSERT NOT has_function_privilege('app_user','api.register_notices(text[],text,uuid,text)','EXECUTE') AND NOT has_function_privilege('app_user','api.register_apply(uuid,int,text,text,jsonb,text,text[])','EXECUTE');
END $$;
ROLLBACK;
