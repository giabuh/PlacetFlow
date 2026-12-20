// SPDX-License-Identifier: Apache-2.0
// Capability catalog, intent recognition, permission filtering, and quick-approval condition answers (Chặng 1).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DANH_MUC, DIEU_KIEN_DUYET_NHANH, nhanKhaNang, traLoiKhaNang } from '../kha-nang.ts'
import type { KhaNangNut, PageRef, PhanTichKhaNang } from '../types.ts'

const H: PageRef = { loai: 'hop-viec' }
const S: PageRef = { loai: 'ho-so', id: '00000000-0000-0000-0000-000000000000' }
const Q: PageRef = { loai: 'tong-quan', ky: 30 }

const FULL_HEAD = { coGui: true, coDuyet: true, coNhac: true, coGiaoTam: false, chatBat: true }
const SENDER_ONLY = { coGui: true, coDuyet: false, coNhac: false, coGiaoTam: false, chatBat: true }
const LEADER = { coGui: true, coDuyet: true, coNhac: true, coGiaoTam: true, chatBat: true }

test('shared catalog holds stable ids and single-sentence descriptions', () => {
  assert.ok(DANH_MUC.length >= 9)
  const ids = DANH_MUC.map((c) => c.id)
  assert.equal(new Set(ids).size, ids.length, 'stable unique ids')
  assert.equal(DIEU_KIEN_DUYET_NHANH.length, 4)
})

test('general "Bạn làm được gì?" returns top 3 ranked by page + permission and exposes full catalog via macDinh', () => {
  for (const q of ['Bạn làm được gì?', 'ban lam duoc gi', 'Trợ lý giúp được những việc gì?']) {
    const k = nhanKhaNang(q, H)
    assert.deepEqual(k, { loai: 'tong-quat' }, q)
  }
  const head = traLoiKhaNang(nhanKhaNang('Bạn làm được gì?', H)!, { quyen: FULL_HEAD, trang: H })
  assert.equal(head.khaNang!.loai, 'tong-quat')
  assert.equal(head.khaNang!.macDinh, 3)
  assert.ok(head.khaNang!.muc!.length > 3, 'has more items behind Xem thêm N chức năng')
  assert.ok(!head.khaNang!.muc!.some((m) => m.id === 'giao-tam'), 'hides leader-only giao-tam from unit head')
  assert.deepEqual(head.khaNang!.muc!.slice(0, 3).map((m) => m.id), ['duyet-nhanh', 'xep-viec', 'soan-de-nghi'])

  const sender = traLoiKhaNang(nhanKhaNang('Bạn làm được gì?', null)!, { quyen: SENDER_ONLY, trang: null })
  assert.equal(sender.khaNang!.macDinh, 3)
  assert.ok(!sender.khaNang!.muc!.some((m) => ['duyet-nhanh', 'xep-viec', 'soan-y-kien', 'nhac', 'giao-tam'].includes(m.id)), 'hides reviewer/leader actions from sender-only account')
  assert.equal(sender.khaNang!.muc![0].id, 'soan-de-nghi')
})

