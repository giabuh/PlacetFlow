// SPDX-License-Identifier: Apache-2.0
// What newcomers typed to the assistant, or wanted to know, in the two rounds of phase 14 (the wishes of a requester, a head of unit and an
// administrator), with and without accents and with the slips of fast typing. Each goes the whole way of the web: what the assistant can do,
// an action on the open page, then the guides. It has to end at the guide that answers it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { huongDan, timCuaToi } from '../../ekg/duong-tat.ts'
import { createHoiDap } from '../../ekg/hoi-dap.ts'
import { nhanViec } from '../dan-duong.ts'
import { nhanKhaNang } from '../kha-nang.ts'

const SUA = /^Đề nghị đã gửi không sửa ngay.*\n1\. .*\n2\. Bấm Rút lại đề nghị/s
const TU_CHOI = /^Để xem lại các đề nghị của bạn bị từ chối:\n1\. Mở Đề nghị của tôi\n2\. Bấm Từ chối/
const SUA_TU_CHOI = /^Đề nghị bị từ chối thì sửa rồi gửi lại:\n1\. .*\n3\. Bấm Sửa và gửi lại/s
const RUT = /^Để rút lại đề nghị đã gửi:\n1\. /
const TAO = /^Để tạo đề nghị:\n1\. /
const XEM = /^Để xem đề nghị đang ở bước nào:\n1\. /
const BO_SUNG = /^Khi đề nghị bị trả lại để bổ sung:\n1\. /
const KEM = /^Để đính kèm tệp/
const [MINE, REFUSED, CATALOG] = ['#/de-nghi', '#/de-nghi?loc=tu-choi', '#/quy-trinh']

const CAU: Array<[cau: string, tra: RegExp, mo: string]> = [
  ['Cách sửa đề nghị đã gửi?', SUA, MINE],
  ['cach sua de nghi da gui', SUA, MINE],
  ['cách sửa đề ngị đã gửi', SUA, MINE],
  ['Làm sao sửa đơn đã gửi?', SUA, MINE],
  ['sửa đề nghị mua 5 máy thành 6 máy ở đâu', SUA, MINE],
  ['Tôi gửi nhầm số tiền, sửa thế nào?', SUA, MINE],
  ['gui nham so tien roi lam sao', SUA, MINE],
  ['đề nghị vừa gửi bị ghi sai số lượng thì sửa ở đâu', SUA, MINE],
  ['muốn thay đổi số tiền trong đề nghị đã gửi dc ko', SUA, MINE],
  ['Tôi muốn xem lại các đề nghị bị từ chối thì vào đâu?', TU_CHOI, REFUSED],
  ['toi muon xem lai cac de nghi bi tu choi thi vao dau', TU_CHOI, REFUSED],
  ['xem lại đề nghị bị từ trối ở đâu', TU_CHOI, REFUSED],
  ['Đề nghị bị từ chối nằm ở chỗ nào?', TU_CHOI, REFUSED],
  ['tìm lại đề nghị của tôi bị từ chối', TU_CHOI, REFUSED],
  ['Đề nghị bị từ chối thì phải làm sao?', SUA_TU_CHOI, REFUSED],
  ['bị từ chối rồi muốn gửi lại đề nghị thì làm thế nào', SUA_TU_CHOI, REFUSED],
  ['don bi tu choi sua lai the nao', SUA_TU_CHOI, REFUSED],
  ['Đề nghị nào của tôi đã được duyệt, xem ở đâu?', /^Để xem các đề nghị của bạn đã được duyệt:\n1\. /, '#/de-nghi?loc=da-duyet'],
  ['làm sao rút lại đề nghị', RUT, MINE],
  ['huy de nghi da gui bang cach nao', RUT, MINE],
  ['lm sao tạo đề nghị mua máy tính', TAO, CATALOG],
  ['Xin mua 5 máy tính xách tay thì gửi đề nghị ở đâu?', TAO, CATALOG],
  ['làm sao xem đề nghị đang ở bước nào', XEM, MINE],
  ['de nghi da gui xem o dau', XEM, MINE],
  ['đề nghị của tôi đến đâu rồi', XEM, MINE],
  ['đề nghị bị trả lại thì bổ sung ở đâu', BO_SUNG, '#/viec'],
  ['làm sao đính kèm báo giá', KEM, CATALOG],
  ['đính kèm file hóa đơn ở đâu', KEM, CATALOG],
  ['Làm sao kiểm tra mã QR trên văn bản có thật không?', /^Về văn bản đã cấp:/, MINE],
]
const PAGES = [null, { loai: 'hop-viec' }, { loai: 'tong-quan' }]

