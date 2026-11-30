// SPDX-License-Identifier: Apache-2.0
// The confirmation panel as its head sees it (server-rendered strings, never fake DOM nodes): a source's mapping with value
// shapes, a hand-typed vendor's candidates as choices, the values two departments disagree on; loading and errors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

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
const render = (props: Record<string, unknown>) => renderSfc('features/ekg/LienThongPanel.vue', { error: '', loading: false, choice: '', ...props })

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

test('a conflict with a master says what is fixed to what; without one, the values are choices for the chosen value', async () => {
  const html = await render({ proposal: LECH })
  assert.match(html, /Sẽ sửa: <span class="whitespace-nowrap">190355550040<\/span> <span class="whitespace-nowrap">→ 190355550004<\/span> \(Phòng Kế toán\)/)
  assert.match(html, /class="[^"]*whitespace-nowrap[^"]*">DT-004<\/td>/)
  assert.match(html, /class="[^"]*whitespace-nowrap[^"]*">190355550040<\/span>/)
  assert.doesNotMatch(html, /wrap-anywhere">19035555/)
  assert.match(html, /Chọn “Sửa theo giá trị đúng” để sửa thành giá trị của phòng gốc \(Phòng Mua hàng\), hoặc “Phòng tôi đúng” kèm lý do\./)
  assert.doesNotMatch(html, /Sửa theo phòng gốc/)
  assert.doesNotMatch(html, /name="giaTriDung"/)
  const none = { ...LECH, master: null, deviating: null, members: LECH.members.map((m) => ({ ...m, master: false })) }
  const picked = await render({ proposal: none, pick: '190355550040' })
  assert.match(picked, /Chọn giá trị đúng bên dưới rồi “Sửa theo giá trị đúng”; mỗi bản ghi khác giá trị đó thành một phiếu cho phòng ban chủ nguồn xác nhận\./)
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
  assert.match(html, /Phiếu thay đổi dữ liệu/)
  assert.match(html, /PT-000042 · Nhà cung cấp của Phòng Mua hàng: sửa dòng Mã số thuế = 0312000999/)
  assert.match(html, /Số tài khoản: 1903 → 1904/)
  assert.match(html, /Đổi tài khoản An Phát/)
  assert.match(html, /“Không đồng ý”/)
  const apply = await render({ proposal: { ...TICKET, buoc: 'applyOwn', state: 'dang-ap-dung' } })
  assert.match(apply, /Phiếu tự đóng khi lần đọc sau thấy giá trị mới/)
})

test('loading and an error replace the content', async () => {
  assert.match(await render({ proposal: null, loading: true }), /Đang tải nội dung cần xác nhận…/)
  const failed = await render({ proposal: null, error: 'Không còn nội dung cần xác nhận cho việc này' })
  assert.match(failed, /Không còn nội dung cần xác nhận cho việc này/)
})

test('the owner head confirming a request ticket can switch on "áp ngay" right in the panel', async () => {
  const ownerOff = { ...TICKET, laChu: true, apNgay: false }
  assert.doesNotMatch(await render({ proposal: { ...ownerOff, apNgay: true } }), /Áp ngay cho nguồn này/)
  assert.doesNotMatch(await render({ proposal: { ...ownerOff, laChu: false } }), /Áp ngay cho nguồn này/)
  assert.doesNotMatch(await render({ proposal: { ...ownerOff, buoc: 'applyOwn' } }), /Áp ngay cho nguồn này/)
  const conflictTicket = { ...ownerOff, phieu: { ...TICKET.phieu, lyDo: { loai: 'xung-dot', tieuDe: 'Dữ liệu lệch' } } }
  assert.doesNotMatch(await render({ proposal: conflictTicket }), /Áp ngay cho nguồn này/)

  const calls: Array<{ path: string; method?: string; body?: unknown }> = []
  let fail = true
  const callApi = async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    calls.push({ path, method: opts.method, body: opts.body })
    if (fail) throw new Error('Chưa lưu được công tắc')
    return { view: 'ngoai_nha_cung_cap', apNgay: true }
  }
  const page = await mountSfc('features/ekg/LienThongPanel.vue', { proposal: ownerOff, error: '', loading: false, callApi })
  assert.match(page.text, /Lần sau phiếu từ hồ sơ đã duyệt của nguồn này không cần hỏi lại\?/)
  await page.press('Áp ngay cho nguồn này')
  assert.deepEqual(calls, [{ path: '/lien-thong/nguon/ngoai_nha_cung_cap/ap-ngay', method: 'PUT', body: { apNgay: true } }])
  assert.match(page.text, /Chưa lưu được công tắc/)
  fail = false
  await page.press('Áp ngay cho nguồn này')
  assert.match(page.text, /Đã bật áp ngay\. Tắt lại ở trang Liên thông\./)
  assert.doesNotMatch(page.text, /Áp ngay cho nguồn này/)
  assert.ok(page.find((p) => p.href === '#/lien-thong?phieu=42'))
})
