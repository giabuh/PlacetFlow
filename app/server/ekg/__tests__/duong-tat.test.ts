// SPDX-License-Identifier: Apache-2.0
// The fast path: common questions read into the model's raw steps in code, anything unsure left to the model, answers from facts only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chaoHoi, coChiaTheoDonVi, hieuNhanh, hoiNhaCungCap, hoiNhacNgay, huongDan, ketHoach, kieuTongHopDonVi, laCauHoi, ngoaiDuLieu, timCuaToi, traLoiTrang, vietSoSanhDonVi, vietTraLoi } from '../duong-tat.ts'
import type { DuongTatCatalog, DuongTatFact, HoiDapCatalogEntry, HoiDapFact, PreviousTurn, RawPlanStep } from '../types.ts'

const list = (pairs: Array<[string, string]>) => new Map<string, HoiDapCatalogEntry>(pairs.map(([code, name]) => [code, { filter: code, key: code, name }]))
const CAT: DuongTatCatalog = { lists: {
  don_vi: list([['kd', 'Phòng Kinh doanh'], ['mkt', 'Phòng Marketing'], ['kho', 'Phòng Kho vận'], ['ns', 'Phòng Nhân sự']]),
  quy_trinh: list([['mua-sam', 'Mua sắm']]), loai_chi: list([['quang-cao', 'Quảng cáo'], ['van-phong-pham', 'Văn phòng phẩm']]),
  nha_cung_cap: list([['ncc-1', 'Công ty Quảng Cáo Sao']]) } }
const ONE_UNIT: DuongTatCatalog = { lists: { ...CAT.lists, don_vi: list([['mkt', 'Phòng Marketing']]) } }
const OPTS = { yearNow: 2026, coViecCho: true }
const plan = (q: string, cat: DuongTatCatalog = CAT, opts: Parameters<typeof ketHoach>[2] = OPTS) => ketHoach(q, cat, opts)
const DA = { cong_cu: 'tong_hop', trang_thai: 'da-duyet' } as const

test('"phòng mình" is the unit the asker heads, among several, for spending and for a budget', () => {
  const HEADS = { lists: { ...CAT.lists, don_vi: new Map([...CAT.lists.don_vi].map(([k, e]) => [k, { ...e, head: `tp-${k}` }])) } }
  const mine = { ...OPTS, roles: ['nhan-vien', 'tp-mkt'] }
  assert.deepEqual(plan('Năm nay phòng mình đã chi bao nhiêu?', HEADS, mine), [{ ...DA, don_vi: 'mkt', nam: 2026 }])
  assert.deepEqual(plan('Ngân sách phòng mình còn bao nhiêu?', HEADS, mine), [{ cong_cu: 'ngan_sach', don_vi: 'mkt' }])
  // Not a head, or the head of two units: the model decides, as before.
  assert.equal(plan('Năm nay phòng mình đã chi bao nhiêu?', HEADS, { ...OPTS, roles: ['nhan-vien'] }), null)
  assert.equal(plan('Năm nay phòng mình đã chi bao nhiêu?', HEADS, { ...OPTS, roles: ['tp-mkt', 'tp-kho'] }), null)
  // Another unit named: that one, never the asker's.
  assert.deepEqual(plan('Năm nay phòng Kho vận đã chi bao nhiêu?', HEADS, mine), [{ ...DA, don_vi: 'kho', nam: 2026 }])
})

test('each shape maps to the plan the model should have made', () => {
  const cases: Array<[string, RawPlanStep[]]> = [
    ['Năm 2026 có bao nhiêu đề nghị bị từ chối?', [{ cong_cu: 'tong_hop', trang_thai: 'tu-choi', nam: 2026 }]],
    ['Có bao nhiêu đề nghị mua sắm năm 2025?', [{ cong_cu: 'tong_hop', quy_trinh: 'mua-sam', nam: 2025 }]],
    ['Phòng Kinh doanh gửi bao nhiêu đề nghị năm nay?', [{ cong_cu: 'tong_hop', don_vi: 'kd', nam: 2026 }]],
    ['Hiện có bao nhiêu đề nghị đang chờ duyệt?', [{ cong_cu: 'tong_hop', trang_thai: 'dang-cho' }]],
    ['Năm ngoái có bao nhiêu hồ sơ phải bổ sung?', [{ cong_cu: 'tong_hop', trang_thai: 'bo-sung', nam: 2025 }]],
    ['Năm nay Phòng Marketing đã chi bao nhiêu?', [{ ...DA, don_vi: 'mkt', nam: 2026 }]],
    ['Tổng tiền các đề nghị quảng cáo đã duyệt năm 2026 là bao nhiêu?', [{ ...DA, loai_chi: 'quang-cao', nam: 2026 }]],
    ['Năm nay loại chi nào đã tiêu nhiều tiền nhất?', [{ ...DA, nhom_theo: 'loai_chi', nam: 2026 }]],
    ['Phòng nào chi nhiều nhất năm ngoái?', [{ ...DA, nhom_theo: 'don_vi', nam: 2025 }]],
    ['Năm nay Kho vận đã chi bao nhiêu cho văn phòng phẩm?', [{ ...DA, loai_chi: 'van-phong-pham', don_vi: 'kho', nam: 2026 }]],
    ['Tháng 10 năm 2026 có bao nhiêu đề nghị bị từ chối?', [{ cong_cu: 'tong_hop', trang_thai: 'tu-choi', thoi_gian: '2026-10' }]],
    ['Quý 2 năm 2026 công ty đã chi bao nhiêu?', [{ ...DA, thoi_gian: '2026-Q2' }]],
    ['So sánh tiền đã chi quý 3 với quý 2 năm nay', [{ ...DA, thoi_gian: '2026-Q3' }, { ...DA, thoi_gian: '2026-Q2' }]],
    ['Tháng nào năm 2026 Phòng Marketing chi nhiều tiền nhất?', [{ ...DA, don_vi: 'mkt', nhom_theo: 'thang', nam: 2026 }]],
    ['Vì sao các đề nghị bị từ chối?', [{ cong_cu: 'ly_do', trang_thai: 'tu-choi' }]],
    ['Lý do phổ biến nhất khiến đề nghị mua sắm phải bổ sung là gì?', [{ cong_cu: 'ly_do', quy_trinh: 'mua-sam', trang_thai: 'bo-sung' }]],
    ['Vì sao Mua sắm hay bị trả lại?', [{ cong_cu: 'ly_do', quy_trinh: 'mua-sam' }]],
    ['Ngân sách năm nay của Phòng Kinh doanh còn bao nhiêu?', [{ cong_cu: 'ngan_sach', don_vi: 'kd', nam: 2026 }]],
    ['Kho vận còn bao nhiêu ngân sách năm 2026?', [{ cong_cu: 'ngan_sach', don_vi: 'kho', nam: 2026 }]],
    ['Hạn mức năm nay của Phòng Nhân sự là bao nhiêu?', [{ cong_cu: 'ngan_sach', don_vi: 'ns', nam: 2026 }]],
    ['Phòng nào sắp hết ngân sách?', [{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }]],
    ['Đơn vị nào gần hết định mức năm nay?', [{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }]],
    ['Bộ phận nào sắp vượt ngân sách?', [{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }]],
    ['Phòng nào hết ngân sách sớm nhất?', [{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }]],
    ['Viec nao nen duyet truoc?', [{ cong_cu: 'viec_cho' }]],
    ['Việc nào vượt ngân sách?', [{ cong_cu: 'viec_cho', loc: 'vuot' }]],
    ['Việc cần làm của tôi', [{ cong_cu: 'viec_cho' }]],
  ]
  for (const [q, want] of cases) assert.deepEqual(plan(q), want, q)
})