test('what newcomers asked ends at the guide that answers it, with numbered steps and the page to open, on every page', () => {
  for (const [cau, tra, mo] of CAU) {
    for (const trang of PAGES) {
      assert.equal(nhanKhaNang(cau, trang), null, `${cau}: not a question about the assistant`)
      assert.equal(nhanViec(cau, trang).viec, 'hoi-dap', `${cau}: not an action (${trang?.loai})`)
    }
    const h = huongDan(cau)
    assert.ok(h && !h.chua, `${cau}: no guide`)
    assert.match(h.text, tra, cau)
    assert.equal(h.trang[0]?.href, mo, cau)
  }
})

test('a question about figures, a repair to pay for or a word to approvers is none of these guides', () => {
  for (const cau of ['Năm nay có bao nhiêu đề nghị bị từ chối?', 'Vì sao đề nghị hay bị từ chối?', 'đề nghị sửa máy lạnh 5 triệu', 'các đề nghị bị từ chối của phòng Marketing', 'phòng hành chính gửi đơn mua giấy', 'sửa chữa mái che 18 triệu'])
    assert.equal(huongDan(cau), null, cau)
  assert.equal(timCuaToi('xem lại đề nghị của tôi bị từ chối'), null, 'not a request whose name is "bị từ chối"')
  const hoSo = { loai: 'ho-so', id: 't1' }
  assert.equal(nhanViec('từ chối đề nghị này vì cách tính sai', hoSo).viec, 'soan-y-kien')
  assert.equal(nhanViec('duyệt', { loai: 'hop-viec' }).viec, 'khong-ro')
  assert.equal(nhanViec('Nhà cung cấp An Phát có vấn đề gì không?', { loai: 'tong-quan' }).viec, 'hoi-dap', '"nhà" is no plea')
})

// The third round: money, stock and whom to ask, each question asked by people who may know different things. The whole service answers, over
// rows read as the platform gives them (sql/011: a budget to the head of its unit and to who keeps the books), and with no model.
const DON_VI = [{ code: 'mkt', name: 'Phòng Marketing', head: 'tp-mkt' }, { code: 'kt', name: 'Phòng Kế toán', head: 'tp-kt' }, { code: 'kho', name: 'Phòng Kho vận', head: 'tp-kho' }]
const NGAN_SACH = [{ unit: 'kt', limit: 150_000_000, approved: 109_500_000, pending: 128_000_000 }, { unit: 'mkt', limit: 600_000_000, approved: 515_000_000, pending: 20_000_000 }, { unit: 'kho', limit: 80_000_000, approved: 90_000_000, pending: 0 }]
type Nguoi = { roles: string[]; donVi: string }
const NV: Nguoi = { roles: ['nhan-vien'], donVi: 'mkt' }
const TP: Nguoi = { roles: ['nhan-vien', 'tp-mkt'], donVi: 'mkt' }
const KE_TOAN: Nguoi = { roles: ['nhan-vien', 'tp-kt', 'ke-toan'], donVi: 'kt' }
const NV_KE_TOAN: Nguoi = { roles: ['nhan-vien'], donVi: 'kt' }
const GIAM_DOC: Nguoi = { roles: ['ban-giam-doc'], donVi: '' }
const QT_HE_THONG: Nguoi = { roles: ['quan-tri-he-thong'], donVi: 'mkt' }
const QT_QUY_TRINH: Nguoi = { roles: ['quan-tri-quy-trinh'], donVi: 'mkt' }
const hoi = async (n: Nguoi, cau: string, { coNganSach = true, truoc }: { coNganSach?: boolean; truoc?: { cau: string; traLoi: string } } = {}) => {
  const gw = async (_: string, path: string, o: { body?: unknown } = {}) => {
    const p = (o.body as { p: { unit?: string; year?: number } }).p
    if (path.endsWith('ekg_hoi_danh_muc')) return { units: DON_VI.map((u) => ({ ...u, member: u.code === n.donVi })), processes: [{ key: 'mua-sam', name: 'Mua sắm' }], categories: [{ code: 'qc', name: 'Quảng cáo' }], vendors: [], years: [2026] }
    if (path.endsWith('ekg_hoi_ngan_sach')) return NGAN_SACH.filter((b) => coNganSach && (!p.unit || p.unit === b.unit) && n.roles.some((r) => ['ke-toan', 'ban-giam-doc', DON_VI.find((u) => u.code === b.unit)!.head].includes(r)))
      .map((b) => ({ ...b, key: `Budget:${b.unit}:${p.year}`, label: `Ngân sách ${DON_VI.find((u) => u.code === b.unit)!.name} ${p.year}`, year: p.year }))
    if (path.endsWith('ekg_hoi_tong_hop')) return { count: 4, amount: 7_000_000, groups: (p as { by?: string }).by === 'unit' ? [{ group: 'mkt', label: 'Phòng Marketing', count: 3, amount: 5_000_000 }, { group: 'kt', label: 'Phòng Kế toán', count: 1, amount: 2_000_000 }] : [] }
    return { total: 0, rows: [] }
  }
  const h = createHoiDap({ gw: gw as never, chat: async () => { throw new HttpError(503, 'no model') }, now: () => new Date('2026-12-24T03:00:00Z'), duongTat: true })
  return h.ask({ username: 'x', token: 't', roles: n.roles }, cau, { truoc, nguon: { guiDuoc: async () => ['Mua sắm', 'Tạm ứng'] } })
}
const MKT = 'đã duyệt 515.000.000 đ trên 600.000.000 đ, còn 85.000.000 đ. Nếu duyệt hết 20.000.000 đ đang chờ thì còn 65.000.000 đ.'
const KT = 'đã duyệt 109.500.000 đ trên 150.000.000 đ, còn 40.500.000 đ. Nếu duyệt hết 128.000.000 đ đang chờ thì thiếu 87.500.000 đ.'
const KHO = 'đã duyệt 90.000.000 đ trên 80.000.000 đ, vượt 10.000.000 đ.'
const [NS_MKT, NS_KT] = [`Ngân sách Phòng Marketing 2026: ${MKT}`, `Ngân sách Phòng Kế toán 2026: ${KT}`]
const CA_BA = `Ngân sách năm 2026 của 3 đơn vị bạn được xem:\n• Phòng Kế toán: ${KT}\n• Phòng Marketing: ${MKT}\n• Phòng Kho vận: ${KHO}`
const KHONG_MKT = 'Tài khoản của bạn không xem được ngân sách của Phòng Marketing. Cần biết thì hãy hỏi trưởng Phòng Marketing hoặc Phòng Kế toán.'
const KHONG_CAC_PHONG = 'Tài khoản của bạn không xem được ngân sách của các phòng. Cần biết thì hãy hỏi Phòng Kế toán.'
const CHI_THAY = 'Trong các hồ sơ bạn được xem, tổng là 7.000.000 đ (4 đề nghị; Phòng Marketing, hoàn thành).'
const THANG = 'Trong các hồ sơ bạn được xem, tổng là 7.000.000 đ (4 đề nghị; hoàn thành, tháng 12/2026 (theo ngày gửi)):\n• Phòng Marketing: 5.000.000 đ\n• Phòng Kế toán: 2.000.000 đ'
const CHI_MINH = 'Bạn chỉ xem được ngân sách của phòng mình. Các phòng khác, hãy hỏi Phòng Kế toán.'

