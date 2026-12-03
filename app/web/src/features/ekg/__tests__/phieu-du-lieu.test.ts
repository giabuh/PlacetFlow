// SPDX-License-Identifier: Apache-2.0
// "Phiếu thay đổi dữ liệu" on Liên thông: each source the viewer answers for with its level and tickets; the owner's head
// switches "áp ngay"; the system administrator sets the receive address and a secret that is never shown back; ?phieu= opens one.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { ROUTE } from '../../../core/run.ts'

const at = '2026-11-03T02:00:00.000Z'
const ticket = (o?: Record<string, unknown>) => ({ id: 7, ma: 'PT-000007', view: 'ngoai_nha_cung_cap', nguon: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', thaoTac: 'them',
  ['kh' + 'oa']: { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0312000999' }, truong: [{ cot: 'ten', nhan: 'Tên nhà cung cấp', cu: null, moi: 'An Phát', khaiNiem: null }],
  lyDo: { loai: 'ho-so', tieuDe: 'Đăng ký An Phát', quyTrinh: 'dang-ky-nha-cung-cap', nguoiGui: 'nv.mh', nguoiDuyet: 'tp.mh' }, hoSo: 'p1',
  trangThai: 'da-gui', muc: 'ghi', taoLuc: at, doiLuc: at, khopLuc: null, khopBan: null, loiNhan: null, guiLoi: null, quaHan: false,
  nhatKy: [{ trangThai: 'cho-xac-nhan', boi: 'he-thong', luc: at, ghiChu: null }, { trangThai: 'dang-ap-dung', boi: 'tp.mh', luc: at, ghiChu: null },
    { trangThai: 'da-gui', boi: 'he-thong', luc: at, ghiChu: null }], ...o })
const NGUON = [
  { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp', phongBan: 'Phòng Mua hàng', donVi: 'mh', muc: 'ghi', apNgay: false, coDiaChi: true, laChu: true, phieu: [ticket()] },
  { view: 'ngoai_qua', nhan: 'Quà tặng', phongBan: 'Phòng Marketing', donVi: 'mkt', muc: 'tep', apNgay: false, coDiaChi: false, laChu: false,
    phieu: [ticket({ id: 9, ma: 'PT-000009', view: 'ngoai_qua', thaoTac: 'sua', trangThai: 'cho-xac-nhan', quaHan: true, hoSo: null,
      ['kh' + 'oa']: { cot: 'ma_dt', giaTri: 'DT-004' },
      truong: [{ cot: 'stk', nhan: 'Số tài khoản', cu: '1903', moi: '1904', khaiNiem: 'Vendor.bankAccount' }],
      lyDo: { loai: 'xung-dot', tieuDe: 'Dữ liệu lệch: Số tài khoản', deXuat: 4, goc: { donVi: 'mh', phongBan: 'Phòng Mua hàng' } } })] },
]
function server() {
  const calls: Array<{ path: string; method: string; body: unknown }> = []
  const callApi = async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    if (path === '/lien-thong/phieu') return { nguon: structuredClone(NGUON) }
    if (path.endsWith('/ap-ngay')) return { view: 'ngoai_nha_cung_cap', apNgay: opts.body!.apNgay }
    if (path.endsWith('/dich')) return { view: 'ngoai_nha_cung_cap', coDiaChi: !!opts.body!.diaChi }
    throw new Error(`unexpected ${path}`)
  }
  return { calls, callApi }
}
const mount = (props: Record<string, unknown>, provide: Record<PropertyKey, unknown> = {}) => mountSfc('features/ekg/PhieuDuLieu.vue', { busy: '', quanTri: false, ...props, provide })

test('each source with its level and tickets: code, row, state in words, a late one as late', async () => {
  const { callApi } = server()
  const loaded: unknown[][] = []
  const page = await mount({ callApi, onLoaded: (n: unknown[]) => loaded.push(n) })
  assert.equal(loaded[0].length, 2)
  assert.match(page.text, /Phiếu thay đổi dữ liệu/)
  assert.match(page.text, /Mức 3 · Tự đọc và ghi/)
  assert.match(page.text, /Mức 1 · Tải tệp/)
  assert.match(page.text, /PT-000007/)
  assert.match(page.text, /Thêm dòng Mã số thuế = 0312000999/)
  assert.match(page.text, /Sửa dòng ma_dt = DT-004/)
  assert.match(page.text, /Đã gửi/)
  assert.match(page.text, /Quá hạn/)
  assert.equal(page.el('phieu-chi-tiet-7'), null, 'details open on demand')
  await page.click('phieu-mo-9')
  assert.ok(page.el('phieu-chi-tiet-9'))
  assert.match(page.text, /Số tài khoản: 1903 → 1904/)
  assert.match(page.text, /Dữ liệu lệch: Số tài khoản · phòng gốc Phòng Mua hàng/)
})

test('?phieu= opens that ticket with its history', async () => {
  const { callApi } = server()
  const page = await mount({ callApi }, { [ROUTE]: ref({ name: 'lienThong', params: {}, query: { phieu: '7' } }) })
  assert.ok(page.el('phieu-chi-tiet-7'))
  assert.equal(page.focused, 'phieu-7', 'the page lands on it')
  assert.match(page.text, /Tên nhà cung cấp: An Phát/)
  assert.match(page.text, /Đăng ký An Phát/)
  assert.match(page.text, /Chờ xác nhận · Hệ thống/)
  assert.match(page.text, /Đang áp dụng · tp\.mh/)
  assert.doesNotMatch(page.text, /he-thong/)

  const matchedLink = await mount({ callApi: async () => ({ nguon: [{ ...NGUON[0], phieu: [ticket({ trangThai: 'da-khop', khopLuc: at, khopBan: 'đọc lúc 03/11/2026 09:00' })] }] }) },
    { [ROUTE]: ref({ name: 'lienThong', params: {}, query: { phieu: '7' } }) })
  assert.match(matchedLink.text, /Đã thấy trong dữ liệu của Phòng Mua hàng \(đọc lúc 03\/11\/2026 09:00\)/)
  assert.doesNotMatch(matchedLink.text, /\(đọc lúc [^)]+\) lúc /)

  const matchedFile = await mount({ callApi: async () => ({ nguon: [{ ...NGUON[0], phieu: [ticket({ trangThai: 'da-khop', khopLuc: at, khopBan: 'bản 3' })] }] }) },
    { [ROUTE]: ref({ name: 'lienThong', params: {}, query: { phieu: '7' } }) })
  assert.match(matchedFile.text, /Đã thấy trong dữ liệu của Phòng Mua hàng \(bản 3\) lúc /)
})

