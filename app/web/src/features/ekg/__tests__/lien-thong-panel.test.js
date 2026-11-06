// SPDX-License-Identifier: Apache-2.0
// The confirmation panel as its head sees it (server-rendered strings, never fake DOM nodes): a source's mapping with value
// shapes, a hand-typed vendor's candidates as choices, the values two departments disagree on; loading and errors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'

const NGUON = { id: 3, loai: 'nguon', state: 'mo', title: 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)', view: 'kho_tai_san', nhan: 'Tài sản',
  phong_ban: 'Kho vận', unitName: 'Kho vận', thuc_the: 'Asset', kindLabel: 'Tài sản', khoa: 'ma_ts', goc: [], nguon: 'ai', ly_do: 'Theo tên cột', by: 'qt.hethong',
  mapping: [
    { column: 'ma_ts', label: 'Mã tài sản', kieu: 'text', concept: null, conceptLabel: null, key: true, master: false,
      shape: { empty: 0, digits: null, email: false, date: false, accents: false, distinct: 1 } },
    { column: 'het_bao_hanh', label: 'Hết bảo hành', kieu: 'text', concept: 'Asset.expiresAt', conceptLabel: 'Ngày hết hạn', key: false, master: false,
      shape: { empty: 0, digits: null, email: false, date: true, accents: false, distinct: 1 } },
  ] }
const GOP = { id: 7, loai: 'gop', state: 'mo', title: 'Xác nhận nhà cung cấp: “Phan mem Van Khe” (Kho vận)',
  subject: { key: 'Record:kho_tai_san:TS-003', view: 'kho_tai_san', id: 'TS-003', kind: 'Asset', name: 'Phan mem Van Khe', department: 'Kho vận', unit: 'kho' },
  candidates: [{ key: 'Vendor:mst:9900100001', label: 'Công ty TNHH Phần mềm Vân Khê (mẫu)', shared: 4, words: 4, share: 1,
    reason: 'Trùng 4/4 từ sau khi bỏ dấu và các từ chỉ loại hình doanh nghiệp',
    members: [{ department: 'Phòng Mua hàng', view: 'mh_ncc', id: 'NCC-01', name: 'Công ty TNHH Phần mềm Vân Khê (mẫu)' },
      { department: 'Phòng Kế toán', view: 'kt_doi_tuong', id: 'DT-001', name: 'CTY PM VAN KHE' }] }] }
const LECH = { id: 9, loai: 'xung-dot', state: 'mo', title: 'Dữ liệu lệch: Số tài khoản của Quảng cáo Ánh Dương (mẫu)',
  entity: 'Vendor:mst:9900100004', entityLabel: 'Quảng cáo Ánh Dương (mẫu)', concept: 'bankAccount', conceptLabel: 'Số tài khoản',
  values: ['190355550004', '190355550040'], master: { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh' },
  deviating: { view: 'kt_doi_tuong', department: 'Phòng Kế toán', unit: 'ktoan' }, lanTruoc: 'Lần trước báo đã sửa nhưng dữ liệu vẫn lệch',
  members: [{ view: 'kt_doi_tuong', department: 'Phòng Kế toán', unit: 'ktoan', id: 'DT-004', value: '190355550040', master: false },
    { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh', id: 'NCC-04', value: '190355550004', master: true }] }
const render = (props) => renderSfc('features/ekg/LienThongPanel.vue', { error: '', loading: false, choice: '', ...props })

test('a source to confirm: its owner, each column with its meaning, the key and the value shape, and who proposed it', async () => {
  const html = await render({ proposal: NGUON })
  assert.match(html, /Nguồn cần xác nhận/)
  assert.match(html, /Tài sản \(kho_tai_san\) của Kho vận/)
  assert.match(html, /Hết bảo hành/)
  assert.match(html, /Ngày hết hạn/)
  assert.match(html, />Khóa</)
  assert.match(html, /dạng ngày · 100% giá trị khác nhau/)
  assert.match(html, /AI đề xuất từ tên cột và dạng giá trị/)
})

test('a hand-typed vendor: each candidate is a choice with its reason and the records it merges; the chosen one is checked', async () => {
  const html = await render({ proposal: GOP, choice: 'Vendor:mst:9900100001' })
  assert.match(html, /Nhà cung cấp có thể là/)
  assert.match(html, /Kho vận ghi nhà cung cấp là “Phan mem Van Khe” \(TS-003\)/)
  assert.match(html, /<input[^>]*type="radio"[^>]*value="Vendor:mst:9900100001"[^>]*checked/)
  assert.match(html, /Trùng 4\/4 từ sau khi bỏ dấu/)
  assert.match(html, /Phòng Kế toán · DT-001 · CTY PM VAN KHE/)
  assert.doesNotMatch(await render({ proposal: GOP }), /checked/)
})

test('values two departments disagree on: each record with its value, the master marked, the earlier report recalled', async () => {
  const html = await render({ proposal: LECH })
  assert.match(html, /Dữ liệu lệch giữa các bên/)
  assert.match(html, /Lần trước báo đã sửa nhưng dữ liệu vẫn lệch/)
  assert.match(html, /DT-004/)
  assert.match(html, /190355550040/)
  assert.match(html, />Gốc</)
  assert.match(html, /Lệch so với gốc/, 'not by colour alone')
})

test('loading and an error replace the content', async () => {
  assert.match(await render({ proposal: null, loading: true }), /Đang tải nội dung cần xác nhận…/)
  const failed = await render({ proposal: null, error: 'Không còn nội dung cần xác nhận cho việc này' })
  assert.match(failed, /Không còn nội dung cần xác nhận cho việc này/)
})
