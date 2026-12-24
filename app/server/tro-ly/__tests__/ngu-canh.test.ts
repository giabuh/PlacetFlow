// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trangOf, factsHoSo, factsTongQuan, docTrang, CHO } from '../ngu-canh.ts'
import type { BulletinResponseLike, ImpactData } from '../types.ts'

const ID = '07a34093-dcfa-11f1-9bfd-4276d83d2a5f'
const TASK = { id: ID, name: 'Trưởng phòng duyệt', process: 'Đề nghị tạm ứng', initiator: 'nv.kho',
  details: [{ id: 'title', name: 'Mục đích tạm ứng', value: 'Sửa mái che' }, { id: 'soTien', name: 'Số tiền (đồng)', value: '5.200.000' }, { id: 'attachment', name: 'Tệp', value: 'a/b.pdf' }],
  ai: { verdict: 'hop-le', review: 'Trợ lý AI đã đọc nội dung và không thấy vấn đề.', by: 'ai' as const }, rule: { ok: true },
  linked: [{ name: 'cb', source: 'Hồ sơ nhân viên', department: 'Nhân sự', found: true, fields: [{ label: 'Họ tên', value: 'Bùi Văn Tài' }] },
    { name: 'dm', source: 'Định mức', department: 'Tài chính', found: false }] }
const IMPACT: ImpactData = { budget: { limit: 400e6, approved: 338_736_000, pending: 3_121_000, amount: 5_200_000, remaining: 52_943_000, runOut: '2026-12-31', yearEnd: '2026-12-31' },
  factors: [{ code: 'budget.usage', dimension: 'budget', level: 'trung-binh', text: 'Nếu duyệt, Ngân sách Kho vận 2026 đã dùng 86%.' },
    { code: 'precedent.insufficient', dimension: 'precedent', level: null, text: 'Chỉ có 2 đề nghị tương tự trong 12 tháng.' },
    { code: 'budget.runOut', dimension: 'budget', level: 'cao', text: 'Hết ngân sách vào khoảng 31/12/2026.' },
    { code: 'anomaly.sharedContact', dimension: 'anomaly', level: 'cao', text: 'Trùng số điện thoại với một nhân viên.' }],
  goiY: { ketLuan: 'Nên duyệt, nhưng xem lại ngân sách', muc: 'luu-y', chips: [{ ma: 'budget.usage', nhan: 'Ngân sách 86% sau khoản này' }, { ma: 'anomaly.sharedContact', nhan: 'Trùng liên hệ' }] } }
const SIMILAR = { search: 'semantic', items: [{ key: 'Request:pi:b6', label: 'Tạm ứng công tác phí', amount: 8e6, status: 'approved', statusLabel: 'Đã duyệt', submittedAt: '2026-10-16', similarity: 0.86 }] }

test('only the two pages, a task id and a known period are taken from the query', () => {
  assert.deepEqual(trangOf({ trang: 'ho-so', id: ID }), { loai: 'ho-so', id: ID })
  assert.deepEqual(trangOf({ trang: 'tong-quan', ky: 30 }), { loai: 'tong-quan', ky: 30 })
  assert.equal(trangOf({ trang: 'ho-so', id: '../admin' }), null)
  assert.equal(trangOf({ trang: 'tong-quan', ky: 45 }), null)
  assert.equal(trangOf({ trang: 'ban-sao', id: ID }), null)
  assert.equal(trangOf({ trang: ['ho-so'], id: ID }), null)
  assert.equal(trangOf(undefined), null)
})

