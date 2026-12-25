// SPDX-License-Identifier: Apache-2.0
// The confirmation panel as its head sees it (server-rendered strings, never fake DOM nodes): a source's mapping with value
// shapes, a hand-typed vendor's candidates as choices, the values two departments disagree on; loading and errors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'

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
  members: [{ view: 'kt_doi_tuong', department: 'Phòng Kế toán', unit: 'ktoan', id: 'DT-004', value: '190355550040', master: false, label: 'Đối tượng', muc: 'tep', docLuc: '2026-11-03T02:00:00Z' },
    { view: 'mh_ncc', department: 'Phòng Mua hàng', unit: 'mh', id: 'NCC-04', value: '190355550004', master: true }] }
const render = (props: Record<string, unknown>) => renderSfc('features/ekg/LienThongPanel.vue', { error: '', loading: false, choice: '', ...props })

test('a source to confirm: its owner, each column with its meaning, the key and the value shape, and who proposed it', async () => {
  const html = await render({ proposal: NGUON })
  assert.match(html, /Dữ liệu mới chờ xác nhận/)
  assert.match(html, /Tài sản của Kho vận: mỗi dòng là một tài sản\./)
  assert.match(html, /Hết bảo hành/)
  assert.match(html, /Ngày hết hạn/)
  assert.match(html, />Để nhận ra từng dòng</)
  assert.match(html, /dạng ngày · 100% giá trị khác nhau/)
  assert.match(html, /AI đề xuất từ tên cột và dạng giá trị/)
})

test('a hand-typed vendor: each candidate is a choice with its reason and the records it merges; the chosen one is checked', async () => {
  const html = await render({ proposal: GOP, choice: 'Vendor:mst:9900100001' })
  assert.match(html, /Nhà cung cấp ghi tay này là ai\?/)
  assert.match(html, /Kho vận ghi nhà cung cấp là “Phan mem Van Khe” \(TS-003\)/)
  assert.match(html, /<input[^>]*type="radio"[^>]*value="Vendor:mst:9900100001"[^>]*checked/)
  assert.match(html, /Trùng 4\/4 từ sau khi bỏ dấu/)
  assert.match(html, /Phòng Kế toán · DT-001 · CTY PM VAN KHE/)
  assert.doesNotMatch(await render({ proposal: GOP }), /checked/)
})

test('values two departments disagree on: each record with its value, the master marked, the earlier report recalled', async () => {
  const html = await render({ proposal: LECH })
  assert.match(html, /Hai phòng ghi khác nhau/)
  assert.match(html, /Lần trước báo đã sửa nhưng dữ liệu vẫn lệch/)
  assert.match(html, /DT-004/)
  assert.match(html, /190355550040/)
  assert.match(html, />Lấy làm chuẩn</)
  assert.match(html, /Khác giá trị chuẩn/, 'not by colour alone')
})

