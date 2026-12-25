-- SPDX-License-Identifier: Apache-2.0
-- A register for everybody in a unit (054_register_unit.sql): who may share it, change it and is reminded, and that leaving the unit ends it.
BEGIN;
INSERT INTO api.vai_tro(ma,ten) VALUES ('zz-tp-kho','Trưởng Kho'),('zz-tp-mua','Trưởng Mua hàng') ON CONFLICT DO NOTHING;
INSERT INTO api.ns_don_vi(ma_dv,ten,nhom_truong) VALUES ('zz-kho','Phòng Kho','zz-tp-kho'),('zz-mua','Phòng Mua hàng','zz-tp-mua');
INSERT INTO api.ns_can_bo(ma_cb,ho_ten,don_vi,chuc_vu) VALUES ('zz.an','An','zz-kho','Thủ kho'),('zz.mai','Mai','zz-mua','Nhân viên');
SET LOCAL ROLE app_service;
DO $$
DECLARE
  k uuid := '00000000-0000-4000-8000-000000000541'; a uuid; rev int; run jsonb;
  yesterday date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1;
  head text[] := '{nhan-vien,zz-tp-kho}'; staff text[] := '{nhan-vien}';
  share jsonb := '{"readers":[],"editor":null,"unit":"zz-kho","unit_edit":false}';
BEGIN
  INSERT INTO api.register_book(id,owner,name,fields) VALUES
    (k,'u-chu','Tồn kho','[{"name":"Số lượng","type":"number","required":false},{"name":"Đội","type":"team","required":false},{"name":"Hạn","type":"date","required":false}]');
  ASSERT api.register_apply(k,1,'u-chu','insert',jsonb_build_array(jsonb_build_object('code','K1','fields',jsonb_build_array(12,'don-vi:zz-kho',yesterday::text))),'zz.chu',head);
  SELECT id INTO a FROM api.register_row WHERE book=k;

  -- Sharing: only the owner, only a unit they head, and no editing outside it.
  ASSERT NOT api.register_apply(k,2,'u-an','share',share,'zz.an',head), 'not the owner';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',share,'zz.chu',staff), 'no longer the head';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',share,'zz.chu',NULL), 'groups unknown';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',share||'{"unit":"zz-mua"}','zz.chu',head), 'another unit';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',share||'{"editor":"zz-tp-mua"}','zz.chu',head), 'editing leaves the unit';
  ASSERT NOT api.register_apply(k,2,'u-chu','share',share||'{"editor":"zz-tp-mua"}','zz.chu',NULL), 'nor when the groups are unknown';

  -- A reminder names the unit only while the register is open to it.
  ASSERT api.register_configure(k,'u-chu',0,'{"due":2,"team":1,"api":null,"webhook":null,"plugin":null,"data":false,"workflow":false,"schedule":null}')=1;
  run := api.register_execute(jsonb_build_object('book',k,'version',1,'origin','manual','actor','u-chu','occurrence','1','day',yesterday),2);
  ASSERT run->>'unmatched'='1' AND run->>'created'='0', run::text;
  ASSERT api.register_apply(k,2,'u-chu','share',share||'{"readers":["zz-tp-mua"]}','zz.chu',head), 'to read: the unit and any other group';
  run := api.register_execute(jsonb_build_object('book',k,'version',1,'origin','manual','actor','u-chu','occurrence','2','day',yesterday),3);
  ASSERT run->>'unmatched'='0' AND run->>'created'='1', run::text;
  ASSERT (SELECT recipient FROM api.register_notices(staff,'u-an',NULL,'zz.an'))='don-vi:zz-kho';
  ASSERT (SELECT count(*) FROM api.register_notices(head,'u-chu',NULL,'zz.chu'))=1, 'its head too';
  ASSERT NOT EXISTS(SELECT FROM api.register_notices(staff,'u-chu',NULL,'zz.chu')), 'not once they head it no more';
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{nhan-vien,zz-tp-mua}','u-mai',NULL,'zz.mai')), 'a reader of another unit is not reminded';
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{don-vi:zz-kho}','u-x')), 'without a login nobody is in a unit';

  -- Editing: nobody who only reads; the unit once it may edit. The history keeps both values.
  ASSERT NOT api.register_apply(k,3,'u-an','edit',jsonb_build_object('id',a,'column',0,'fields',jsonb_build_array(10,'don-vi:zz-kho',yesterday::text)),'zz.an',staff), 'reading is not editing';
  ASSERT NOT api.register_apply(k,3,'u-mai','edit',jsonb_build_object('id',a,'column',0,'fields',jsonb_build_array(10,'don-vi:zz-kho',yesterday::text)),'zz.mai','{zz-tp-mua}');
  ASSERT api.register_apply(k,3,'u-chu','share',share||'{"readers":["zz-tp-mua"],"unit_edit":true}','zz.chu',head);
  ASSERT api.register_apply(k,4,'u-an','edit',jsonb_build_object('id',a,'column',0,'fields',jsonb_build_array(10,'don-vi:zz-kho',yesterday::text)),'zz.an',staff);
  ASSERT NOT api.register_apply(k,5,'u-mai','edit',jsonb_build_object('id',a,'column',0,'fields',jsonb_build_array(9,'don-vi:zz-kho',yesterday::text)),'zz.mai','{zz-tp-mua}'), 'the reading group still only reads';
  ASSERT (SELECT details->'before'='12' AND details->'after'='10' FROM api.register_changes(k,'u-chu',a) WHERE action='edit');
  ASSERT api.register_checked(k,a,yesterday,yesterday+400,'u-mai','{zz-tp-mua}','zz.mai')='gone';
END $$;
RESET ROLE;
-- An moves to another unit.
UPDATE api.ns_can_bo SET don_vi='zz-mua' WHERE ma_cb='zz.an';
SET LOCAL ROLE app_service;
DO $$
DECLARE k uuid := '00000000-0000-4000-8000-000000000541'; r api.register_row; yesterday date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1;
BEGIN
  SELECT * INTO r FROM api.register_row WHERE book=k;
  ASSERT NOT EXISTS(SELECT FROM api.register_notices('{nhan-vien}','u-an',NULL,'zz.an')), 'whoever left is not reminded';
  ASSERT api.register_checked(k,r.id,yesterday,yesterday+400,'u-an','{nhan-vien}','zz.an')='gone';
  ASSERT NOT api.register_apply(k,5,'u-an','edit',jsonb_build_object('id',r.id,'column',0,'fields',jsonb_set(r.fields,'{0}','8')),'zz.an','{nhan-vien}'), 'and changes nothing';
END $$;
RESET ROLE;
UPDATE api.ns_can_bo SET don_vi='zz-kho' WHERE ma_cb='zz.an';
SET LOCAL ROLE app_service;
DO $$
DECLARE k uuid := '00000000-0000-4000-8000-000000000541'; yesterday date := (now() at time zone 'Asia/Ho_Chi_Minh')::date - 1;
BEGIN
  ASSERT api.register_checked(k,(SELECT id FROM api.register_row WHERE book=k),yesterday,yesterday+400,'u-an','{nhan-vien}','zz.an')='ok', 'a member writes the next day';
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT NOT has_function_privilege('app_user','api.register_apply(uuid,int,text,text,jsonb,text,text[])','EXECUTE') AND NOT has_function_privilege('app_user','api.register_member(text,text)','EXECUTE')
    AND NOT has_function_privilege('app_service','api.register_member(text,text)','EXECUTE');
  ASSERT (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace AND n.nspname='api' WHERE proname IN ('register_apply','register_notices','register_checked'))=3, 'no short form is left that asks for less';
END $$;
ROLLBACK;