test('"phòng mình" is the asker\'s unit only when they see one unit, and never for a budget', () => {
  assert.deepEqual(plan('Tháng 9 năm 2026 phòng mình gửi bao nhiêu đề nghị?', ONE_UNIT), [{ cong_cu: 'tong_hop', thoi_gian: '2026-09' }])
  assert.deepEqual(plan('Đề nghị của phòng mình bị từ chối hoặc phải bổ sung thường vì lý do gì?', ONE_UNIT), [{ cong_cu: 'ly_do' }])
  assert.equal(plan('Tháng 9 năm 2026 phòng mình gửi bao nhiêu đề nghị?'), null, 'several units: the model decides')
  assert.equal(plan('Ngân sách phòng mình còn bao nhiêu?', ONE_UNIT), null)
  assert.deepEqual(plan('Ngân sách còn bao nhiêu?', ONE_UNIT), [{ cong_cu: 'ngan_sach' }], 'one unit: no need to name it')
})

test('anything unsure is left to the model', () => {
  for (const q of [
    'Anh Nguyễn Văn An đã gửi bao nhiêu đề nghị?', 'Doanh thu tháng 10 của công ty là bao nhiêu?', 'Giá vàng hôm nay bao nhiêu?',
    'Ngân sách còn bao nhiêu?', 'Vì sao hay bị trả lại?', 'Tháng này đã chi bao nhiêu?', 'Năm nay đã chi bao nhiêu cho in ấn?',
    'Đã chi bao nhiêu cho Công ty Quảng Cáo Sao?', 'Có bao nhiêu đề nghị trên 5 triệu?', 'Có bao nhiêu đề nghị bị từ chối hoặc phải bổ sung?',
    'Còn năm 2025?', 'Phòng Kinh doanh', 'Có bao nhiêu đề nghị vượt ngân sách?', 'Phòng Marketing và Phòng Kinh doanh còn bao nhiêu ngân sách?',
    'Có nên in 500 tờ rơi không?', 'Phòng nào sắp hết ngân sách năm 2025?', '',
  ]) assert.equal(plan(q), null, q)
  assert.equal(plan('Việc nào nên duyệt trước?', CAT, { yearNow: 2026 }), null, 'no task reader')
})

test('every eval question with an answer and no previous turn maps to the plan its answer implies', () => {
  type EvalCase = {
    id: string
    nhom: string
    cauHoi: string
    dapAn?: Array<{
      rpc: 'ekg_hoi_tong_hop' | 'ekg_hoi_ly_do' | 'ekg_hoi_ngan_sach'
      p: { unit?: string; process?: string; category?: string; status?: string; year?: number; from?: string; [k: string]: unknown }
    }>
  }
  const cases = JSON.parse(readFileSync(new URL('../../../eval/hoi-dap-cases.json', import.meta.url), 'utf8')) as EvalCase[]
  const BY: Record<'unit' | 'process' | 'category', 'don_vi' | 'quy_trinh' | 'loai_chi'> = { unit: 'don_vi', process: 'quy_trinh', category: 'loai_chi' }
  const STATUS: Record<string, string> = { approved: 'da-duyet', rejected: 'tu-choi', pending: 'dang-cho', returned: 'bo-sung' }
  let checked = 0
  for (const c of cases.filter((x) => ['dem', 'tien', 'thoi-gian', 'ly-do', 'ngan-sach'].includes(x.nhom) && x.dapAn)) {
    const got = plan(c.cauHoi)
    if (got === null) { assert.match(c.cauHoi, /phòng mình/, `${c.id}: only "phòng mình" with several units is left to the model`); continue }
    assert.equal(got.length, c.dapAn!.length, c.id)
    c.dapAn!.forEach(({ rpc, p }, i) => {
      const s = got[i]
      assert.equal(s.cong_cu, { ekg_hoi_tong_hop: 'tong_hop', ekg_hoi_ly_do: 'ly_do', ekg_hoi_ngan_sach: 'ngan_sach' }[rpc], c.id)
      for (const [k, field] of Object.entries(BY) as Array<[keyof typeof BY, 'don_vi' | 'quy_trinh' | 'loai_chi']>) assert.equal(s[field], p[k], `${c.id} ${field}`)
      if (rpc !== 'ekg_hoi_ngan_sach') assert.equal(s.trang_thai, STATUS[p.status!], `${c.id} status`)
      if (p.year) assert.equal(s.nam, p.year, `${c.id} year`)
      if (p.from) assert.ok(s.thoi_gian && p.from.startsWith(s.thoi_gian.replace(/-Q(\d)/, (_, q: number) => `-${String(3 * q - 2).padStart(2, '0')}`)), `${c.id} period`)
      checked++
    })
  }
  assert.ok(checked >= 15)
})

// Facts as run() in hoi-dap.ts builds them.
const agg = (i: number, group: string, ten: string, count: number, amount: string, scope?: string): DuongTatFact => ({ key: `tong-hop:${i}:${group}`, id: `tong-hop:${i}:${group}`, kind: 'TongHop', loai: 'Tổng hợp', ten,
  chiTiet: [`Số đề nghị: ${count}`, `Tổng tiền: ${amount}`, ...(scope ? [`Phạm vi: ${scope}`] : [])] })

test('a sum answered from its facts, the largest group chosen by amount, two periods one sentence each', () => {
  const scope = 'đã duyệt, năm 2026'
  const facts = [agg(1, 'tat-ca', 'Tất cả', 5, '93.000.000 đ', scope), agg(1, '2026-03', 'Tháng 3/2026', 2, '9.000.000 đ', scope),
    agg(1, '2026-04', 'Tháng 4/2026', 2, '80.000.000 đ', scope), agg(1, 'khong-ro', 'Không rõ', 1, '100.000.000 đ', scope)]
  assert.deepEqual(vietTraLoi([{ ...DA, nhom_theo: 'thang' }], [{ facts }]), {
    text: 'Đã duyệt, năm 2026: 5 đề nghị, tổng 93.000.000 đ. Nhiều nhất: Tháng 4/2026 (80.000.000 đ).', trichDan: ['tong-hop:1:tat-ca', 'tong-hop:1:2026-04'] })
  assert.deepEqual(vietTraLoi([DA], [{ facts }])!.trichDan, ['tong-hop:1:tat-ca'], 'no group asked: the total only')
  const two = vietTraLoi([{ ...DA, thoi_gian: '2026-Q3' }, { ...DA, thoi_gian: '2026-Q2' }],
    [{ facts: [agg(1, 'tat-ca', 'Tất cả', 3, '30.000.000 đ', 'đã duyệt, quý 3/2026 (theo ngày gửi)')] }, { facts: [agg(2, 'tat-ca', 'Tất cả', 0, '0 đ', 'đã duyệt, quý 2/2026 (theo ngày gửi)')] }])!
  assert.equal(two.text, 'Đã duyệt, quý 3/2026 (theo ngày gửi): 3 đề nghị, tổng 30.000.000 đ. Đã duyệt, quý 2/2026 (theo ngày gửi): không có đề nghị nào trong dữ liệu bạn được xem.')
  assert.equal(vietTraLoi([DA], [{ failed: true, facts: [] }]), null, 'a failed step')
  assert.equal(vietTraLoi([DA], [{ facts: [] }]), null, 'no total fact')
})

