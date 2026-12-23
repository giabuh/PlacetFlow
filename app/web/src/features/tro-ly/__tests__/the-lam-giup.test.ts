// SPDX-License-Identifier: Apache-2.0
// The card of a prepared action: nothing is called before the press; the press calls what the card names; the outcome is said.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH } from '../../../core/run.ts'
import { dien, sapXep, type ActionCardLike, type ActionOutcome, type NhacFeedbackItem } from '../lam-giup.ts'

type FakeNode = { text: string; children: FakeNode[]; props: Record<string, unknown> }
type MountedPage = Omit<Awaited<ReturnType<typeof mountSfc>>, 'find' | 'el'> & {
  el: (id: string) => FakeNode | null
  find: (test: (p: Record<string, unknown>) => unknown) => FakeNode | null
}

const troLy = { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ' }
const DUYET: ActionCardLike = { viec: 'duyet-nhanh', tieuDe: 'Duyệt nhanh 2 hồ sơ hợp lệ', troLy, tong: 6.5e6,
  muc: [{ id: 'a', dong: 'Mua mực in · nv.mkt · 2.000.000 đ', lyDo: 'Hợp lệ, tác động Thấp', chon: true, href: '#/viec/a', soTien: 2e6 },
    { id: 'f', dong: 'Tạm ứng · nv.kd · 4.500.000 đ', lyDo: 'Hợp lệ, tác động Trung bình', chon: true, href: '#/viec/f', soTien: 4.5e6 }],
  boQua: [{ id: 'c', dong: 'Quảng cáo Tết · 3.000.000 đ', lyDo: 'Tác động Cao, hãy xem riêng' }],
  xacNhan: { nhan: 'Duyệt 2 hồ sơ (tổng 6.500.000 đ)', cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } } }

function setup(h: ActionCardLike, extra: { reply?: unknown; props?: Record<string, unknown> } = {}) {
  const calls: { path: string; body: unknown }[] = []
  const done: ActionOutcome[] = []
  const went: unknown[][] = []
  const callApi = async (path: string, opts: { body?: unknown }) => { calls.push({ path, body: opts.body }); return extra.reply ?? { done: ['f'], skipped: [] } }
  return { calls, done, went, mount: () => mountSfc('features/tro-ly/TheLamGiup.vue', { h, callApi, onXong: (k: ActionOutcome) => done.push(k), ...extra.props,
    provide: { [NAVIGATE]: (...a: unknown[]) => went.push(a), [REFRESH]: async () => {} } } as Parameters<typeof mountSfc>[1]) as Promise<MountedPage> }
}

test('a quick approval: rows with why, the left-out ones, nothing called before the press, the unticked row left out', async () => {
  const s = setup(DUYET)
  const page = await s.mount()
  assert.match(page.text, /Mua mực in/)
  assert.match(page.text, /Để lại 1 hồ sơ/)
  assert.match(page.text, /Duyệt 2 hồ sơ \(tổng 6\.500\.000 đ\)/)
  assert.deepEqual(s.calls, [])
  await page.change('chon-a', false)
  assert.match(page.text, /Duyệt 1 hồ sơ \(tổng 4\.500\.000 đ\)/)
  await page.click('xac-nhan-lam-giup')
  assert.deepEqual(s.calls, [{ path: '/tasks/batch', body: { values: { decision: 'duyet' }, ids: ['f'], troLy } }])
  assert.equal(s.done.length, 1)
  assert.equal(s.done[0].trangThai, 'het')
  assert.equal(s.done[0].daDuyet, 1)
  assert.equal(s.done[0].daChon, 1)
  assert.equal(s.done[0].text, 'Đã duyệt 1/1 hồ sơ.')
})