test('a review task: the case, the suggestion, the budget, each factor, the similar requests, the rule, the data cards and the AI, each pointing at its element', () => {
  const facts = factsHoSo({ task: TASK, impact: IMPACT, similar: SIMILAR })
  const by = Object.fromEntries(facts.map((f) => [f.id, f]))
  assert.equal(by['trang:ho-so'].cho, 'case-details')
  assert.ok(by['trang:ho-so'].chiTiet.includes('Số tiền (đồng): 5.200.000'))
  assert.ok(!by['trang:ho-so'].chiTiet.some((l) => l.startsWith('Tệp')))
  assert.equal(by['trang:goi-y'].cho, 'goi-y-tro-ly')
  assert.ok(by['trang:ngan-sach'].chiTiet.includes('Còn lại: 52.943.000 đ'))
  assert.ok(by['trang:ngan-sach'].chiTiet.some((l) => l.startsWith('Cách tính:')))
  assert.equal(by['trang:ngan-sach'].cho, 'chuoi-budget.usage')
  assert.equal(by['trang:yeu-to:precedent.insufficient'].cho, 'mo-yeu-to-khac', 'no point of its own: under "Căn cứ chi tiết"')
  assert.equal(by['trang:yeu-to:budget.runOut'].cho, 'chuoi-budget.runOut')
  assert.equal(by['trang:yeu-to:anomaly.sharedContact'].cho, 'chuoi-anomaly.sharedContact')
  assert.ok(!by['trang:yeu-to:budget.usage'])
  assert.equal(by['Request:pi:b6'].cho, 'mo-gan-giong')
  assert.ok(by['Request:pi:b6'].chiTiet.includes('Giống: 86%'))
  assert.equal(by['trang:luat'].ten, 'Đạt')
  assert.equal(by['trang:doi-chieu:cb'].cho, 'doi-chieu-cb')
  assert.equal(by['trang:doi-chieu:dm'].ten, 'Không tìm thấy')
  assert.deepEqual([by['trang:ai'].loai, by['trang:ai'].ten], ['Nhận xét của trợ lý AI', 'Không thấy vấn đề'])
  const ruled = factsHoSo({ task: { ...TASK, ai: { verdict: 'hop-le', review: 'Đủ điều kiện theo quy tắc của quy trình.', by: 'luat' } } })
  assert.ok(!ruled.some((f) => /AI/.test(JSON.stringify(f))), 'without a model nothing is said of one')
  assert.ok(facts.every((f) => f.key && f.id && f.loai && typeof f.ten === 'string' && Array.isArray(f.chiTiet) && f.chiTiet.every((l) => typeof l === 'string')))
})

test('without a suggestion the facts point at the same places', () => {
  const { goiY, ...noSuggestion } = IMPACT
  const by = Object.fromEntries(factsHoSo({ task: TASK, impact: noSuggestion, similar: SIMILAR }).map((f) => [f.id, f]))
  assert.equal(by['trang:ngan-sach'].cho, 'chuoi-budget.usage')
  assert.equal(by['trang:yeu-to:precedent.insufficient'].cho, 'mo-yeu-to-khac')
  assert.equal(by['Request:pi:b6'].cho, 'mo-gan-giong')
})

test('without an impact or with a keyword-only similar list, those facts are left out (the screen does not show them either)', () => {
  const facts = factsHoSo({ task: { ...TASK, rule: null, ai: null, linked: [] }, impact: null, similar: { ...SIMILAR, search: 'keyword' } })
  assert.deepEqual(facts.map((f) => f.id), ['trang:ho-so'])
})