test('a conflict with a master says what is fixed to what; without one, the values are choices for the chosen value', async () => {
  const html = await render({ proposal: LECH })
  assert.match(html, /Cần sửa: <span class="whitespace-nowrap">190355550040<\/span> <span class="whitespace-nowrap">→ 190355550004<\/span> \(Phòng Kế toán\)/)
  assert.match(html, /class="[^"]*whitespace-nowrap[^"]*">DT-004<\/td>/)
  assert.match(html, /class="[^"]*whitespace-nowrap[^"]*">190355550040<\/span>/)
  assert.doesNotMatch(html, /wrap-anywhere">19035555/)
  assert.match(html, /Chọn “Đồng ý, tôi sẽ sửa” để theo giá trị của Phòng Mua hàng, hoặc “Phòng tôi đúng” kèm lý do\./)
  assert.match(html, /PlacetFlow không tự sửa được/)
  assert.match(html, /Tệp “Đối tượng”, tải lên 03\/11\/2026/, 'where a value comes from and when it was read')
  assert.match(html, /không rõ đọc lúc nào/)
  assert.match(html, /gọi nhà cung cấp theo số điện thoại trên hợp đồng/)
  assert.doesNotMatch(html, /Sửa theo phòng gốc/)
  assert.doesNotMatch(html, /name="giaTriDung"/)
  const none = { ...LECH, master: null, deviating: null, members: LECH.members.map((m) => ({ ...m, master: false })) }
  const picked = await render({ proposal: none, pick: '190355550040' })
  assert.match(picked, /Chọn giá trị đúng bên dưới rồi “Sửa theo giá trị đúng”; phòng ban nào ghi khác sẽ nhận một yêu cầu và tự sửa trong dữ liệu của mình\./)
  assert.doesNotMatch(picked, /hoặc giá trị đã chọn/)
  assert.match(picked, /<input[^>]*type="radio"[^>]*name="giaTriDung"[^>]*value="190355550040"[^>]*checked/)
  assert.match(picked, /class="[^"]*whitespace-nowrap[^"]*">190355550040<\/span>/)
  assert.equal(picked.match(/name="giaTriDung"/g)!.length, 2)
})

const TICKET = { id: 42, loai: 'phieu', state: 'cho-xac-nhan', title: 'Xác nhận thay đổi dữ liệu', buoc: 'confirmTicket',
  phieu: { id: 42, ma: 'PT-000042', view: 'ngoai_nha_cung_cap', nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', thaoTac: 'sua',
    ['kh' + 'oa']: { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0312000999' },
    truong: [{ cot: 'stk', nhan: 'Số tài khoản', cu: '1903', moi: '1904', khaiNiem: 'Vendor.bankAccount' }],
    lyDo: { loai: 'ho-so', tieuDe: 'Đổi tài khoản An Phát', quyTrinh: 'doi-tai-khoan', nguoiGui: 'nv.mh', nguoiDuyet: 'tp.mh' }, hoSo: 'p1', trangThai: 'cho-xac-nhan', muc: 'ghi', quaHan: false } }

test('a data change ticket: the source, the row, each change and why; what the step asks', async () => {
  const html = await render({ proposal: TICKET })
  assert.match(html, /Yêu cầu sửa dữ liệu/)
  assert.match(html, /PT-000042 · Nhà cung cấp của Phòng Mua hàng: sửa dòng Mã số thuế = 0312000999/)
  assert.match(html, /Số tài khoản: 1903 → 1904/)
  assert.match(html, /Đổi tài khoản An Phát/)
  assert.match(html, /“Không đồng ý”/)
  const apply = await render({ proposal: { ...TICKET, buoc: 'applyOwn', state: 'dang-ap-dung' } })
  assert.match(apply, /Yêu cầu tự đóng khi thấy giá trị mới/)
  assert.match(html, /PlacetFlow gửi giá trị mới sang phần mềm của Phòng Mua hàng\. Việc này tự xong/)
  const own = await render({ proposal: { ...TICKET, phieu: { ...TICKET.phieu, muc: 'tu-doc' }, buoc: 'applyOwn' } })
  assert.match(own, /Bạn cần tự sửa ở “Nhà cung cấp” trong phần mềm của Phòng Mua hàng/)
})

test('loading and an error replace the content', async () => {
  assert.match(await render({ proposal: null, loading: true }), /Đang tải nội dung cần xác nhận…/)
  const failed = await render({ proposal: null, error: 'Không còn nội dung cần xác nhận cho việc này' })
  assert.match(failed, /Không còn nội dung cần xác nhận cho việc này/)
})

test('what still has to be chosen is said where it is chosen', async () => {
  assert.match(await render({ proposal: GOP, missing: 'Hãy chọn đúng nhà cung cấp trước.' }), /role="alert"[\s\S]*Hãy chọn đúng nhà cung cấp trước\.[\s\S]*type="radio"/)
})