test('exact screenshot sentence splits reviewer+sender vs sender-only cleanly with approved wording and buttons', () => {
  const q = 'Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?'
  const p = nhanKhaNang(q, H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null
  assert.equal(p?.loai, 'chi-dinh')
  assert.deepEqual(p!.muc, ['duyet-nhanh', 'soan-de-nghi'])

  const both = traLoiKhaNang(p!, { quyen: FULL_HEAD, trang: H })
  assert.deepEqual(both.khaNang!.muc!.map((m) => m.id), ['duyet-nhanh', 'soan-de-nghi'])
  assert.equal(both.khaNang!.gioiHan!.length, 0)
  const [duyet, soan] = both.khaNang!.muc!
  assert.equal(duyet.ten, 'Duyệt nhanh')
  assert.equal(duyet.moTa, 'Tôi lọc hồ sơ trong Hộp việc để anh/chị xem và chọn trước khi xác nhận.')
  assert.deepEqual(duyet.nut.map((b) => b.nhan), ['Xem danh sách duyệt nhanh', 'Xem điều kiện'])
  assert.doesNotMatch(JSON.stringify(duyet), /không duyệt hồ sơ lẻ|AI thẩm định/i)

  assert.equal(soan.ten, 'Soạn đề nghị')
  assert.equal(soan.moTa, 'Anh/chị mô tả nhu cầu, tôi điền bản nháp để anh/chị kiểm tra rồi gửi.')
  assert.deepEqual(soan.nut.map((b) => b.nhan), ['Soạn đề nghị'])
  assert.equal(soan.nut[0].loai, 'soan')
  assert.equal((soan.nut[0] as Extract<KhaNangNut, { loai: 'soan' }>).loiHoi, 'Anh/chị muốn đề nghị việc gì? Có thể nêu món cần mua hoặc dịch vụ và số tiền dự kiến, nếu biết.')
  assert.equal((soan.nut[0] as Extract<KhaNangNut, { loai: 'soan' }>).goiY, 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu')
  assert.doesNotMatch(`${soan.moTa} ${soan.dieuKien ?? ''}`, /ngân sách|tiền lệ/i, 'budget/precedent stays in Kiểm tra trước khi chi only')

  const senderOnly = traLoiKhaNang(p!, { quyen: SENDER_ONLY, trang: H })
  assert.deepEqual(senderOnly.khaNang!.muc!.map((m) => m.id), ['soan-de-nghi'])
  assert.equal(senderOnly.khaNang!.gioiHan!.length, 1)
  assert.equal(senderOnly.khaNang!.gioiHan![0].id, 'duyet-nhanh')
  assert.doesNotMatch(JSON.stringify(senderOnly.khaNang!.muc), /Xem danh sách duyệt nhanh/)
  // Preserves exact asked order (duyet-nhanh limitation BEFORE soan-de-nghi) and concise intro sentence
  assert.deepEqual(senderOnly.khaNang!.danhSach!.map((x) => [x.id, x.duocDung]), [['duyet-nhanh', false], ['soan-de-nghi', true]])
  assert.equal(senderOnly.answer.text, 'Anh/chị có thể soạn đề nghị. Quyền duyệt phụ thuộc vào nhóm được giao.')

  // Short phrasing "Bạn giúp tôi duyệt và tạo đề nghị được không?" + reversed order
  const shortAsk = nhanKhaNang('Bạn giúp tôi duyệt và tạo đề nghị được không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null
  assert.deepEqual(shortAsk?.muc, ['duyet-nhanh', 'soan-de-nghi'])
  const revAsk = traLoiKhaNang(nhanKhaNang('Bạn giúp tôi tạo đề nghị và duyệt đề nghị được không?', H)!, { quyen: SENDER_ONLY, trang: H })
  assert.deepEqual(revAsk.khaNang!.danhSach!.map((x) => [x.id, x.duocDung]), [['soan-de-nghi', true], ['duyet-nhanh', false]])
})

test('targeted combinations: 1, 2 (other pair), 3 items, reordered, duplicated, unaccented, negation, unsupported, unauthorized, missing context', () => {
  // 1 function
  assert.deepEqual((nhanKhaNang('Bạn có soạn đề nghị được không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null)?.muc, ['soan-de-nghi'])
  // 2 functions (other pair)
  assert.deepEqual((nhanKhaNang('Bạn giúp tôi xếp việc và nhắc người duyệt được không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null)?.muc, ['xep-viec', 'nhac'])
  // 3 functions + unaccented
  assert.deepEqual((nhanKhaNang('ban co the giup toi lap phieu, tra ngan sach va duyet nhanh duoc khong?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null)?.muc, ['soan-de-nghi', 'tra-du-lieu', 'duyet-nhanh'])
  // reordered
  assert.deepEqual((nhanKhaNang('Bạn có thể tạo đề nghị và duyệt đề nghị giúp tôi không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null)?.muc, ['soan-de-nghi', 'duyet-nhanh'])
  // duplicated -> deduped preserving first mention order
  assert.deepEqual((nhanKhaNang('Bạn có thể tạo đề nghị, duyệt đề nghị và soạn đơn giúp tôi được không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null)?.muc, ['soan-de-nghi', 'duyet-nhanh'])
  // negation: "Chỉ soạn đề nghị, không duyệt" -> only soan-de-nghi
  const neg = nhanKhaNang('Chỉ soạn đề nghị, không duyệt', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null
  assert.equal(neg?.loai, 'chi-dinh')
  assert.deepEqual(neg!.muc, ['soan-de-nghi'])
  const negOut = traLoiKhaNang(neg!, { quyen: FULL_HEAD, trang: H })
  assert.deepEqual(negOut.khaNang!.muc!.map((m) => m.id), ['soan-de-nghi'])
  assert.equal(negOut.khaNang!.gioiHan!.length, 0)

  // mixed supported + unsupported
  const mixUnsup = nhanKhaNang('Bạn có thể tạo đề nghị và rút đề nghị đã gửi được không?', H) as Extract<PhanTichKhaNang, { loai: 'chi-dinh' }> | null
  assert.equal(mixUnsup?.loai, 'chi-dinh')
  assert.deepEqual(mixUnsup!.muc, ['soan-de-nghi'])
  assert.ok(mixUnsup!.ngoai.length >= 1)
  const unsupOut = traLoiKhaNang(mixUnsup!, { quyen: FULL_HEAD, trang: H })
  assert.deepEqual(unsupOut.khaNang!.muc!.map((m) => m.id), ['soan-de-nghi'])
  assert.ok(unsupOut.khaNang!.gioiHan!.some((g) => /rút|hủy/i.test(`${g.ten} ${g.lyDo}`)))

  // mixed supported + unauthorized (giao-tam asked first by non-leader) preserves asked order and avoids long verbose intro
  const mixUnauth = traLoiKhaNang(nhanKhaNang('Bạn có thể giao tạm hồ sơ và tạo đề nghị được không?', Q)!, { quyen: FULL_HEAD, trang: Q })
  assert.deepEqual(mixUnauth.khaNang!.muc!.map((m) => m.id), ['soan-de-nghi'])
  assert.equal(mixUnauth.khaNang!.gioiHan![0].id, 'giao-tam')
  assert.deepEqual(mixUnauth.khaNang!.danhSach!.map((x) => [x.id, x.duocDung]), [['giao-tam', false], ['soan-de-nghi', true]])
  assert.equal(mixUnauth.answer.text, '')
  const leaderGiao = traLoiKhaNang(nhanKhaNang('Bạn có thể giao tạm hồ sơ được không?', Q)!, { quyen: LEADER, trang: Q })
  assert.deepEqual(leaderGiao.khaNang!.muc!.map((m) => m.id), ['giao-tam'])

  // missing page context for soan-y-kien on hop-viec -> explains opening a task first, no action button
  const missCtx = traLoiKhaNang(nhanKhaNang('Bạn có thể soạn ý kiến trả lại được không?', H)!, { quyen: FULL_HEAD, trang: H })
  assert.equal(missCtx.khaNang!.muc![0].id, 'soan-y-kien')
  assert.match(missCtx.khaNang!.muc![0].dieuKien, /mở một hồ sơ/i)
  assert.equal(missCtx.khaNang!.muc![0].nut.length, 0)
  const onTask = traLoiKhaNang(nhanKhaNang('Bạn có thể soạn ý kiến trả lại được không?', S)!, { quyen: FULL_HEAD, trang: S })
  assert.ok(onTask.khaNang!.muc![0].nut.length > 0)

  // ambiguous capability question asks back briefly
  const amb = nhanKhaNang('Bạn có thể giúp tôi xử lý việc này được không?', H)
  assert.equal(amb?.loai, 'mo-ho')
  const ambOut = traLoiKhaNang(amb!, { quyen: FULL_HEAD, trang: H })
  assert.ok(ambOut.goiY?.length! >= 2)
})

test('"Khi nào hồ sơ được duyệt nhanh?" returns exact ordered general conditions even on empty inbox and respects review permission', () => {
  for (const q of ['Khi nào hồ sơ được duyệt nhanh?', 'khi nao duoc duyet nhanh', 'Điều kiện duyệt nhanh là gì?']) {
    assert.deepEqual(nhanKhaNang(q, H), { loai: 'dieu-kien-duyet-nhanh' }, q)
  }
  const rev = traLoiKhaNang({ loai: 'dieu-kien-duyet-nhanh' }, { quyen: FULL_HEAD, trang: H })
  assert.equal(rev.khaNang!.loai, 'dieu-kien-duyet-nhanh')
  assert.equal(rev.khaNang!.dieuKien!.length, 4)
  assert.match(rev.khaNang!.dieuKien![0], /bước duyệt/i)
  assert.match(rev.khaNang!.dieuKien![0], /xác nhận liên thông/i)
  assert.match(rev.khaNang!.dieuKien![1], /AI sàng lọc: Hợp lệ/)
  assert.match(rev.khaNang!.dieuKien![1], /Cao\/Nghiêm trọng/)
  assert.match(rev.khaNang!.dieuKien![2], /nhỏ hơn 0/)
  assert.match(rev.khaNang!.dieuKien![2], /đúng 0/)
  assert.match(rev.khaNang!.dieuKien![2], /thiếu số liệu/i)
  assert.match(rev.khaNang!.dieuKien![3], /Máy chủ kiểm lại/i)
  assert.deepEqual(rev.khaNang!.nut!.map((b) => b.nhan), ['Xem danh sách duyệt nhanh'])

  const sender = traLoiKhaNang({ loai: 'dieu-kien-duyet-nhanh' }, { quyen: SENDER_ONLY, trang: H })
  assert.equal(sender.khaNang!.dieuKien!.length, 4)
  assert.deepEqual(sender.khaNang!.nut, [], 'sender-only sees conditions but no quick-approval button')

  // Off action pages (trang === null), reviewer buttons navigate cleanly to Hộp việc instead of sending a dead command.
  const offPage = traLoiKhaNang({ loai: 'dieu-kien-duyet-nhanh' }, { quyen: FULL_HEAD, trang: null })
  assert.deepEqual(offPage.khaNang!.nut, [{ nhan: 'Mở Hộp việc', loai: 'mo-trang', trang: 'tasks' }])
})

test('real data queries, specific-task questions, drafting requests and approval commands return null (stay on existing flows)', () => {
  const stay: Array<[string, PageRef]> = [
    ['Ngân sách phòng mình còn bao nhiêu?', H],
    ['Năm nay Phòng Marketing đã chi bao nhiêu?', Q],
    ['Vì sao đề nghị mua sắm hay bị trả lại?', Q],
    ['Việc nào duyệt nhanh được?', H],
    ['Có hồ sơ nào duyệt nhanh được không?', H],
    ['Hồ sơ này có duyệt nhanh được không?', S],
    ['Hồ sơ này có vượt ngân sách không?', S],
    ['Việc này có duyệt nhanh được không?', S],
    ['Việc này có vượt ngân sách không?', S],
    ['duyệt giúp mấy hồ sơ hợp lệ được không', H],
    ['duyệt giúp các hồ sơ hợp lệ dưới 5 triệu được không?', H],
    ['duyệt giúp các hồ sơ hợp lệ', H],
    ['Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', H],
    ['Mua 5 laptop khoảng 80 triệu được không?', H],
    ['Soạn đề nghị mua 2 máy in 10 triệu cho Marketing', H],
    ['hôm nay tôi nên duyệt gì trước?', H],
    ['trả lại, thiếu báo giá', S],
    ['nhắc người duyệt các hồ sơ kẹt', Q],
    ['giao tạm hồ sơ kẹt cho Hà vì trưởng phòng đi công tác', Q],
    ['xin chào', H],
  ]
  for (const [q, trang] of stay) {
    assert.equal(nhanKhaNang(q, trang), null, `must not hijack: ${q}`)
  }
})

test('Spec 4.7 limits: general card and targeted queries include the 2 customer-channel limits', () => {
  const head = traLoiKhaNang(nhanKhaNang('Bạn làm được gì?', H)!, { quyen: FULL_HEAD, trang: H })
  const limits = head.khaNang!.gioiHan ?? []
  assert.ok(limits.some((g) => g.ten === 'Tự nhắn khách thay tư vấn viên' && /gợi ý|bấm gửi/i.test(g.lyDo)))
  assert.ok(limits.some((g) => g.ten === 'Xem hội thoại của khách ngoài nhóm được giao' && /nhóm/i.test(g.lyDo)))

  const askMsg = nhanKhaNang('Bạn có thể tự nhắn khách thay tư vấn viên được không?', H)
  assert.equal(askMsg?.loai, 'chi-dinh')
  const msgOut = traLoiKhaNang(askMsg!, { quyen: FULL_HEAD, trang: H })
  assert.ok(msgOut.khaNang!.gioiHan!.some((g) => g.ten === 'Tự nhắn khách thay tư vấn viên'))

  const askView = nhanKhaNang('Bạn có thể xem hội thoại của khách ngoài nhóm được giao không?', H)
  assert.equal(askView?.loai, 'chi-dinh')
  const viewOut = traLoiKhaNang(askView!, { quyen: FULL_HEAD, trang: H })
  assert.ok(viewOut.khaNang!.gioiHan!.some((g) => g.ten === 'Xem hội thoại của khách ngoài nhóm được giao'))
})
