// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LOAI_THU_HOI } from '../routes.ts'
import { LOAI_THU_HOI as WEB } from '../../../web/src/features/documents/thu-hoi.ts'

test('the kinds of a revocation are the same words in the server, the web and api.revoke_kind', () => {
  assert.deepEqual(WEB, LOAI_THU_HOI)
  const sql = readFileSync(new URL('../../../sql/003_ledger.sql', import.meta.url), 'utf8')
  const listed = sql.match(/FUNCTION api\.revoke_kind[\s\S]*?ARRAY\[([^\]]*)\]/)[1].match(/'([^']*)'/g).map((s) => s.slice(1, -1))
  assert.deepEqual(listed, LOAI_THU_HOI)
})
