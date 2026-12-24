// SPDX-License-Identifier: Apache-2.0
// The simulation frame and its button, rendered to strings.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { RUN, RELOAD } from '../../../core/run.ts'

const INFO = { ref: 'Điều 4', nam: 2026, phienBan: 2, levers: ['nguong'], goiY: { cu: 50e6, moi: 30e6, tuPhienBan: 1 },
  donVi: [{ donVi: 'mkt', ten: 'Phòng Marketing', nguong: 50e6, hanMuc: 600e6, goiY: { nguong: 30e6 } }, { donVi: 'kd', ten: 'Phòng Kinh doanh', nguong: 20e6, hanMuc: 200e6, goiY: {} }] }
const RESULT = { ref: 'Điều 4', nam: 2026, soDeNghi: 38, doiCap: 2, len: 2, ve: 0, tien: 75e6, vuotDinhMuc: 0,
  theoThang: [{ thang: '2026-03', len: 1, ve: 0 }, { thang: '2026-05', len: 1, ve: 0 }],
  danhSach: [{ key: 'R1', ngay: '2026-03-02', donVi: 'Phòng Marketing', noiDung: 'Quảng cáo · 02/03/2026', soTien: 35e6, tu: 'truong-phong', den: 'ban-giam-doc', lyDo: 'Vượt ngưỡng Trưởng phòng được duyệt' }] }

test('the frame: the year, a row per unit in millions, the suggestion noted, the honest note, the run button', async () => {
  const html = await renderSfc('features/quy-che/MoPhong.vue', { ma: 'qc', dieuRef: 'Điều 4', start: INFO })
  assert.match(html, /Nếu áp dụng cho các đề nghị năm 2026/)
  assert.match(html, /Phòng Marketing<span[^>]*> · đã điền sẵn/)
  assert.match(html, /value="30"/)
  assert.match(html, /value="20"/)
  assert.match(html, /Điền từ Điều 4 bản 1: 50\.000\.000 đ thành 30\.000\.000 đ/)
  assert.match(html, /không đoán người đó có duyệt hay không/)
  assert.match(html, />\s*Chạy mô phỏng\s*</)
  assert.match(html, /aria-label="Ngưỡng trưởng phòng của Phòng Marketing \(triệu đồng\)"/)
  assert.doesNotMatch(html, /đổi người duyệt/, 'no result before a run')
})

test('the result: the headline, the months, each request old level to new with its reason', async () => {
  const html = await renderSfc('features/quy-che/MoPhong.vue', { ma: 'qc', dieuRef: 'Điều 4', start: INFO, result: RESULT })
  assert.match(html, /2 trong 38 đề nghị đổi người duyệt: Ban Giám đốc duyệt thêm 2/)
  assert.match(html, /Tháng 3\/2026: thêm 1/)
  assert.match(html, /02\/03\/2026/)
  assert.match(html, /Trưởng phòng → Ban Giám đốc/)
  assert.match(html, /Vượt ngưỡng Trưởng phòng được duyệt/)
})

test('the regulation page: the button only on a clause to simulate', async () => {
  const policy = { ma: 'qc', ten: 'Quy chế chi tiêu', phienBan: 2, phienBans: [1, 2], chuaThucThi: [],
    dieu: [{ ref: 'Điều 4', tieuDe: 'Thẩm quyền', noiDung: 'x', lienKet: [], moPhong: true }, { ref: 'Điều 9', tieuDe: 'Lưu trữ', noiDung: 'y', lienKet: [], moPhong: false }] }
  const html = await renderSfc('features/quy-che/QuyChe.vue', { userRoles: ['ban-giam-doc'], start: policy }, {}, { [RUN]: async (_l: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) })
  assert.equal(html.match(/>\s*Mô phỏng thay đổi\s*</g)?.length, 1)
  assert.match(html, /aria-label="Mô phỏng thay đổi Điều 4"/)
})