test('three quick-approval outcome states (all / partial / zero), stale link hidden on closed task, lost response, and neutral legacy text-only card', async () => {
  const hasClass = (page: MountedPage, cls: string) => Boolean(page.find((p) => String(p.class ?? '').includes(cls)))
  // The card's heading has a tick of its own; the outcome line adds a second one only when all went through.
  const ticked = (page: MountedPage) => { let n = 0; page.find((p) => { if (p['data-icon'] === 'check') n++; return false }); return n === 2 }
  const hasHref = (page: MountedPage, href: string) => Boolean(page.find((p) => p.href === href))

  // 1) All approved (structured) -> green tick "Đã duyệt 2/2 hồ sơ." and no confirm button
  const all = await setup(DUYET, { props: { ketQua: { loai: 'duyet-nhanh', trangThai: 'het', daDuyet: 2, daChon: 2, doneIds: ['a', 'f'], boQuaChiTiet: [], text: 'Đã duyệt 2/2 hồ sơ.' } } }).mount()
  assert.match(all.text, /Đã duyệt 2\/2 hồ sơ\./)
  assert.equal(ticked(all), true)
  assert.equal(hasClass(all, 'bg-green-tint'), true)
  assert.equal(all.el('xac-nhan-lam-giup'), null)

  // 2) Partial (1/2, second task already handled by someone else) -> amber (no green tick), shows name + reason, hides stale link, guides "Làm mới Việc cần làm"
  const partial = setup(DUYET, { reply: { done: ['a'], skipped: [{ id: 'f', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt', closed: true }] } })
  const pPage = await partial.mount()
  await pPage.click('xac-nhan-lam-giup')
  assert.equal(partial.done[0].trangThai, 'mot-phan')
  assert.equal(partial.done[0].daDuyet, 1)
  assert.equal(partial.done[0].daChon, 2)
  assert.equal(partial.done[0].text, 'Đã duyệt 1/2 hồ sơ.')
  assert.equal(partial.done[0].canLamMoi, true)
  assert.equal(partial.done[0].boQuaChiTiet![0].daXuLy, true)
  assert.equal(partial.done[0].boQuaChiTiet![0].href, null)
  // Re-mount with persisted structured ketQua (simulating close & reopen chat)
  const reopenedPartial = await setup(DUYET, { props: { ketQua: partial.done[0] } }).mount()
  assert.match(reopenedPartial.text, /Đã duyệt 1\/2 hồ sơ\./)
  assert.match(reopenedPartial.text, /Tạm ứng/)
  assert.match(reopenedPartial.text, /Việc này đã được xử lý/)
  assert.match(reopenedPartial.text, /Làm mới Việc cần làm/)
  assert.equal(hasClass(reopenedPartial, 'bg-amber-tint'), true)
  assert.equal(hasClass(reopenedPartial, 'bg-green-tint'), false)
  assert.equal(ticked(reopenedPartial), false)
  assert.equal(hasHref(reopenedPartial, '#/viec/f'), false, 'stale link to already-handled step must be hidden')

  // 3) Zero approved -> red/alert (no green tick), "Chưa duyệt được hồ sơ nào."
  const zero = setup(DUYET, { reply: { done: [], skipped: [{ id: 'a', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt', closed: true }, { id: 'f', message: 'Mức tác động Cao, hãy xem từng hồ sơ' }] } })
  const zPage = await zero.mount()
  await zPage.click('xac-nhan-lam-giup')
  assert.equal(zero.done[0].trangThai, 'khong')
  assert.equal(zero.done[0].text, 'Chưa duyệt được hồ sơ nào.')
  const reopenedZero = await setup(DUYET, { props: { ketQua: zero.done[0] } }).mount()
  assert.match(reopenedZero.text, /Chưa duyệt được hồ sơ nào\./)
  assert.match(reopenedZero.text, /Làm mới Việc cần làm/)
  assert.equal(hasClass(reopenedZero, 'bg-red-tint'), true)
  assert.equal(hasClass(reopenedZero, 'bg-green-tint'), false)
  assert.equal(ticked(reopenedZero), false)
  assert.equal(hasHref(reopenedZero, '#/viec/a'), false, 'closed task link hidden')
  assert.equal(hasHref(reopenedZero, '#/viec/f'), true, 'still-open skipped task keeps link to inspect')

  // 4) Lost response (network drop / 503) -> "Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra."
  const lostDone: ActionOutcome[] = []
  const lostPage = await mountSfc('features/tro-ly/TheLamGiup.vue', {
    h: DUYET,
    callApi: async () => { throw new Error('Failed to fetch') },
    onXong: (k: ActionOutcome) => lostDone.push(k),
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} },
  } as Parameters<typeof mountSfc>[1])
  await lostPage.click('xac-nhan-lam-giup')
  assert.equal(lostDone[0].trangThai, 'chua-ro')
  assert.equal(lostDone[0].text, 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.')

  // 5) Legacy persisted card (text-only without trangThai) -> neutral display (no green tick)
  const legacy = await setup(DUYET, { props: { ketQua: { text: 'Đã duyệt 0 hồ sơ. 1 hồ sơ không duyệt.' } } }).mount()
  assert.match(legacy.text, /Đã duyệt 0 hồ sơ/)
  assert.equal(hasClass(legacy, 'bg-green-tint'), false)
  assert.equal(hasClass(legacy, 'bg-paper-soft'), true)
  assert.equal(ticked(legacy), false)
  assert.equal(legacy.el('xac-nhan-lam-giup'), null)

  // 6) Mixed batch with per-item unconfirmed response (1 confirmed + 1 unconfirmed) -> amber alert, keeps confirmed count, hides links for done+unconfirmed, persists on reopen
  const mixed = setup(DUYET, {
    reply: {
      done: ['a'],
      skipped: [],
      unconfirmed: [{ id: 'f', message: 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.' }],
    },
  })
  const mPage = await mixed.mount()
  await mPage.click('xac-nhan-lam-giup')
  assert.equal(mixed.done[0].trangThai, 'chua-ro')
  assert.equal(mixed.done[0].text, 'Đã xác nhận duyệt 1/2 hồ sơ. Một hồ sơ cần làm mới Việc cần làm để kiểm tra.')
  const reopenedMixed = await setup(DUYET, { props: { ketQua: mixed.done[0] } }).mount()
  assert.match(reopenedMixed.text, /Đã xác nhận duyệt 1\/2 hồ sơ\. Một hồ sơ cần làm mới Việc cần làm để kiểm tra\./)
  assert.match(reopenedMixed.text, /Tạm ứng/)
  assert.match(reopenedMixed.text, /Làm mới Việc cần làm/)
  assert.equal(hasClass(reopenedMixed, 'bg-amber-tint'), true)
  assert.equal(hasClass(reopenedMixed, 'bg-green-tint'), false)
  assert.equal(ticked(reopenedMixed), false)
  assert.equal(hasHref(reopenedMixed, '#/viec/a'), false, 'confirmed done task link hidden')
  assert.equal(hasHref(reopenedMixed, '#/viec/f'), false, 'unconfirmed task link hidden until refresh')

  // 7) 409 conflict while task is still open (no closed: true) -> keeps Mở ↗ link so user can open & inspect
  const openConflict = setup(DUYET, {
    reply: {
      done: [],
      skipped: [{ id: 'a', message: 'Hồ sơ vừa có xung đột cập nhật nhưng việc vẫn đang mở, hãy mở hồ sơ để kiểm tra' }],
      unconfirmed: [],
    },
  })
  const ocPage = await openConflict.mount()
  await ocPage.click('xac-nhan-lam-giup')
  const reopenedConflict = await setup(DUYET, { props: { ketQua: openConflict.done[0] } }).mount()
  assert.match(reopenedConflict.text, /Chưa duyệt được hồ sơ nào\./)
  assert.equal(hasHref(reopenedConflict, '#/viec/a'), true, 'still-open conflict task must keep Mở ↗ link')

  // 8) Form 404 whose task cross-check failed (refresh: true, NO closed: true) -> shows Làm mới Việc cần làm while keeping Mở ↗ link
  const formCheckErr = setup(DUYET, {
    reply: {
      done: [],
      skipped: [{ id: 'a', message: 'Không xác nhận được trạng thái việc khi đọc biểu mẫu. Hãy làm mới Việc cần làm để kiểm tra.', refresh: true }],
    },
  })
  const fcePage = await formCheckErr.mount()
  await fcePage.click('xac-nhan-lam-giup')
  const reopenedFce = await setup(DUYET, { props: { ketQua: formCheckErr.done[0] } }).mount()
  assert.match(reopenedFce.text, /Chưa duyệt được hồ sơ nào\./)
  assert.match(reopenedFce.text, /Làm mới Việc cần làm/)
  assert.equal(hasHref(reopenedFce, '#/viec/a'), true, 'unverified form-404 task without closed:true keeps Mở ↗ link')
})

test('a return fills the open task, or goes to it first; nothing is sent', async () => {
  const h: ActionCardLike = { viec: 'soan-y-kien', tieuDe: 'Soạn sẵn yêu cầu bổ sung', troLy: { viec: 'soan-y-kien', cau: 'trả lại, thiếu báo giá' },
    muc: [{ id: 't9', dong: 'Yêu cầu bổ sung', lyDo: 'Đề nghị bổ sung báo giá.', chon: true }], boQua: [],
    xacNhan: { nhan: 'Điền vào ô quyết định', cach: 'dien', dien: { decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.' } } }
  const here = setup(h, { props: { trang: { loai: 'ho-so', id: 't9' } } })
  await (await here.mount()).click('xac-nhan-lam-giup')
  assert.deepEqual({ ...dien.value, at: 0 }, { taskId: 't9', decision: 'bo-sung', comment: 'Đề nghị bổ sung báo giá.', troLy: h.troLy, at: 0 })
  assert.deepEqual(here.went, [])
  assert.deepEqual(here.calls, [])
  const away = setup(h, { props: { trang: { loai: 'hop-viec' } } })
  await (await away.mount()).click('xac-nhan-lam-giup')
  assert.deepEqual(away.went, [['task', { id: 't9' }]])
})

test('the order only sorts the inbox view', async () => {
  const h: ActionCardLike = { viec: 'xep-viec', tieuDe: 'Thứ tự gợi ý', troLy: { viec: 'xep-viec', cau: 'x' }, muc: [{ id: 'c', dong: '1. C', lyDo: 'xem kỹ' }], boQua: [],
    xacNhan: { nhan: 'Sắp danh sách việc theo thứ tự này', cach: 'sap-xep', sapXep: ['c', 'a'] }, phu: { nhan: 'Duyệt nhanh nhóm này', cau: 'duyệt giúp các hồ sơ hợp lệ' } }
  const s = setup(h, { props: { trang: { loai: 'hop-viec' } } })
  const asked: string[] = []
  const page = await mountSfc('features/tro-ly/TheLamGiup.vue', { h, callApi: async () => { throw new Error('no call') }, onXong: () => {}, onHoi: (c: string) => asked.push(c),
    trang: { loai: 'hop-viec' }, provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {} } } as Parameters<typeof mountSfc>[1])
  await page.click('xac-nhan-lam-giup')
  assert.deepEqual(sapXep.value!.ids, ['c', 'a'])
  await page.press('Duyệt nhanh nhóm này')
  assert.deepEqual(asked, ['duyệt giúp các hồ sơ hợp lệ'])
  assert.deepEqual(s.calls, [])
})

test('reminders: one press per row shows truthful queued/repeat/no-recipient status; a hand-over asks for its reason before sending', async () => {
  const nhac: ActionCardLike = { viec: 'nhac', tieuDe: 'Nhắc', troLy: { viec: 'nhac', cau: 'nhắc' }, boQua: [],
    muc: [{ id: 'overdue:a', dong: '7 hồ sơ', lyDo: 'Gửi một tin nhắc', body: { key: 'overdue:a' } }], xacNhan: { nhan: 'Gửi nhắc', cach: 'tung-dong', url: '/api/ban-tin/nhac' } }
  const queuedReply = {
    daGui: 2, trangThai: 'da-xep-hang', soHoSo: 7, daNhacTruocDo: 0, kenh: 'Mattermost',
    nguoiNhan: [{ username: 'tp.mkt', ten: 'Hoàng Thu Hà', soHoSo: 5 }, { username: 'tp.kho', ten: 'Ngô Thị Lan', soHoSo: 2 }],
    daNhac: [],
    thongBao: 'Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn.',
  }
  const s = setup(nhac, { reply: queuedReply })
  const page = await s.mount()
  await page.click('gui-overdue:a')
  assert.deepEqual(s.calls, [{ path: '/ban-tin/nhac', body: { key: 'overdue:a' } }])
  assert.equal(s.done.length, 1)
  assert.equal((s.done[0].gui!['overdue:a'] as NhacFeedbackItem).trangThai, 'da-xep-hang')
  assert.equal((s.done[0].gui!['overdue:a'] as NhacFeedbackItem).text, 'Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn.')

  const textOf = (n: FakeNode | null): string => (n ? n.text + n.children.map(textOf).join('') : '')
  // Rendered assistant card with queued, repeat, and no-recipient outcomes never claims "Đã gửi"
  const renderedQueued = await setup(nhac, { props: { ketQua: s.done[0] } }).mount()
  assert.match(textOf(renderedQueued.el('gui-kq-overdue:a')), /Đã xếp hàng nhắc 2 người duyệt qua Mattermost · 7 hồ sơ quá hạn\./)
  assert.doesNotMatch(renderedQueued.text, /Đã gửi/)

  const renderedRepeat = await setup(nhac, { props: { ketQua: { gui: { 'overdue:a': { trangThai: 'da-nhac-hom-nay', tone: 'wait', text: 'Lời nhắc cho mục này đã được xếp hàng hôm nay.', detail: '' } } } } }).mount()
  assert.match(textOf(renderedRepeat.el('gui-kq-overdue:a')), /Lời nhắc cho mục này đã được xếp hàng hôm nay\./)
  assert.equal(renderedRepeat.find((p) => p['data-icon'] === 'check'), null)

  const renderedNone = await setup(nhac, { props: { ketQua: { gui: { 'overdue:a': { trangThai: 'khong-co-nguoi-nhan', tone: 'neutral', text: 'Không có người duyệt nào khác để nhắc.', detail: '' } } } } }).mount()
  assert.match(textOf(renderedNone.el('gui-kq-overdue:a')), /Không có người duyệt nào khác để nhắc\./)

  const giao: ActionCardLike = { viec: 'giao-tam', tieuDe: 'Giao tạm', troLy: { viec: 'giao-tam', cau: 'giao tạm cho Quân' }, boQua: [],
    muc: [{ id: 't1', dong: 'Mua máy in · chờ 5 ngày', lyDo: 'x' }, { id: 't2', dong: 'Mua bàn · chờ 4 ngày', lyDo: 'x' }],
    xacNhan: { nhan: 'Giao tạm cho Quân', cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec', body: { key: 'k', username: 'gd.khang', viec: [], lyDo: '' }, canLyDo: true } }
  const g = setup(giao, { reply: {} })
  const p2 = await g.mount()
  await p2.click('xac-nhan-lam-giup')
  assert.deepEqual(g.calls, [])
  assert.match(p2.text, /Hãy nêu lý do/)
  await p2.input('ly-do-giao-tam', 'trưởng phòng nghỉ phép')
  await p2.click('xac-nhan-lam-giup')
  assert.deepEqual(g.calls, [{ path: '/ban-tin/giao-tam', body: { key: 'k', username: 'gd.khang', viec: ['t1', 't2'], lyDo: 'trưởng phòng nghỉ phép' } }])
})

test('skipping does nothing but say so', async () => {
  const s = setup(DUYET)
  await (await s.mount()).click('bo-qua-lam-giup')
  assert.deepEqual(s.calls, [])
  assert.deepEqual(s.done, [{ boQua: true, trangThai: 'bo-qua', text: 'Đã bỏ qua, không có gì được làm.' }])
})