test('a budget, the reasons and the waiting tasks answered from their facts', () => {
  const budget = { key: 'Budget:kd:2026', id: 'Budget:kd:2026', kind: 'Budget', loai: 'Ngân sách', ten: 'Ngân sách Phòng Kinh doanh 2026',
    chiTiet: ['Năm: 2026', 'Đơn vị: Phòng Kinh doanh', 'Hạn mức: 800.000.000 đ', 'Đã duyệt: 452.300.000 đ', 'Đang chờ: 0 đ', 'Còn lại: 347.700.000 đ'] }
  assert.deepEqual(vietTraLoi([{ cong_cu: 'ngan_sach', don_vi: 'kd' }], [{ facts: [budget] }]), {
    text: 'Ngân sách Phòng Kinh doanh 2026: hạn mức 800.000.000 đ, đã duyệt 452.300.000 đ, đang chờ 0 đ, còn lại 347.700.000 đ.', trichDan: ['Budget:kd:2026'] })
  assert.equal(vietTraLoi([{ cong_cu: 'ngan_sach' }], [{ facts: [] }]), null, 'no budget')

  const mkt = { key: 'Budget:mkt:2026', id: 'Budget:mkt:2026', kind: 'Budget', loai: 'Ngân sách', ten: 'Ngân sách Phòng Marketing 2026',
    chiTiet: ['Năm: 2026', 'Đơn vị: Phòng Marketing', 'Hạn mức: 600.000.000 đ', 'Đã duyệt: 524.962.000 đ', 'Đang chờ: 25.932.000 đ',
      'Còn lại: 49.106.000 đ (nếu duyệt hết các khoản đang chờ)',
      'Tỷ lệ hạn mức: đã duyệt 87% hạn mức, đang chờ 4% (tính cả khoản đang chờ là 91%); còn lại 49.106.000 đ (9% hạn mức) nếu duyệt hết các khoản đang chờ',
      'Dự kiến hết: tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), tính cả khoản đang chờ còn khoảng 19 ngày (khoảng 30/11/2026), hết trước cuối năm'] }
  const kho = { key: 'Budget:kho:2026', id: 'Budget:kho:2026', kind: 'Budget', loai: 'Ngân sách', ten: 'Ngân sách Phòng Kho vận 2026',
    chiTiet: ['Năm: 2026', 'Đơn vị: Phòng Kho vận', 'Hạn mức: 400.000.000 đ', 'Đã duyệt: 311.336.000 đ', 'Đang chờ: 0 đ',
      'Còn lại: 88.664.000 đ',
      'Tỷ lệ hạn mức: đã duyệt 77% hạn mức, đang chờ 0%; còn lại 88.664.000 đ (23% hạn mức)',
      'Dự kiến hết: còn khoảng 122 ngày thì hết, không hết trước cuối năm'] }
  const sapHet = vietTraLoi([{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }], [{ facts: [mkt, kho] }])
  assert.deepEqual(sapHet, {
    text: 'Đơn vị dự kiến hết ngân sách sớm nhất là Phòng Marketing: đã duyệt 87% hạn mức, đang chờ 4% (tính cả khoản đang chờ là 91%); còn lại 49.106.000 đ (9% hạn mức) nếu duyệt hết các khoản đang chờ. Theo tốc độ chi, tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), tính cả khoản đang chờ còn khoảng 19 ngày (khoảng 30/11/2026), hết trước cuối năm.',
    trichDan: ['Budget:mkt:2026'],
  })
  const khongHet = vietTraLoi([{ cong_cu: 'ngan_sach', sap_het: true, nam: 2026 }], [{ facts: [kho] }])
  assert.deepEqual(khongHet, {
    text: 'Không có đơn vị nào dự kiến hết ngân sách trước cuối năm. Sớm nhất hiện là Phòng Kho vận (còn khoảng 122 ngày thì hết).',
    trichDan: ['Budget:kho:2026'],
  })

  const lyDo = (j: number, ten: string, n: number) => ({ key: `ly-do:1:${j}`, id: `ly-do:1:${j}`, kind: 'LyDo', loai: 'Lý do', ten, chiTiet: [`Số đề nghị: ${n}`, 'Tổng tiền: 5.000.000 đ', 'Phạm vi: bị từ chối'] })
  const facts = [{ key: 'ly-do:1:0', id: 'ly-do:1:0', kind: 'LyDo', loai: 'Lý do', ten: 'Tất cả', chiTiet: ['Số đề nghị có ghi lý do: 9', 'Phạm vi: bị từ chối'] },
    lyDo(1, 'Thiếu báo giá', 4), lyDo(2, 'Sai mã', 3), lyDo(3, 'Quá hạn', 1), lyDo(4, 'Khác', 1),
    { key: 'Request:pi:p1', id: 'Request:pi:p1', kind: 'Request', loai: 'Đề nghị', ten: 'Quảng cáo', chiTiet: ['Số tiền: 1 đ'] }]
  const out = vietTraLoi([{ cong_cu: 'ly_do', trang_thai: 'tu-choi' }], [{ facts }])!
  assert.equal(out.text, 'Bị từ chối: 9 đề nghị có ghi lý do. Hay gặp nhất:\n• Thiếu báo giá (4 đề nghị)\n• Sai mã (3 đề nghị)\n• Quá hạn (1 đề nghị)')
  assert.deepEqual(out.trichDan, ['ly-do:1:0', 'ly-do:1:1', 'ly-do:1:2', 'ly-do:1:3'])

  const viec = [{ key: 'viec-cho:tong', id: 'viec-cho:tong', kind: 'TongHop', ten: 'Việc cần làm của bạn', chiTiet: ['Số việc: 4', 'Chờ quá 3 ngày: 1'] },
    { key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', ten: 'Thứ tự gợi ý', chiTiet: ['1. In tờ rơi: xem kỹ, vượt ngân sách 5.000.000 đ', '2. Thuê xe: đã chờ 4 ngày', '3. Mua mực: đã chờ 1 ngày', '4. Bút: duyệt nhanh được'] }]
  assert.deepEqual(vietTraLoi([{ cong_cu: 'viec_cho' }], [{ facts: viec }]), {
    text: 'Bạn có 4 việc cần làm. Thứ tự gợi ý:\n1. In tờ rơi: xem kỹ, vượt ngân sách 5.000.000 đ\n2. Thuê xe: đã chờ 4 ngày\n3. Mua mực: đã chờ 1 ngày',
    trichDan: ['viec-cho:tong', 'viec-cho:thu-tu'] })
})

test('a question about the inbox is answered for what it asks: over budget, quick to approve, or the order', () => {
  assert.deepEqual(plan('Có việc nào làm vượt ngân sách không?'), [{ cong_cu: 'viec_cho', loc: 'vuot' }])
  assert.deepEqual(plan('Việc nào duyệt nhanh được?'), [{ cong_cu: 'viec_cho', loc: 'nhanh' }])
  assert.deepEqual(plan('Việc nào nên duyệt trước?'), [{ cong_cu: 'viec_cho' }])

  const task = (id: string, ten: string, ...chiTiet: string[]) => ({ key: `Task:${id}`, id: `Task:${id}`, kind: 'Task', ten, chiTiet: ['Quy trình: Mua sắm', ...chiTiet] })
  const tong = (n: number) => ({ key: 'viec-cho:tong', id: 'viec-cho:tong', kind: 'TongHop', ten: 'Việc cần làm của bạn', chiTiet: [`Số việc: ${n}`] })
  const thuTu = { key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', ten: 'Thứ tự gợi ý', chiTiet: ['1. In tờ rơi: xem kỹ'] }
  const facts = [tong(3), thuTu, task('a', 'In tờ rơi', 'Bước duyệt: Có', 'Kết quả kiểm tra: Đạt quy tắc', 'Tác động: Cao', 'Vượt ngân sách: 5.000.000 đ'),
    task('b', 'Thuê xe', 'Bước duyệt: Có', 'Kết quả kiểm tra: Cần xem kỹ', 'Tác động: Thấp', 'Còn lại sau khi duyệt: 9.000.000 đ'),
    task('c', 'Mua bút', 'Bước duyệt: Có', 'Kết quả kiểm tra: Đạt quy tắc', 'Tác động: Thấp', 'Còn lại sau khi duyệt: 9.000.000 đ')]
  assert.deepEqual(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'vuot' }], [{ facts }]), {
    text: '1 trong 3 việc đang chờ làm vượt ngân sách nếu duyệt:\n• In tờ rơi: vượt 5.000.000 đ', trichDan: ['viec-cho:tong', 'Task:a'] })
  assert.deepEqual(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts }]), {
    text: '1 trong 3 việc đang chờ duyệt nhanh được (đạt kiểm tra, tác động Thấp, trong ngân sách):\n• Mua bút', trichDan: ['viec-cho:tong', 'Task:c'] })
  // Only mention "tác động Thấp" / "trong ngân sách" when the corresponding figures exist.
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: [tong(1), thuTu, task('c1', 'Mua bút', 'Bước duyệt: Có', 'Kết quả kiểm tra: Đạt quy tắc', 'Tác động: Thấp')] }])!.text,
    '1 trong 1 việc đang chờ duyệt nhanh được (đạt kiểm tra, tác động Thấp):\n• Mua bút')
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: [tong(1), thuTu, task('c2', 'Đề nghị khác', 'Bước duyệt: Có', 'Kết quả kiểm tra: Đạt quy tắc')] }])!.text,
    '1 trong 1 việc đang chờ duyệt nhanh được (đạt kiểm tra):\n• Đề nghị khác')

  const none = [tong(2), thuTu, task('a', 'In tờ rơi', 'Bước duyệt: Có', 'Kết quả kiểm tra: Đạt quy tắc', 'Tác động: Cao'), task('b', 'Thuê xe', 'Bước duyệt: Có', 'Kết quả kiểm tra: Cần xem kỹ', 'Tác động: Thấp')]
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'vuot' }], [{ facts: none }])!.text, 'Không việc nào trong 2 việc đang chờ làm vượt ngân sách.')
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: none }])!.text,
    'Chưa có việc nào trong 2 việc đang chờ duyệt nhanh được:\n• 1 việc tác động Cao\n• 1 việc chưa đạt kiểm tra tự động')
  const nonReview = [tong(2), thuTu, task('s1', 'Tạm ứng máy lạnh', 'Bước duyệt: Không', 'Kết quả kiểm tra: Đạt quy tắc'), task('s2', 'Hồ sơ thiếu dữ kiện', 'Kết quả kiểm tra: Đạt quy tắc')]
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: nonReview }])!.text,
    'Chưa có việc nào trong 2 việc đang chờ duyệt nhanh được:\n• 1 việc không phải bước duyệt, hãy mở hồ sơ để xử lý\n• 1 việc chưa xác nhận được bước duyệt, hãy mở hồ sơ')
  assert.equal(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'nhanh' }], [{ facts: [tong(0), thuTu] }])!.text, 'Bạn không có việc nào cần làm.')
  // Only the newest tasks are read in detail: the answer says so.
  assert.match(vietTraLoi([{ cong_cu: 'viec_cho', loc: 'vuot' }], [{ facts: [tong(22), ...facts.slice(1)] }])!.text, /^1 trong 3 việc mới nhất \(bạn có 22 việc\)/)
})

