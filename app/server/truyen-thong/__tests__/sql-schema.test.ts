// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const sql = readFileSync(new URL('../../../sql/035_truyen_thong.sql', import.meta.url), 'utf8')

test('035_truyen_thong.sql declares all 4 tables, FKs, RLS and PostgREST schema reload', () => {
  for (const tbl of ['api.truyen_thong_cau_hinh', 'api.bai_truyen_thong', 'api.tuong_tac_fb', 'api.khach_tu_kenh']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${tbl.replace('.', '\\.')}`), `missing ${tbl}`)
  }
  assert.match(sql, /REFERENCES api\.requests \(process_instance_id\)/)
  assert.match(sql, /REFERENCES api\.hop_den \(seq\)/)
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/)
  assert.match(sql, /REVOKE ALL ON api\.%I FROM PUBLIC, anon, app_user/)
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON api\.%I TO app_service/)
  assert.match(sql, /NOTIFY pgrst,\s*'reload schema'/)
})
