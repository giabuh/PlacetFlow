// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nguonCu } from '../nguon-cu.ts'

const TODAY = '2026-11-13'
const at = (d: string) => `${d}T03:00:00Z`
const row = (slug: string, doc_luc: string | null, loi: string | null = null, loi_luc: string | null = null) => ({ slug, ten: slug.toUpperCase(), phong_ban: 'QTVT', doc_luc, loi, loi_luc })

test('stale: 30 days or more, a failed read, never read; fresh and unregistered sources stay out', () => {
  const nguon = [row('moi', at('2026-10-15')), row('cu', at('2026-10-14')), row('loi', at('2026-11-12'), 'HTTP 500', '2026-11-11T02:00:00Z'),
    row('chua', at('2026-01-01')), row('chua_doc', null)]
  const dangKy = ['ngoai_moi', 'ngoai_cu', 'ngoai_loi', 'ngoai_chua_doc']
  assert.deepEqual(nguonCu({ nguon, dangKy, today: TODAY }), [
    { ten: 'CHUA_DOC', phongBan: 'QTVT', ngay: null, loiTu: null },
    { ten: 'CU', phongBan: 'QTVT', ngay: 30, loiTu: null },
    { ten: 'LOI', phongBan: 'QTVT', ngay: 1, loiTu: '2026-11-11' },
  ])
})

test('no registered source: nothing', () => {
  assert.deepEqual(nguonCu({ nguon: [row('cu', at('2026-01-01'))], dangKy: [], today: TODAY }), [])
})