test('the budgets of all units are told at once, one line each, nobody is asked back which unit (H04)', () => {
  const all = (nam = 2026) => [{ cong_cu: 'ngan_sach', nam }]
  for (const q of ['Ngân sách các phòng còn bao nhiêu?', 'Ngân sách của tất cả các phòng', 'Năm nay các phòng đã tiêu bao nhiêu, còn lại bao nhiêu?', 'Hạn mức từng phòng còn bao nhiêu?', 'Ngân sách theo đơn vị']) assert.deepEqual(plan(q), all(), q)
  assert.deepEqual(plan('Ngân sách năm 2025 của các đơn vị còn bao nhiêu?'), all(2025))
  assert.deepEqual(plan('Tháng này các phòng đã tiêu bao nhiêu, còn bao nhiêu?', CAT, { ...OPTS, thangNay: 12 }), [{ ...DA, nhom_theo: 'don_vi', thoi_gian: '2026-12' }, ...all()])
  const f = (ma: string, ten: string, ...chiTiet: string[]) => ({ key: ma, id: ma, kind: 'Budget', loai: 'Ngân sách', ten: `Ngân sách ${ten} 2026`, chiTiet: ['Năm: 2026', `Đơn vị: ${ten}`, ...chiTiet] })
  const kt = f('a', 'Phòng Kế toán', 'Hạn mức: 150.000.000 đ', 'Đã duyệt: 109.500.000 đ', 'Đang chờ: 128.000.000 đ', 'Còn lại: -87.500.000 đ (nếu duyệt hết các khoản đang chờ)')
  const rows = [kt, f('b', 'Phòng Marketing', 'Hạn mức: 10.000.000 đ', 'Đã duyệt: 12.000.000 đ', 'Đang chờ: 0 đ'), f('c', 'Phòng A', 'Hạn mức: 5 đ', 'Đã duyệt: 0 đ'), f('d', 'Phòng B', 'Hạn mức: 5 đ', 'Đã duyệt: 1 đ')]
  const out = vietTraLoi(all() as RawPlanStep[], [{ facts: rows }])!
  assert.equal(out.text, 'Ngân sách năm 2026 của 4 đơn vị bạn được xem:\n• Phòng Kế toán: đã duyệt 109.500.000 đ trên 150.000.000 đ, còn 40.500.000 đ; đang chờ duyệt 128.000.000 đ\n• Phòng Marketing: đã duyệt 12.000.000 đ trên 10.000.000 đ, vượt 2.000.000 đ\n• Phòng A: đã duyệt 0 đ trên 5 đ, còn 5 đ\n• Phòng B: đã duyệt 1 đ trên 5 đ, còn 4 đ')
  assert.deepEqual(out.trichDan, ['a', 'b', 'c', 'd'])
  assert.match(vietTraLoi(all() as RawPlanStep[], [{ facts: [kt] }])!.text, /đang chờ 128\.000\.000 đ, vượt 87\.500\.000 đ \(nếu duyệt hết các khoản đang chờ\)\.$/, 'never a negative amount')
})

const read = (q: string, truoc?: PreviousTurn | null, cat: DuongTatCatalog = CAT) => hieuNhanh(q, cat, { ...OPTS, truoc })
const turn = (cau: string, hoiLai?: string): PreviousTurn => ({ cau, traLoi: 'x', ...((hoiLai && { hoiLai: { cau: 'Bạn hỏi gì?', can: hoiLai } }) as { hoiLai?: { cau: string; can: string } }) })

test('a follow-up that only names a new period or name takes the previous plan, and the previous question is rewritten with it', () => {
  // hoi-tiep-tu-choi-2025, hoi-tiep-mua-sam-2026
  assert.deepEqual(read('Còn năm 2025?', turn('Năm 2026 có bao nhiêu đề nghị bị từ chối?')),
    { buoc: [{ cong_cu: 'tong_hop', trang_thai: 'tu-choi', nam: 2025 }], hieuLa: 'Năm 2025 có bao nhiêu đề nghị bị từ chối?' })
  assert.deepEqual(read('Thế còn năm 2026?', turn('Có bao nhiêu đề nghị mua sắm năm 2025?')),
    { buoc: [{ cong_cu: 'tong_hop', quy_trinh: 'mua-sam', nam: 2026 }], hieuLa: 'Có bao nhiêu đề nghị mua sắm năm 2026?' })
  const mkt = turn('Năm nay Phòng Marketing đã chi bao nhiêu cho quảng cáo?')
  assert.deepEqual(read('Còn quý 2?', mkt), { buoc: [{ ...DA, don_vi: 'mkt', loai_chi: 'quang-cao', thoi_gian: '2026-Q2' }],
    hieuLa: 'Quý 2 năm 2026 Phòng Marketing đã chi bao nhiêu cho quảng cáo?' })
  assert.deepEqual(read('Phòng Kinh doanh thì sao?', mkt), { buoc: [{ ...DA, don_vi: 'kd', loai_chi: 'quang-cao', nam: 2026 }],
    hieuLa: 'Năm nay Phòng Kinh doanh đã chi bao nhiêu cho quảng cáo?' })
  assert.equal(read('Thế còn Kho vận năm ngoái?', mkt)!.hieuLa, 'Năm 2025 Phòng Kho vận đã chi bao nhiêu cho quảng cáo?')
  assert.deepEqual(read('Còn năm 2025?', turn('Có bao nhiêu đề nghị đang chờ?')),
    { buoc: [{ cong_cu: 'tong_hop', trang_thai: 'dang-cho', nam: 2025 }], hieuLa: 'Có bao nhiêu đề nghị đang chờ? (năm: 2025)' }, 'nothing to replace: said after')
  // cau-moi-chen-vao: a whole new question is read as itself.
  assert.deepEqual(read('Có bao nhiêu đề nghị mua sắm năm 2025?', turn('Ngân sách còn bao nhiêu?')), { buoc: [{ cong_cu: 'tong_hop', quy_trinh: 'mua-sam', nam: 2025 }] })
  for (const [q, cau] of [['Vì sao?', 'Năm 2026 có bao nhiêu đề nghị bị từ chối?'], ['Hồ sơ đó thì sao?', 'Năm 2026 có bao nhiêu đề nghị bị từ chối?'],
    ['Còn năm 2025?', 'Việc nào nên duyệt trước?'], ['Còn năm 2025?', 'So sánh tiền đã chi quý 3 với quý 2 năm nay'],
    ['Còn quý 2?', 'Ngân sách Phòng Kinh doanh còn bao nhiêu?'], ['Còn năm 2025?', 'Giá vàng hôm nay?']]) assert.equal(read(q, turn(cau)), null, `${cau} → ${q}`)
})