test('Tổng quan: the figures with how they are computed, the quotas, the processes with their approval rate, the chart, the bulletin', () => {
  const overview = { days: 30, view: 'leader',
    cards: [{ id: 'finished', label: 'Hồ sơ kết thúc trong kỳ', value: 48, trend: { prev: 0 } }],
    explain: { finished: 'Số hồ sơ … kết thúc trong kỳ.', 'quota.used': 'Tổng tiền các phiếu phê duyệt …', 'process.avgHours': 'Trung bình số giờ …' },
    quotas: [{ code: 'mkt', unit: 'Phòng Marketing', used: 556_562_000, limit: 600e6, left: 43_438_000 }],
    table: [{ key: 'mua-sam', name: 'Đề nghị mua sắm', running: 3, overdue: 1, completed: 20, approved: 18, rejected: 4, approvalRate: 82, avgHours: 15, avgHoursBefore: null, aiWarnRate: 40 }],
    chart: { kind: 'lines', labels: ['2026-11-09', '2026-11-10'], series: [{ id: 'incoming', label: 'Hồ sơ đến', values: [2, 1] }, { id: 'finished', label: 'Kết thúc', values: [1, 1] }] } }
  const banTin: BulletinResponseLike = { the: [{ key: 'budgetRunOut:mkt:2026', muc: 'chan', so: 14, nhanSo: 'ngày nữa hết ngân sách', ketLuan: 'Phòng Marketing hết ngân sách trước cuối năm', chiTiet: 'Với tốc độ chi …' }] }
  const by = Object.fromEntries(factsTongQuan({ overview, banTin, ky: 30 }).map((f) => [f.id, f]))
  assert.deepEqual(by['trang:so-lieu:finished'].chiTiet, ['Giá trị: 48', 'Kỳ trước: 0', 'Kỳ: 30 ngày', 'Cách tính: Số hồ sơ … kết thúc trong kỳ.'])
  assert.equal(by['trang:so-lieu:finished'].cho, 'so-lieu-finished')
  assert.ok(by['trang:dinh-muc:mkt'].chiTiet.includes('Còn lại: 43.438.000 đ'))
  assert.equal(by['trang:dinh-muc:mkt'].cho, 'dinh-muc-mkt')
  for (const s of ['Hoàn thành trong kỳ: 20', 'Trong đó đã duyệt: 18', 'Tỷ lệ duyệt: 82%']) assert.ok(by['trang:quy-trinh:mua-sam'].chiTiet.includes(s), s)
  assert.equal(by['trang:quy-trinh:mua-sam'].cho, 'quy-trinh-mua-sam')
  assert.deepEqual(by['trang:luu-luong'].chiTiet, ['Hồ sơ đến: 3', 'Kết thúc: 2'])
  assert.equal(by['trang:the:budgetRunOut:mkt:2026'].cho, 'the-budgetRunOut:mkt:2026')
})

test('Tổng quan quotas carry used % and run-out status from ekg_ngan_sach, sorted soonest run-out first', async () => {
  const overview = { days: 30, view: 'leader', explain: { 'quota.used': 'Tổng tiền các phiếu phê duyệt …' },
    quotas: [
      { code: 'kho', unit: 'Phòng Kho vận', used: 311_336_000, limit: 400e6, left: 88_664_000 },
      { code: 'cskh', unit: 'Phòng CSKH', used: 0, limit: 150e6, left: 150e6 },
      { code: 'mkt', unit: 'Phòng Marketing', used: 524_962_000, limit: 600e6, left: 75_038_000 },
    ] }
  const nganSach = [
    { don_vi: 'kho', ti_le_da_dung: 77, so_ngay_den_khi_can: 122, can_truoc_cuoi_nam: false },
    { don_vi: 'cskh', ti_le_da_dung: 0, so_ngay_den_khi_can: -1, can_truoc_cuoi_nam: false },
    { don_vi: 'mkt', ti_le_da_dung: 87, so_ngay_den_khi_can: 29, can_truoc_cuoi_nam: true },
  ]
  const facts = factsTongQuan({ overview, banTin: null, nganSach, ky: 30, today: '2026-11-11' })
  assert.deepEqual(facts.map((f) => f.id), ['trang:dinh-muc:mkt', 'trang:dinh-muc:kho', 'trang:dinh-muc:cskh'])
  assert.ok(facts[0].chiTiet.includes('Tỷ lệ hạn mức: đã duyệt 87% hạn mức; còn lại 75.038.000 đ (13% hạn mức, chỉ tính khoản đã duyệt)'))
  assert.ok(facts[0].chiTiet.includes('Dự kiến hết: tính theo khoản đã duyệt còn khoảng 29 ngày thì hết (khoảng 10/12/2026), hết trước cuối năm'))
  assert.ok(facts[1].chiTiet.includes('Tỷ lệ hạn mức: đã duyệt 77% hạn mức; còn lại 88.664.000 đ (23% hạn mức, chỉ tính khoản đã duyệt)'))
  assert.ok(facts[1].chiTiet.includes('Dự kiến hết: tính theo khoản đã duyệt còn khoảng 122 ngày thì hết, không hết trước cuối năm'))
  assert.ok(facts[2].chiTiet.includes('Tỷ lệ hạn mức: đã duyệt 0% hạn mức; còn lại 150.000.000 đ (100% hạn mức, chỉ tính khoản đã duyệt)'))
  assert.ok(facts[2].chiTiet.includes('Dự kiến hết: chưa phát sinh chi gần đây, không hết trước cuối năm'))

  let reads = 0
  const getLeader = async (p: string) => (p.startsWith('/api/overview') ? overview : null)
  const p = await docTrang({ loai: 'tong-quan', ky: 30 }, getLeader, { docNganSach: async () => { reads++; return nganSach }, today: '2026-11-11' })
  assert.equal(reads, 1)
  assert.equal(p!.facts[0].id, 'trang:dinh-muc:mkt')
  await docTrang({ loai: 'tong-quan', ky: 30 }, async (x) => (x.startsWith('/api/overview') ? { days: 30, quotas: null } : null),
    { docNganSach: async () => { reads++; return nganSach } })
  assert.equal(reads, 1, 'non-leader overview has no quotas, so ekg_ngan_sach is not read')
})