test('what is spent and what is left: both are answered, for one unit, the own one and all of them, or it is said what is not', async () => {
  const BANG: Array<[cau: string, tra: Array<[Nguoi, string]>]> = [
    ['Phòng Marketing đã tiêu bao nhiêu, còn bao nhiêu?', [[KE_TOAN, NS_MKT], [TP, NS_MKT], [NV, `${CHI_THAY}\n${KHONG_MKT}`]]],
    ['phong marketing da tieu bao nhieu con bao nhieu', [[GIAM_DOC, NS_MKT], [NV, `${CHI_THAY}\n${KHONG_MKT}`]]],
    ['Phòng mình đã chi bao nhiêu và còn lại bao nhiêu?', [[KE_TOAN, NS_KT], [TP, NS_MKT], [NV, `${CHI_THAY}\n${KHONG_MKT}`]]],
    ['Ngân sách phòng mình còn bao nhiêu?', [[KE_TOAN, NS_KT], [TP, NS_MKT], [NV, KHONG_MKT]]],
    ['Phòng mình còn bao nhiêu tiền?', [[TP, NS_MKT], [NV, KHONG_MKT], [GIAM_DOC, CA_BA]]],
    ['Các phòng đã tiêu bao nhiêu, còn bao nhiêu?', [[KE_TOAN, CA_BA], [GIAM_DOC, CA_BA], [TP, `${NS_MKT}\n${CHI_MINH}`]]],
    ['Tất cả các phòng còn bao nhiêu ngân sách?', [[KE_TOAN, CA_BA], [TP, `${NS_MKT}\n${CHI_MINH}`], [NV, KHONG_CAC_PHONG]]],
    ['Tháng này các phòng đã tiêu bao nhiêu, còn bao nhiêu?', [
      [KE_TOAN, `${THANG}\n${CA_BA}\nNgân sách tính theo cả năm.`],
      [TP, `${THANG}\n${NS_MKT}\nNgân sách tính theo cả năm. ${CHI_MINH}`]]],
    ['Phòng Marketing đã chi bao nhiêu cho quảng cáo, còn bao nhiêu?', [
      [TP, `Phòng Marketing, Quảng cáo, hoàn thành: 4 đề nghị, tổng 7.000.000 đ.\n${NS_MKT}\nNgân sách tính chung cho cả phòng, không chia riêng cho Quảng cáo.`],
      [KE_TOAN, `Trong các hồ sơ bạn được xem, tổng là 7.000.000 đ (4 đề nghị; Phòng Marketing, Quảng cáo, hoàn thành).\n${NS_MKT}\nNgân sách tính chung cho cả phòng, không chia riêng cho Quảng cáo.`]]],
    ['Phòng Marketing và Phòng Kế toán còn bao nhiêu ngân sách?', [[KE_TOAN, `${NS_KT}\n${NS_MKT}`], [TP, `Tài khoản của bạn không xem được ngân sách của Phòng Kế toán. Cần biết thì hãy hỏi trưởng Phòng Kế toán.\n${NS_MKT}`]]],
    ['Phòng nào sắp hết ngân sách?', [[NV, KHONG_CAC_PHONG], [QT_QUY_TRINH, KHONG_CAC_PHONG]]],
  ]
  for (const [cau, tra] of BANG) for (const [n, want] of tra) {
    // The order of two units is that of the question or of the rows; both are said.
    const got = (await hoi(n, cau)).answer.text
    assert.deepEqual(got.split('\n').sort(), want.split('\n').sort(), `${n.roles}: ${cau}\n${got}`)
  }
})

