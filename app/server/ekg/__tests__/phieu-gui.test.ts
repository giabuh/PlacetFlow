// SPDX-License-Identifier: Apache-2.0
// Mức 3: a ticket the owner agreed to goes to its source's receive address, signed as the webhook signs; 2xx sends it and reads the
// source again, 409 is the department refusing it with its message, anything else is retried until MAX_ATTEMPTS, then gui-loi.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPhieuGui } from '../phieu-gui.ts'
import { signature } from '../../integrations/webhook.ts'
import { MAX_ATTEMPTS } from '../../integrations/chat-notify.ts'

import type { GwOptions } from '../../infra/platform.ts'

const BODY = '{"id":"PT-000003","event":"phieu.thay-doi"}'
function harness({ status = 200, text = '', gui_lan = 0, dich = { view: 'ngoai_nha_cung_cap', dia_chi: 'https://mh.example/nhan', khoa_bi_mat: 'khoa-bi-mat-16-ky-tu' }, env = {} }: {
  status?: number
  text?: string
  gui_lan?: number
  dich?: { view: string; dia_chi: string; khoa_bi_mat: string } | null
  env?: NodeJS.ProcessEnv
} = {}) {
  const s: { moves: unknown[]; patches: Array<Record<string, unknown>>; sent: Array<{ url: string; init?: RequestInit }>; reread: string[] } = { moves: [], patches: [], sent: [], reread: [] }
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    if (path.startsWith('/data/phieu_du_lieu?trang_thai=eq.dang-ap-dung&muc=eq.ghi')) return [{ id: 3, view: 'ngoai_nha_cung_cap', gui_lan, gui_than: BODY }]
    if (path.startsWith('/data/nguon_ghi?view=in.')) return dich ? [dich] : []
    if (path === '/data/rpc/phieu_chuyen') { s.moves.push((opts.body as { p: unknown }).p); return { id: 3 } }
    if (path === '/data/phieu_du_lieu?id=eq.3') { s.patches.push(opts.body as Record<string, unknown>); return null }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const fetcher = async (url: string, init?: RequestInit) => { s.sent.push({ url, init }); return { status, text: async () => text } }
  const gui = createPhieuGui({ gw, bffToken: async () => 'svc', fetcher, log: { warn() {} }, now: () => Date.parse('2026-11-10T03:00:00Z'),
    reread: (view) => { s.reread.push(view) }, env })
  return { s, gui }
}

test('a 2xx sends the ticket signed, marks it sent and reads its source again at once', async () => {
  const { s, gui } = harness()
  assert.equal(await gui.flush(), 1)
  const { url, init } = s.sent[0]
  assert.equal(url, 'https://mh.example/nhan')
  assert.equal(init!.body, BODY)
  assert.equal(init!.redirect, 'manual')
  assert.deepEqual([(init!.headers as Record<string, string>)['X-PlacetFlow-Event'], (init!.headers as Record<string, string>)['X-PlacetFlow-Delivery'], (init!.headers as Record<string, string>)['X-PlacetFlow-Signature']],
    ['phieu.thay-doi', 'PT-000003', signature('khoa-bi-mat-16-ky-tu', BODY)])
  assert.deepEqual(s.moves, [{ id: 3, den: 'da-gui', boi: 'he-thong' }])
  assert.deepEqual(s.reread, ['ngoai_nha_cung_cap'])
})

test('a 409 is the department refusing: the ticket is refused with its message', async () => {
  const { s, gui } = harness({ status: 409, text: 'Không thấy nhà cung cấp có ma_so_thue = 0310000003' })
  await gui.flush()
  assert.deepEqual(s.moves, [{ id: 3, den: 'tu-choi', boi: 'he-thong', loi_nhan: 'Không thấy nhà cung cấp có ma_so_thue = 0310000003', ghi_chu: 'Phần mềm của phòng trả 409' }])
})

test('any other answer is tried again later; the last try leaves the ticket as gui-loi; no address or plain HTTP counts as a failure', async () => {
  const late = harness({ status: 500 })
  await late.gui.flush()
  assert.deepEqual(late.s.patches, [{ gui_lan: 1, gui_loi: 'HTTP 500', gui_sau: '2026-11-10T03:00:10.000Z' }])
  assert.deepEqual(late.s.moves, [])
  const last = harness({ status: 503, gui_lan: MAX_ATTEMPTS - 1 })
  await last.gui.flush()
  assert.deepEqual(last.s.patches, [{ gui_lan: MAX_ATTEMPTS, gui_loi: 'HTTP 503' }])
  assert.deepEqual(last.s.moves, [{ id: 3, den: 'gui-loi', boi: 'he-thong', ghi_chu: 'HTTP 503' }])
  const none = harness({ dich: null })
  await none.gui.flush()
  assert.equal(none.s.sent.length, 0)
  assert.match(none.s.patches[0].gui_loi as string, /địa chỉ nhận/)
  const http = harness({ dich: { view: 'ngoai_nha_cung_cap', dia_chi: 'http://nodered:1880/mua-hang/thay-doi', khoa_bi_mat: 'khoa-bi-mat-16-ky-tu' } })
  await http.gui.flush()
  assert.equal(http.s.sent.length, 0)
  const demo = harness({ env: { WEBHOOK_ALLOW_HTTP: 'true' }, dich: { view: 'ngoai_nha_cung_cap', dia_chi: 'http://nodered:1880/mua-hang/thay-doi', khoa_bi_mat: 'khoa-bi-mat-16-ky-tu' } })
  await demo.gui.flush()
  assert.equal(demo.s.sent.length, 1)
})