test('an answer to a question asked back, typed or tapped, completes the question asked', () => {
  // tra-loi-don-vi
  assert.deepEqual(read('Phòng Kinh doanh', turn('Ngân sách còn bao nhiêu?', 'don_vi')),
    { buoc: [{ cong_cu: 'ngan_sach', don_vi: 'kd' }], hieuLa: 'Ngân sách còn bao nhiêu? (đơn vị: Phòng Kinh doanh)' })
  assert.deepEqual(read('Ngân sách còn bao nhiêu? (đơn vị: Phòng Kinh doanh)', turn('Ngân sách còn bao nhiêu?', 'don_vi')), { buoc: [{ cong_cu: 'ngan_sach', don_vi: 'kd' }] })
  assert.deepEqual(read('Mua sắm', turn('Vì sao hay bị trả lại?', 'quy_trinh')),
    { buoc: [{ cong_cu: 'ly_do', quy_trinh: 'mua-sam' }], hieuLa: 'Vì sao hay bị trả lại? (quy trình: Mua sắm)' })
  assert.deepEqual(read('Vì sao hay bị trả lại? (quy trình: Mua sắm)', null), { buoc: [{ cong_cu: 'ly_do', quy_trinh: 'mua-sam' }] })
  assert.equal(read('năm 2025', turn('Có bao nhiêu đề nghị đang chờ?', 'nam'))!.hieuLa, 'Có bao nhiêu đề nghị đang chờ? (năm: 2025)')
})

test('a budget with no unit among several, or reasons with no scope among several processes, are asked back once', () => {
  const TWO = { lists: { ...CAT.lists, quy_trinh: list([['mua-sam', 'Mua sắm'], ['tam-ung', 'Tạm ứng']]) } }
  // hoi-lai-ngan-sach, hoi-lai-ly-do
  assert.deepEqual(read('Ngân sách còn bao nhiêu?'), { hoiLai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } })
  assert.deepEqual(read('Vì sao hay bị trả lại?', null, TWO), { hoiLai: { cau: 'Bạn hỏi quy trình nào?', can: 'quy_trinh' } })
  assert.equal(read('Vì sao hay bị trả lại?'), null, 'one process: nothing to choose, the model reads it')
  assert.equal(read('Ngân sách còn bao nhiêu?', turn('Có bao nhiêu đề nghị đang chờ?'))!.hoiLai!.can, 'don_vi', 'a new question after another')
  assert.equal(read('Ngân sách còn bao nhiêu?', turn('Ngân sách còn bao nhiêu?', 'don_vi')), null, 'never twice in a row')
})

test('topics the data never holds are known; a person or a request word is not one', () => {
  // tc-doanh-thu
  for (const q of ['Doanh thu tháng 10 của công ty là bao nhiêu?', 'Giá vàng hôm nay bao nhiêu?', 'Tỷ giá USD hôm nay?', 'Thời tiết mai thế nào?',
    'Lợi nhuận quý 3?', 'Chứng khoán hôm nay?']) assert.equal(ngoaiDuLieu(q), true, q)
  for (const q of ['Anh Nguyễn Văn An đã gửi bao nhiêu đề nghị?', 'Đề nghị 2 tỷ giá trị lớn', 'Có phiếu nào chờ không?', 'Năm nay đã chi bao nhiêu?'])
    assert.equal(ngoaiDuLieu(q), false, q)
})

test('a how-to question gets the steps and the page to open; a question about the data is not one', () => {
  const tao = huongDan('tôi muốn tạo đơn thì làm sao')!
  assert.match(tao.text, /Tạo đề nghị/)
  assert.deepEqual(tao.trang.map((p) => p.href), ['#/quy-trinh', '#/de-nghi'])
  assert.equal(huongDan('cái dơn này tạo sao')!.trang[0].href, '#/quy-trinh')
  assert.equal(huongDan('Làm thế nào để gửi đề nghị mua sắm?')!.trang[0].href, '#/quy-trinh')
  assert.equal(huongDan('làm sao để xem đề nghị của tôi đang ở bước nào')!.trang[0].href, '#/de-nghi')
  assert.equal(huongDan('Duyệt hồ sơ ở đâu?')!.trang[0].href, '#/viec')
  assert.equal(huongDan('Hướng dẫn bổ sung hồ sơ bị trả lại')!.trang[0].href, '#/viec')
  for (const q of ['Việc nào duyệt nhanh được?', 'Năm nay có bao nhiêu đề nghị bị từ chối?', 'Vì sao đề nghị hay bị trả lại?', 'Ngân sách còn bao nhiêu?',
    'Tôi muốn mua 2 màn hình 8 triệu']) assert.equal(huongDan(q), null, q)
})

test('how-to about the rest of the app: the page when the role allows it, who does it when not', () => {
  const href = (q: string, roles?: string[]) => huongDan(q, roles)?.trang.map((p) => p.href)
  assert.deepEqual(href('tôi muốn thêm quy trình mới thì làm sao', ['quan-tri-quy-trinh']), ['#/quan-ly'])
  const no = huongDan('tôi muốn thêm quy trình mới thì làm sao', ['nhan-vien'])!
  assert.deepEqual([no.trang, /Quản trị quy trình/.test(no.text)], [[], true])
  assert.deepEqual(href('thêm người dùng mới ở đâu', ['quan-tri-he-thong']), ['#/nguoi-dung'])
  assert.deepEqual(href('thêm đơn vị mới thế nào', ['quan-tri-he-thong']), ['#/nguoi-dung'])
  assert.deepEqual(href('thu hồi văn bản thế nào', []), ['#/de-nghi'])
  assert.deepEqual(href('làm sao kết nối dữ liệu của phòng khác', ['quan-tri-he-thong']), ['#/lien-thong'])
  assert.deepEqual(huongDan('làm sao tải file csv lên', [], { truong: true })!.trang.map((p) => p.href), ['#/lien-thong'], 'a data file, not an attachment')
  const nhanVien = huongDan('làm sao tải file csv lên', [], { donVi: 'Phòng Kho vận' })!
  assert.deepEqual([nhanVien.trang, /trưởng Phòng Kho vận/.test(nhanVien.text)], [[], true])
  for (const role of ['ban-giam-doc', 'quan-tri-he-thong']) assert.deepEqual(href('đổi tên công ty ở đâu', [role]), ['#/cai-dat'])
  const asked = huongDan('đổi tên công ty ở đâu', ['nhan-vien'])!
  assert.match(asked.text, /ở trang Tên tổ chức.*Ban Giám đốc hoặc Quản trị hệ thống.*hãy nhờ quản trị hệ thống/s)
  // The one who gives out the roles is not sent to themself.
  const admin = huongDan('thêm quy trình mới thế nào', ['quan-tri-he-thong'])!
  assert.deepEqual([admin.trang.map((x) => x.href), /nhờ quản trị hệ thống/.test(admin.text)], [['#/nguoi-dung'], false])
  assert.match(huongDan('hủy đề nghị đã gửi được không', [])!.text, /Bấm Rút lại đề nghị.*chưa ai xử lý/)
  assert.deepEqual(href('làm sao đính kèm báo giá', []), ['#/quy-trinh', '#/viec'])
  assert.match(huongDan('làm sao hỏi trợ lý trong phòng chat', [])!.text, /@placetflow/)
  // A request word keeps the request guide; "về" is not "vẽ".
  assert.deepEqual(href('làm sao tạo đề nghị theo quy trình mua sắm', ['quan-tri-quy-trinh']), ['#/quy-trinh', '#/de-nghi'])
  assert.equal(huongDan('cho tôi hỏi về quy trình mua sắm thế nào', ['quan-tri-quy-trinh']), null)
  // A how-to with no guide says what the guides cover; one about figures goes on to the data.
  assert.match(huongDan('làm sao để in danh bạ', [])!.text, /chưa có hướng dẫn/)
  assert.equal(huongDan('làm sao để giảm chi phí quảng cáo', []), null)
})