test('"còn bao nhiêu?" alone goes on with the unit of the question before', async () => {
  const truoc = { cau: 'Phòng Marketing đã chi bao nhiêu?', traLoi: 'x' }
  assert.equal((await hoi(KE_TOAN, 'còn bao nhiêu?', { truoc })).answer.text, NS_MKT)
  assert.equal((await hoi(NV, 'còn bao nhiêu?', { truoc })).answer.text, KHONG_MKT)
})

test('a budget that cannot be read sounds the same whether there is one or not; who may read it hears that there is none', async () => {
  for (const cau of ['Ngân sách phòng mình còn bao nhiêu?', 'Các phòng còn bao nhiêu ngân sách?'])
    assert.equal((await hoi(NV, cau, { coNganSach: false })).answer.text, (await hoi(NV, cau)).answer.text, cau)
  assert.match((await hoi(TP, 'Ngân sách phòng mình còn bao nhiêu?', { coNganSach: false })).answer.text, /^Chưa có ngân sách của Phòng Marketing năm 2026/)
  assert.ok((await hoi(NV, 'Ngân sách phòng mình còn bao nhiêu?')).goiY!.every((q) => !/ngân sách/i.test(q)), 'and is not offered the next one')
})

test('stock leads to the registers, whoever asks', async () => {
  for (const cau of ['Kho còn bao nhiêu máy tính xách tay?', 'kho con bao nhieu may tinh xach tay', 'Trong kho còn giấy A4 không?', 'tồn kho mực in thế nào']) for (const n of [NV, KE_TOAN]) {
    const out = await hoi(n, cau)
    assert.match(out.answer.text, /Số còn trong kho nằm ở Sổ dữ liệu:\n1\. /, cau)
    assert.deepEqual(out.citations.map((c) => c.href), ['#/so-du-lieu'], cau)
  }
  for (const cau of ['Phòng Kho vận còn bao nhiêu tiền?', 'Phòng mình còn bao nhiêu ngân sách?', 'còn bao nhiêu đề nghị chờ duyệt?']) assert.doesNotMatch((await hoi(KE_TOAN, cau)).answer.text, /Sổ dữ liệu/, cau)
})

test('whom to ask follows the question and is never who asks', async () => {
  const BANG: Array<[cau: string, ai: Array<[Nguoi, string]>]> = [
    ['Có nối được trang này với Claude hoặc ChatGPT không? Ai bật?', [[NV, 'Quản trị hệ thống'], [GIAM_DOC, 'Quản trị hệ thống'], [QT_HE_THONG, 'người cài đặt máy chủ PlacetFlow']]],
    ['Tài khoản của tôi thiếu quyền xem', [[NV, 'Quản trị hệ thống'], [QT_HE_THONG, 'người cài đặt máy chủ PlacetFlow']]],
    ['Sao tiền tạm ứng chưa về?', [[NV, 'Phòng Kế toán'], [NV_KE_TOAN, 'trưởng Phòng Kế toán'], [KE_TOAN, 'Ban Giám đốc']]],
    ['Biểu mẫu nghỉ ốm bị thiếu mục', [[NV, 'Quản trị quy trình'], [QT_QUY_TRINH, 'Ban Giám đốc']]],
    ['nghỉ phép', [[NV, 'Quản trị quy trình'], [TP, 'Quản trị quy trình']]],
  ]
  for (const [cau, ds] of BANG) for (const [n, ai] of ds) {
    const { text } = (await hoi(n, cau)).answer
    assert.ok(text.endsWith(`hãy hỏi ${ai}.`), `${n.roles}: ${cau}\n${text}`)
  }
})