test('docTrang reads the page through the given reader (with gon=1 to skip unused AI summaries) and says what is being viewed; a missing page is null', async () => {
  const seen: string[] = []
  const get = async (path: string) => {
    seen.push(path)
    return path.endsWith('/impact?gon=1') ? IMPACT : path.endsWith('/tuong-tu') ? SIMILAR : path.startsWith('/api/tasks/') ? TASK : null
  }
  const p = await docTrang({ loai: 'ho-so', id: ID }, get)
  assert.match(p!.moTa, /Sửa mái che/)
  assert.deepEqual(seen, [`/api/tasks/${ID}`, `/api/tasks/${ID}/impact?gon=1`, `/api/tasks/${ID}/tuong-tu`])
  const seenTq: string[] = []
  const getTq = async (path: string) => {
    seenTq.push(path)
    return path.startsWith('/api/overview') ? { days: 7, quotas: [] } : { the: [] }
  }
  await docTrang({ loai: 'tong-quan', ky: 7 }, getTq)
  assert.deepEqual(seenTq, ['/api/overview?days=7', '/api/ban-tin?gon=1'])
  assert.equal(await docTrang({ loai: 'ho-so', id: ID }, async () => null), null)
  assert.equal(await docTrang({ loai: 'tong-quan', ky: 7 }, async () => null), null)
  assert.equal(CHO.the('x'), 'the-x')
})

test('the inbox is a page; the previous turn is taken only when well formed and short', async () => {
  const { truocOf } = await import('../ngu-canh.ts')
  assert.deepEqual(trangOf({ trang: 'hop-viec' }), { loai: 'hop-viec' })
  const ok = { cau: 'a', traLoi: 'b', hoiLai: { cau: 'c', can: 'don_vi' } }
  assert.deepEqual(truocOf({ truoc: ok }), ok)
  assert.deepEqual(truocOf({ truoc: { cau: 'a', traLoi: 'b', x: 1 } }), { cau: 'a', traLoi: 'b' })
  for (const bad of ['{', null, { cau: 1, traLoi: 'b' }, { cau: 'a', traLoi: 'b'.repeat(800) }, { cau: 'a', traLoi: 'b', hoiLai: null }, { cau: 'a', traLoi: 'b', hoiLai: { cau: 'c', can: 'la' } }, ['x']])
    assert.equal(truocOf({ truoc: bad }), null)
  assert.equal(truocOf({}), null)
})