test('only the owner head has the "áp ngay" switch, and it sends one PUT', async () => {
  const { calls, callApi } = server()
  const page = await mount({ callApi })
  assert.ok(page.el('ap-ngay-ngoai_nha_cung_cap'))
  assert.equal(page.el('ap-ngay-ngoai_qua'), null)
  await page.check('ap-ngay-ngoai_nha_cung_cap', true)
  assert.deepEqual(calls.find((c) => c.method === 'PUT'), { path: '/lien-thong/nguon/ngoai_nha_cung_cap/ap-ngay', method: 'PUT', body: { apNgay: true } })
})

test('the administrator sets the receive address: never on a file source, the secret is a password field never filled in', async () => {
  const { calls, callApi } = server()
  const head = await mount({ callApi })
  assert.equal(head.el('dich-ngoai_nha_cung_cap'), null, 'not for a head')
  const page = await mount({ callApi, quanTri: true })
  assert.equal(page.el('dich-ngoai_qua'), null, 'a file source takes changes as a new file')
  assert.match(page.text, /Địa chỉ nhận thay đổi: Đã đặt/)
  await page.click('dich-ngoai_nha_cung_cap')
  assert.match(page.text, /Địa chỉ nhận của phần mềm phòng ban/)
  assert.equal(page.need('dia-chi-ngoai_nha_cung_cap').props.placeholder, 'https://muahang.congty.vn/api/thay-doi')
  const secret = page.need('bi-mat-ngoai_nha_cung_cap')
  assert.equal(secret.props.type, 'password')
  assert.equal(secret.props.autocomplete, 'new-password')
  assert.ok(!secret.props.value)
  await page.input('dia-chi-ngoai_nha_cung_cap', 'https://mh.example/nhan')
  await page.input('bi-mat-ngoai_nha_cung_cap', 'mot-khoa-bi-mat-du-dai')
  await page.press('Lưu')
  assert.deepEqual(calls.find((c) => c.method === 'PUT'), { path: '/admin/lien-thong/nguon/ngoai_nha_cung_cap/dich', method: 'PUT',
    body: { diaChi: 'https://mh.example/nhan', khoaBiMat: 'mot-khoa-bi-mat-du-dai' } })
  assert.equal(page.el('bi-mat-ngoai_nha_cung_cap'), null, 'the form closes')
})