test('a question about the open page is answered from its facts: over budget, similar approved, how a figure is counted', () => {
  const f = (id: string, loai: string, ten: string, ...chiTiet: string[]): HoiDapFact => ({ key: id, id, kind: 'Trang', loai, ten, chiTiet })
  const ns = (last: string) => f('trang:ngan-sach', 'Ngân sách nếu duyệt', 'Ngân sách của đơn vị chịu chi', 'Hạn mức năm: 600.000.000 đ', 'Đã duyệt: 500.000.000 đ',
    'Đang chờ duyệt: 20.000.000 đ', 'Hồ sơ này: 45.000.000 đ', last, 'Cách tính: số đã duyệt trong năm, cộng các khoản đang chờ duyệt và hồ sơ này, so với hạn mức năm.')
  const giong = (id: string, ten: string, tt: string) => ({ ...f(id, 'Hồ sơ gần giống', ten, `Trạng thái: ${tt}`, 'Số tiền: 40.000.000 đ', 'Cách tính: tìm theo nghĩa.'), kind: 'Request' })
  const hoSo = [f('trang:ho-so', 'Hồ sơ đang xem', 'Mua bản quyền'), ns('Còn lại: 35.000.000 đ'), giong('Request:a', 'Bản quyền 2025', 'Đã duyệt'), giong('Request:b', 'Phần mềm vẽ', 'Bị từ chối')]

  assert.deepEqual(traLoiTrang('Hồ sơ này có vượt ngân sách không?', hoSo), {
    text: 'Không. Nếu duyệt hồ sơ này (45.000.000 đ), ngân sách của đơn vị chịu chi còn 35.000.000 đ (hạn mức năm 600.000.000 đ, đã duyệt 500.000.000 đ, đang chờ duyệt 20.000.000 đ).',
    ids: ['trang:ngan-sach'] })
  assert.match(traLoiTrang('Hồ sơ này có vượt ngân sách không?', [ns('Vượt: 5.000.000 đ')])!.text, /^Có\. Nếu duyệt hồ sơ này \(45\.000\.000 đ\), ngân sách của đơn vị chịu chi vượt 5\.000\.000 đ/)
  assert.deepEqual(traLoiTrang('Hồ sơ này giống những hồ sơ nào đã duyệt?', hoSo), {
    text: '1 hồ sơ đã duyệt gần giống hồ sơ này:\n• Bản quyền 2025 (40.000.000 đ)', ids: ['Request:a'] })
  assert.equal(traLoiTrang('Hồ sơ này giống những hồ sơ nào đã duyệt?', hoSo.slice(0, 2))!.text, 'Trang này chưa có hồ sơ gần giống để so.')
  assert.deepEqual(traLoiTrang('Các con số trên trang này tính thế nào?', hoSo.slice(0, 2)), {
    text: 'Ngân sách nếu duyệt: số đã duyệt trong năm, cộng các khoản đang chờ duyệt và hồ sơ này, so với hạn mức năm.', ids: ['trang:ngan-sach'] })

  const tq = [f('trang:so-lieu:ket-thuc', 'Thẻ số liệu', 'Hồ sơ kết thúc trong kỳ', 'Giá trị: 12', 'Cách tính: hồ sơ đã duyệt hoặc từ chối trong kỳ.'),
    f('trang:so-lieu:cho', 'Thẻ số liệu', 'Đang chờ', 'Giá trị: 3', 'Cách tính: hồ sơ còn chạy.')]
  assert.deepEqual(traLoiTrang('Con số Hồ sơ kết thúc tính thế nào?', tq), { text: 'Hồ sơ kết thúc trong kỳ: hồ sơ đã duyệt hoặc từ chối trong kỳ.', ids: ['trang:so-lieu:ket-thuc'] })
  assert.equal(traLoiTrang('Các con số tính thế nào?', tq)!.text, 'Cách tính các con số trên trang:\n• Hồ sơ kết thúc trong kỳ: hồ sơ đã duyệt hoặc từ chối trong kỳ.\n• Đang chờ: hồ sơ còn chạy.')
  for (const q of ['Hồ sơ này có rủi ro gì?', 'Ngân sách phòng Marketing còn bao nhiêu?']) assert.equal(traLoiTrang(q, hoSo), null, q)
})

test('"phòng mình" from someone who heads no unit asks which unit, for spending and for the budget', () => {
  assert.deepEqual(read('Năm nay phòng mình đã chi bao nhiêu?'), { hoiLai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } })
  assert.deepEqual(read('Ngân sách phòng mình còn bao nhiêu?'), { hoiLai: { cau: 'Bạn hỏi đơn vị nào?', can: 'don_vi' } })
  assert.deepEqual(hieuNhanh('Năm nay phòng mình đã chi bao nhiêu?', ONE_UNIT, OPTS)!.buoc, [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nam: 2026 }])
})

