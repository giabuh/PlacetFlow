// SPDX-License-Identifier: Apache-2.0
// The page before its first answer (server-rendered strings, never fake DOM nodes: onMounted does not run), and the dev
// mock answers the page reads, through the pure helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import * as F from '../../../../dev/fixtures.js'
import { RUN } from '../../../core/run.js'
import { summary } from '../vang-mat.js'

test('the page: both panels, a persistent live region, one primary button, the day field limited to 1-30', async () => {
  const html = await renderSfc('features/vang-mat/VangMat.vue', { busy: '' }, {}, { [RUN]: () => {} })
  assert.match(html, />Người then chốt</)
  assert.match(html, />Thử vắng mặt</)
  assert.match(html, /<div[^>]*aria-live="polite"/)
  assert.match(html, /<input[^>]*type="number"[^>]*min="1"[^>]*max="30"/)
  assert.equal([...html.matchAll(/<button/g)].length, 1)
  assert.match(html, /<button[^>]*type="submit"[^>]*>(<span[^>]*>)?Thử</)
  assert.match(html, /Đang tải…/)
})

test('mock: the overview has the demo roles by level and every holder in the picker', () => {
  const o = F.vangMat()
  const muc = Object.fromEntries(o.vaiTro.map((r) => [r.ma, r.muc]))
  assert.deepEqual([muc['tp-kd'], muc['tp-ns'], muc['tp-mh'], muc['ban-giam-doc'], muc['tp-mkt']], ['khong-ai', 'khong-ai', 'khong-ai', 'mot-nguoi', 'mot-nguoi'])
  assert.ok(['giamdoc', 'tp.mkt', 'tp.kho', 'ketoan'].every((u) => o.nguoi.some((p) => p.username === u)))
  assert.deepEqual(Object.keys(o.vaiTro[0]).sort(), ['buoc', 'dangCho', 'ma', 'muc', 'nguoi', 'quyetDinh90', 'ten'])
})

test('mock: the demo moment, tp.mkt stalls the Marketing request and giamdoc waits about 6 decisions', () => {
  const mkt = F.vangMatThu('tp.mkt', '5')
  assert.equal(mkt.tac.length, 1)
  assert.match(mkt.tac[0].lyDo, /^Chỉ Hoàng Thu Hà giữ vai trò Trưởng phòng Marketing$/)
  assert.match(summary(mkt), /^Nếu Hoàng Thu Hà vắng 5 ngày: 1 hồ sơ đang chờ sẽ tắc, khoảng 1 hồ sơ/)
  const gd = F.vangMatThu('giamdoc', '5')
  assert.deepEqual(gd.tong, { tac: 0, duKien: 6 })
  const kt = F.vangMatThu('ketoan', '5')
  assert.deepEqual(kt.tong, { tac: 0, duKien: 0 })
  assert.deepEqual(kt.coNguoiThay, [{ ma: 'ke-toan', ten: 'Kế toán', count: 2, thay: ['Phạm Thị Lan'] }])
  assert.deepEqual(Object.keys(gd).sort(), ['chuaRo', 'coNguoiThay', 'duBao', 'limited', 'nguoi', 'soNgay', 'tac', 'tacSan', 'tong'])
})

test('mock: bad input is null, only the leader roles read', () => {
  for (const [n, d] of [['', '5'], ['nobody', '5'], ['giamdoc', '0'], ['giamdoc', '31'], ['giamdoc', '2.5'], ['giamdoc,giamdoc', '5'], ['a,b,c,d,e,f'.replace(/\w/g, 'giamdoc'), '5']]) assert.equal(F.vangMatThu(n, d), null, `${n} ${d}`)
  assert.deepEqual(['lead', 'admin', 'qtdt', 'tp', 'sv', 'ht'].map(F.vangMatReads), [true, true, true, false, false, false])
})
