// SPDX-License-Identifier: Apache-2.0
// The page before its first answer (server-rendered strings, never fake DOM nodes: onMounted does not run), and the dev
// mock answers the page reads, through the pure helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('mock: the overview is the enterprise demo, sorted as the BFF sorts', () => {
  const o = F.vangMat('lead')
  assert.deepEqual(o.vaiTro.map((r) => [r.ma, r.muc]), [
    ['tp-kd', 'khong-ai'], ['tp-mh', 'khong-ai'], ['tp-ns', 'khong-ai'],
    ['ban-giam-doc', 'mot-nguoi'], ['tp-ktoan', 'mot-nguoi'], ['tp-mkt', 'mot-nguoi'], ['tp-kho', 'du']])
  assert.equal(o.vaiTro.find((r) => r.ma === 'tp-ktoan').ten, 'Kế toán trưởng')
  assert.ok(!o.vaiTro.some((r) => r.ma === 'ke-toan') && !o.nguoi.some((p) => p.username === 'ketoan2'))
  assert.deepEqual(o.processes.map((p) => p.key), ['mua-sam', 'tam-ung', 'thanh-toan'])
  assert.deepEqual(['giamdoc', 'tp.mkt', 'tp.kho', 'ketoan'].map((u) => o.nguoi.find((p) => p.username === u)?.name), ['Đỗ Minh Quân', 'Hoàng Thu Hà', 'Ngô Thị Lan', 'Đặng Thị Mai'])
  assert.deepEqual(Object.keys(o.vaiTro[0]).sort(), ['buoc', 'dangCho', 'ma', 'muc', 'nguoi', 'quyetDinh90', 'ten'])
})

test('mock: ?empty and ?limited, and a process admin sees only their process', () => {
  assert.deepEqual(F.vangMat('lead', { empty: true }), { processes: [], nguoi: [], vaiTro: [], limited: false })
  assert.equal(F.vangMat('lead', { limited: true }).limited, true)
  assert.equal(F.vangMatThu('giamdoc', '5', 'lead', { limited: true }).limited, true)
  assert.deepEqual(F.vangMat('qtdt').processes.map((p) => p.key), ['tam-ung'])
  assert.equal(F.vangMatThu('tp.mkt', '5', 'qtdt').tac.length, 0)
})

test('mock: the demo moment, tp.mkt stalls the Marketing request with the role label, giamdoc waits about 6 decisions', () => {
  const mkt = F.vangMatThu('tp.mkt', '5')
  assert.deepEqual(mkt.tac.map((t) => [t.title, t.lyDo]), [['Chạy quảng cáo quý IV', 'Chỉ Hoàng Thu Hà giữ vai trò Trưởng phòng Marketing']])
  assert.match(summary(mkt), /^Nếu Hoàng Thu Hà vắng 5 ngày: 1 hồ sơ đang chờ sẽ tắc, khoảng 1 hồ sơ/)
  const gd = F.vangMatThu('giamdoc', '5')
  assert.equal(gd.tong.duKien, 6)
  assert.deepEqual(gd.tac.map((t) => t.lyDo), ['Đã giao cho Đỗ Minh Quân', 'Chỉ Đỗ Minh Quân giữ vai trò Ban Giám đốc'])
  assert.equal(mkt.tac[0].buoc, 'Trưởng phòng duyệt')
  assert.deepEqual(Object.keys(gd).sort(), ['chuaRo', 'coNguoiThay', 'duBao', 'limited', 'nguoi', 'soNgay', 'tac', 'tacSan', 'tong'])
})

test('mock: a shared role moves work to the other holder, and stalls when both are away', () => {
  const one = F.vangMatThu('tp.kho', '5')
  assert.equal(one.tac.length, 0)
  assert.deepEqual(one.coNguoiThay, [{ ma: 'tp-kho', ten: 'Trưởng Kho vận', count: 1, thay: ['Bùi Văn Tài'] }])
  assert.deepEqual(one.duBao[0].thay, ['Bùi Văn Tài'])
  const both = F.vangMatThu('tp.kho,nv.kho', '5')
  assert.deepEqual(both.tac.map((t) => t.title), ['Tạm ứng mua vật tư kho'])
  assert.equal(both.coNguoiThay.length, 0)
})

test('mock: bad input is null, only the leader roles read', () => {
  for (const [n, d] of [['', '5'], ['nobody', '5'], ['giamdoc', '0'], ['giamdoc', '31'], ['giamdoc', '2.5'], ['giamdoc,giamdoc', '5'], ['giamdoc,tp.mkt,tp.kho,ketoan,nv.kho,x', '5']]) assert.equal(F.vangMatThu(n, d), null, `${n} ${d}`)
  assert.deepEqual(['lead', 'admin', 'qtdt', 'tp', 'sv', 'ht'].map(F.vangMatReads), [true, true, true, false, false, false])
})

// onMounted/submit cannot run in a string render, so the error paragraph (shown only after a bad submit) is checked in the source:
// it is announced (role=alert), both controls point at it, and a bad submit moves focus to the first invalid control.
test('page: the submit error is a role=alert paragraph the invalid control points at, and focus moves to it', async () => {
  const src = readFileSync(new URL('../VangMat.vue', import.meta.url), 'utf8')
  assert.equal([...src.matchAll(/<p v-if="formError && !?peopleBad" id="vm-form-error" role="alert"/g)].length, 2)
  assert.ok(src.indexOf('<p v-if="formError && peopleBad"') < src.indexOf('</fieldset>'), 'the people error sits under the people fieldset')
  assert.equal([...src.matchAll(/aria-describedby="[^"]*'vm-form-error'/g)].length, 2)
  assert.match(src, /fieldsetEl\.value : daysEl\.value\)\?\.focus\(\)/)
  const html = await renderSfc('features/vang-mat/VangMat.vue', { busy: '' }, {}, { [RUN]: () => {} })
  assert.doesNotMatch(html, /vm-form-error|aria-invalid/)
  assert.match(html, /<fieldset[^>]*tabindex="-1"/)
})