test('the fast path reads "tháng này", payments, a split "chi … bao nhiêu" and two units compared', () => {
  const now = { ...OPTS, thangNay: 1 }
  assert.deepEqual(plan('tháng này chi bao nhiêu', CAT, now), [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', thoi_gian: '2026-01' }])
  assert.deepEqual(plan('quý trước đã chi bao nhiêu', CAT, now), [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', thoi_gian: '2025-Q4' }])
  assert.equal(plan('tháng này chi bao nhiêu'), null, 'without today\'s month it is left to the model')
  assert.deepEqual(plan('nhà cung cấp nào được trả nhiều tiền nhất'), [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', nhom_theo: 'nha_cung_cap' }])
  assert.deepEqual(plan('chi cho quảng cáo năm nay bao nhiêu'), [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', loai_chi: 'quang-cao', nam: 2026 }])
  assert.deepEqual(plan('so sánh chi tiêu phòng Marketing và Kinh doanh'),
    [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', don_vi: 'mkt' }, { cong_cu: 'tong_hop', trang_thai: 'da-duyet', don_vi: 'kd' }])
  assert.equal(plan('Vì sao phòng Marketing và Kinh doanh hay bị trả lại?'), null, 'two units elsewhere stay unsure')
  assert.equal(plan('có bao nhiêu đề nghị bị trả lại'), null, '"trả" is not a payment there')
})

test('small talk is answered in code; anything more than a few polite words is not small talk', () => {
  assert.match(chaoHoi('xin chào')!, /^Chào bạn\. Mình là trợ lý/)
  assert.match(chaoHoi('bạn là ai')!, /^Mình là trợ lý/)
  assert.match(chaoHoi('bạn làm được gì')!, /soạn sẵn đề nghị/)
  assert.match(chaoHoi('cảm ơn nhé')!, /Không có gì/)
  for (const q of ['chào, ngân sách phòng Marketing còn bao nhiêu?', 'ai là người duyệt', 'cảm ơn, còn quý 2 thì sao']) assert.equal(chaoHoi(q), null, q)
  assert.deepEqual(huongDan('đề nghị của tôi đến đâu rồi')!.trang.map((p) => p.href), ['#/de-nghi'])
  assert.deepEqual(huongDan('duyệt hết các đơn dưới 5 triệu')!.trang.map((p) => p.href), ['#/viec'])
})

test('"đề nghị nào lớn nhất" is read as the largest by amount and answered from the rows', () => {
  assert.deepEqual(plan('đề nghị nào lớn nhất năm nay'), [{ cong_cu: 'tim_ho_so', sap_xep: 'so_tien', nam: 2026 }])
  assert.deepEqual(plan('hồ sơ nào nhiều tiền nhất của phòng Marketing'), [{ cong_cu: 'tim_ho_so', sap_xep: 'so_tien', don_vi: 'mkt' }])
  const f = (id: string, ten: string, tien: string, dv: string): DuongTatFact => ({ key: id, id, kind: 'Request', loai: 'Đề nghị', ten, chiTiet: [`Số tiền: ${tien}`, `Đơn vị: ${dv}`, 'Trạng thái: Đã duyệt'] })
  const out = vietTraLoi([{ cong_cu: 'tim_ho_so', sap_xep: 'so_tien' }], [{ facts: [f('a', 'Phần mềm thiết kế', '45.000.000 đ', 'Phòng Marketing'), f('b', 'Máy chủ', '28.000.000 đ', 'Phòng IT')] }])!
  assert.equal(out.text, 'Lớn nhất: Phần mềm thiết kế (45.000.000 đ, Phòng Marketing, đã duyệt). Tiếp theo:\n• Máy chủ (28.000.000 đ, Phòng IT, đã duyệt)')
  assert.deepEqual(out.trichDan, ['a', 'b'])
  assert.equal(vietTraLoi([{ cong_cu: 'tim_ho_so', tu_khoa: 'máy' }], [{ facts: [f('a', 'x', '1 đ', 'y')] }]), null, 'a word search is still the model\'s to write')
})

test('"phòng mình" of someone who heads no unit is the one unit they belong to; a headed unit comes first', () => {
  const withMember = (code: string, extra: Partial<HoiDapCatalogEntry> = {}): DuongTatCatalog => ({ lists: { ...CAT.lists, don_vi: new Map([...CAT.lists.don_vi].map(([c, e]) => [c, c === code ? { ...e, member: true, ...extra } : e])) } })
  assert.deepEqual(plan('Năm nay phòng mình đã chi bao nhiêu?', withMember('mkt')), [{ cong_cu: 'tong_hop', trang_thai: 'da-duyet', don_vi: 'mkt', nam: 2026 }])
  const two: DuongTatCatalog = { lists: { ...CAT.lists, don_vi: new Map([...CAT.lists.don_vi].map(([c, e]) => [c, ['mkt', 'kd'].includes(c) ? { ...e, member: true } : e])) } }
  assert.equal(plan('Năm nay phòng mình đã chi bao nhiêu?', two), null, 'two units: not plain')
  const headed: DuongTatCatalog = { lists: { ...two.lists, don_vi: new Map([...two.lists.don_vi].map(([c, e]) => [c, c === 'kho' ? { ...e, head: 'tp-kho' } : e])) } }
  assert.deepEqual(plan('Năm nay phòng mình đã chi bao nhiêu?', headed, { ...OPTS, roles: ['tp-kho'] })![0].don_vi, 'kho')
})

test('vietSoSanhDonVi binds per-unit amount, period, scope, basis and source; skips same-unit two-period comparisons', () => {
  // Different periods and mixed basis (partial vs Budget-confirmed 0 đ)
  const mixed = vietSoSanhDonVi([
    { dongSoSanh: [{ nhom: 'Phòng Marketing', maNhom: 'mkt', ky: 'quý 3/2026, theo ngày gửi', trangThai: 'đã duyệt', soDeNghi: 1, soTien: 900_000, phamViXem: 'mot-phan', xacNhanKhong: false, nguonIds: ['tong-hop:1:mkt'] }] },
    { dongSoSanh: [{ nhom: 'Phòng CSKH', maNhom: 'cskh', ky: 'năm 2026', trangThai: 'đã duyệt', soDeNghi: null, soTien: 0, phamViXem: 'mot-phan', xacNhanKhong: true, xacNhanBoi: 'budget', canCu: 'sổ ngân sách năm 2026, tính theo ngày quyết định', nguonIds: ['tong-hop:2:tat-ca', 'Budget:cskh:2026'] }] },
  ])
  assert.ok(mixed)
  assert.match(mixed.text, /^So sánh theo đơn vị \(lưu ý phạm vi xem khác nhau giữa các đơn vị\):/)
  assert.match(mixed.text, /• Phòng Marketing \(đã duyệt, quý 3\/2026, theo ngày gửi\): trong các hồ sơ bạn được xem, tổng là 900\.000 đ \(1 đề nghị\)\./)
  assert.match(mixed.text, /• Phòng CSKH \(đã duyệt, năm 2026\): đã duyệt 0 đ \(theo sổ ngân sách năm 2026, tính theo ngày quyết định\)\./)
  assert.deepEqual(mixed.trichDan, ['tong-hop:1:mkt', 'tong-hop:2:tat-ca', 'Budget:cskh:2026'])

  // Two periods of the SAME unit -> null (stays on normal period comparison)
  assert.equal(vietSoSanhDonVi([
    { dongSoSanh: [{ nhom: 'Phòng Marketing', maNhom: 'mkt', ky: 'quý 3/2026, theo ngày gửi', trangThai: 'đã duyệt', soDeNghi: 2, soTien: 2_000_000, phamViXem: 'mot-phan', nguonIds: ['tong-hop:1:mkt'] }] },
    { dongSoSanh: [{ nhom: 'Phòng Marketing', maNhom: 'mkt', ky: 'quý 2/2026, theo ngày gửi', trangThai: 'đã duyệt', soDeNghi: 1, soTien: 1_000_000, phamViXem: 'mot-phan', nguonIds: ['tong-hop:2:mkt'] }] },
  ]), null)

  // Fast-path plan & shared "theo phòng/theo đơn vị" intent separation for total-only vs unit comparison vs total+breakdown
  assert.deepEqual(plan('Tổng chi đã duyệt năm 2026 là bao nhiêu?'), [{ ...DA, nam: 2026 }])
  assert.deepEqual(plan('Tổng chi đã duyệt năm 2026 theo phòng là bao nhiêu?'), [{ ...DA, nhom_theo: 'don_vi', nam: 2026 }])
  assert.deepEqual(plan('Tổng chi đã duyệt năm 2026 theo đơn vị là bao nhiêu?'), [{ ...DA, nhom_theo: 'don_vi', nam: 2026 }])
  assert.deepEqual(plan('So sánh chi đã duyệt của Marketing và Kinh doanh năm 2026.'), [{ ...DA, don_vi: 'mkt', nam: 2026 }, { ...DA, don_vi: 'kd', nam: 2026 }])
  assert.deepEqual(plan('Tổng là bao nhiêu, chia theo từng phòng thế nào?'), [{ cong_cu: 'tong_hop', nhom_theo: 'don_vi' }])
  assert.equal(coChiaTheoDonVi('Tổng chi đã duyệt năm 2026 là bao nhiêu?'), false)
  assert.equal(coChiaTheoDonVi('Tổng chi đã duyệt năm 2026 theo phòng mình là bao nhiêu?'), false)
  assert.equal(coChiaTheoDonVi('Tổng chi đã duyệt năm 2026 theo phòng là bao nhiêu?'), true)
  assert.equal(coChiaTheoDonVi('Tổng chi đã duyệt năm 2026 theo đơn vị là bao nhiêu?'), true)
  assert.equal(coChiaTheoDonVi('Tổng chi đã duyệt năm 2026 theo phòng ban là bao nhiêu?'), true)
  assert.equal(kieuTongHopDonVi('Tổng chi đã duyệt năm 2026 là bao nhiêu?'), 'tong')
  assert.equal(kieuTongHopDonVi('Tổng chi đã duyệt năm 2026 theo phòng là bao nhiêu?'), 'tong-va-don-vi')
  assert.equal(kieuTongHopDonVi('Tổng chi đã duyệt năm 2026 theo đơn vị là bao nhiêu?'), 'tong-va-don-vi')
  assert.equal(kieuTongHopDonVi('Chi đã duyệt năm 2026 theo phòng là bao nhiêu?'), 'so-sanh')
  assert.equal(kieuTongHopDonVi('So sánh chi đã duyệt của Marketing và Kinh doanh năm 2026.'), 'so-sanh')
  assert.equal(kieuTongHopDonVi('Tổng là bao nhiêu, chia theo từng phòng thế nào?'), 'tong-va-don-vi')
})

test('a search, "where" or "how" about something is a question, never a new purchase', () => {
  for (const q of ['tìm lại đề nghị mua máy ảnh', 'đề nghị mua máy ảnh của tôi ở đâu', 'muốn mua máy ảnh thì làm sao']) assert.equal(laCauHoi(q), true, q)
  for (const q of ['Tôi muốn mua 2 màn hình 8 triệu', 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu']) assert.equal(laCauHoi(q), false, q)
  assert.deepEqual(timCuaToi('làm sao tìm lại đề nghị mua máy ảnh của tôi?'), ['mua', 'may', 'anh'])
  assert.deepEqual(timCuaToi('đề nghị của tôi đến đâu rồi'), [])
  for (const q of ['tìm hồ sơ quảng cáo năm nay', 'làm sao rút đề nghị của tôi', 'bao nhiêu đề nghị của tôi bị từ chối', 'việc của tôi']) assert.equal(timCuaToi(q), null, q)
  assert.deepEqual(huongDan('mua laptop thì làm sao')!.trang.map((p) => p.href), ['#/quy-trinh', '#/de-nghi'])
})

test('a reminder of a date is a register: a head gets the steps, others whom to ask; reminding an approver is another matter', () => {
  for (const q of ['nhắc ngày kiểm tra', 'nhắc tôi khi đến hạn bảo hành', 'Làm sao để được nhắc ngày kiểm tra bình chữa cháy?', 'lịch bảo trì', 'theo dõi tồn kho']) assert.equal(hoiNhacNgay(q), true, q)
  for (const q of ['nhắc người duyệt', 'nhắc hồ sơ quá hạn', 'nhắc trưởng phòng', 'kiểm tra ngân sách']) assert.equal(hoiNhacNgay(q), false, q)
  assert.deepEqual(huongDan('nhắc ngày kiểm tra', [], { truong: true })!.trang.map((p) => p.href), ['#/so-du-lieu'])
  const nv = huongDan('nhắc ngày kiểm tra', ['nhan-vien'], { donVi: 'Phòng Kho vận' })!
  assert.deepEqual([nv.trang, /trưởng Phòng Kho vận, hoặc Quản trị quy trình/.test(nv.text)], [[], true])
})

test('a question with no guide names only what this person can do', () => {
  const nv = huongDan('làm sao để in danh bạ', ['nhan-vien'])!.text
  assert.doesNotMatch(nv, /vai trò|thiết lập từ tệp|quy chế/)
  assert.match(nv, /hãy hỏi trưởng đơn vị của bạn/)
  assert.match(huongDan('làm sao để in danh bạ', ['quan-tri-he-thong'])!.text, /thêm người, vai trò/)
})

test('which supplier the most is bought from: by amount, from the completed requests, with the period and who sees the rest', () => {
  for (const q of ['Nhà cung cấp nào mình mua nhiều nhất?', 'mua hàng của nhà cung cấp nào nhiều nhất năm nay', 'nhà cung cấp nào được trả nhiều nhất', 'Nhà cung cấp nhận nhiều tiền nhất là ai?']) {
    assert.equal(hoiNhaCungCap(q), true, q)
    assert.equal(ketHoach(q, CAT, { yearNow: 2026 })?.[0]?.nhom_theo, 'nha_cung_cap', q)
  }
  // "Mua hàng" is what is done here, not the unit of that name; with "phòng" before it, it is the unit.
  const BUYERS = { lists: { ...CAT.lists, don_vi: list([['mh', 'Phòng Mua hàng'], ['kho', 'Phòng Kho vận']]) } }
  assert.equal(ketHoach('Công ty mua hàng của nhà cung cấp nào nhiều nhất', BUYERS, { yearNow: 2026 })![0]!.don_vi, undefined)
  assert.equal(ketHoach('Phòng Mua hàng mua của nhà cung cấp nào nhiều nhất', BUYERS, { yearNow: 2026 })![0]!.don_vi, 'mh')
  assert.equal(ketHoach('Kho vận mua của nhà cung cấp nào nhiều nhất', BUYERS, { yearNow: 2026 })![0]!.don_vi, 'kho')
  for (const q of ['nhà cung cấp nào được mua ít nhất', 'nhà cung cấp nào rẻ nhất']) assert.equal(ketHoach(q, CAT, { yearNow: 2026 }), null, q)
  assert.equal(ketHoach('mua hàng của nhà cung cấp nào nhiều nhất năm nay', CAT, { yearNow: 2026 })![0]!.nam, 2026)
  const f = (id: string, ten: string, n: number, tien: string) => ({ id, ten, chiTiet: [`Số đề nghị: ${n}`, `Tổng tiền: ${tien}`] })
  const plan = [{ cong_cu: 'tong_hop' as const, nhom_theo: 'nha_cung_cap' as const, nam: 2026 }]
  const out = vietTraLoi(plan, [{ count: 9, facts: [f('a', 'Tất cả', 9, '90.000.000 đ'), f('k', 'Không rõ', 4, '60.000.000 đ'), f('x', 'Công ty X', 3, '10.000.000 đ'), f('y', 'Công ty Y', 2, '20.000.000 đ')] }] as never)!
  assert.match(out.text, /năm 2026: Công ty Y: 20\.000\.000 đ, 2 đề nghị\. Tiếp theo:\n• Công ty X/)
  assert.match(out.text, /mà bạn được xem\.$/)
  assert.doesNotMatch(out.text, /Không rõ|dữ liệu tổ chức từ năm/)
  const all = f('a', 'Tất cả', 9, '90.000.000 đ')
  assert.match(vietTraLoi([{ ...plan[0]!, nam: undefined }], [{ count: 9, facts: [{ ...all, chiTiet: [...all.chiTiet, 'Có dữ liệu từ năm: 2024'] }, f('y', 'Công ty Y', 2, '20.000.000 đ')] }] as never)!.text,
    /từ trước đến nay: Công ty Y.*từ năm 2024, kể cả khoản chi cũ không gửi qua hệ thống, nên có thể nhiều hơn số trên trang Tổng quan\. Chỉ tính/)
  assert.deepEqual(out.trichDan, ['a', 'y', 'x'])
  assert.match(vietTraLoi(plan, [{ count: 0, facts: [{ id: 'a', ten: 'Tất cả', chiTiet: ['Trạng thái dữ liệu: Không có đề nghị nào'] }] }] as never)!.text, /chưa có đề nghị nào ghi nhà cung cấp\.$/)
})
