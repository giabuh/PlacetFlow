// SPDX-License-Identifier: Apache-2.0
// The preparers: what the assistant lays out for a confirmation. They read as the asker and never run anything.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createChuanBi } from '../chuan-bi.ts'
import type { HanhDongXacNhan, TaskSummary } from '../types.ts'

const NOW = Date.parse('2026-11-12T08:00:00Z')
const day = (n: number) => new Date(NOW - n * 864e5).toISOString()
const task = (id: string, o: Partial<TaskSummary> = {}): TaskSummary => ({ id, name: 'Trưởng phòng duyệt', title: `Hồ sơ ${id}`, initiator: 'nv.mkt', aiVerdict: 'hop-le', processKey: 'tam-ung',
  process: 'Đề nghị tạm ứng', impactLevel: 'thap', impactFailed: false, review: true, createTime: day(1), ...o })

function harness({ tasks = [], impact = {}, posts = {}, detail = {} }: {
  tasks?: TaskSummary[]
  impact?: Record<string, unknown>
  posts?: Record<string, unknown>
  detail?: Record<string, unknown>
} = {}) {
  const reads: string[] = []
  const writes: Array<[string, unknown]> = []
  const get = async (p: string) => {
    reads.push(p)
    if (p === '/api/tasks') return tasks
    if (detail[p]) return detail[p]
    const m = /^\/api\/tasks\/([^/]+)\/impact\?gon=1$/.exec(p)
    if (m) return impact[m[1]] ?? null
    return null
  }
  const post = async (p: string, body?: unknown) => {
    writes.push([p, body])
    const r = posts[p]
    if (r instanceof Error) throw r
    return r
  }
  return { reads, writes, cb: createChuanBi({ get, post, now: () => NOW }) }
}

const budget = (amount: number, remaining: number) => ({ budget: { amount, remaining } })

test('quick approval: only valid, rated, not high and within budget; a range by amount; the confirmation calls the batch route', async () => {
  const h = harness({
    tasks: [task('a'), task('b', { aiVerdict: 'can-luu-y' }), task('c', { impactLevel: 'cao' }), task('d', { impactFailed: true, impactLevel: null }),
      task('e'), task('f', { impactLevel: 'trung-binh' }), task('g'), task('lt', { processKey: 'xac-nhan-lien-thong', process: 'Xác nhận liên thông' })],
    impact: { a: budget(2e6, 40e6), b: budget(1e6, 10e6), c: budget(3e6, 5e6), d: null, e: budget(4e6, -1e6), f: budget(4.5e6, 20e6), g: budget(9e6, 30e6) },
  })
  const h1 = await h.cb.duyetNhanh({ text: 'duyệt giúp các hồ sơ hợp lệ dưới 5tr', tien: { duoi: 5e6 } })
  assert.deepEqual(h1.muc!.map((m) => m.id), ['a', 'f'])
  assert.equal(h1.muc![0].dong, 'Hồ sơ a · nv.mkt · 2.000.000 đ')
  assert.equal(h1.muc![0].lyDo, 'Đạt quy tắc, tác động Thấp, còn 40.000.000 đ sau khoản này')
  assert.equal(h1.muc![0].href, '#/viec/a')
  assert.deepEqual(h1.muc!.map((m) => m.soTien), [2e6, 4.5e6])
  assert.ok(h1.muc!.every((m) => m.chon === true))
  assert.deepEqual(h1.boQua!.map((m) => [m.id, m.lyDo]), [['b', 'Chưa đạt kiểm tra tự động'], ['c', 'Tác động Cao, hãy xem riêng'],
    ['d', 'Chưa tính được tác động, hãy xem riêng'], ['e', 'Vượt ngân sách 1.000.000 đ, hãy xem riêng']])
  assert.equal(h1.tong, 6.5e6)
  assert.deepEqual(h1.xacNhan, { nhan: 'Duyệt 2 hồ sơ (tổng 6.500.000 đ)', cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } })
  assert.equal(h1.viec, 'duyet-nhanh')
  assert.match(h1.tieuDe!, /2 hồ sơ hợp lệ dưới 5\.000\.000 đ/)
  assert.deepEqual(h.writes, [])
})

test('duyetNhanh narrowed to ids only considers those tasks', async () => {
  const h = harness({ tasks: [task('a'), task('b'), task('c')], impact: { a: budget(1e6, 9e6), b: budget(1e6, 9e6), c: budget(1e6, 9e6) } })
  const r = await h.cb.duyetNhanh({ text: '', tien: {}, ids: ['a', 'c', 'zz'] })
  assert.deepEqual(r.muc!.map((m) => m.id), ['a', 'c'])
  assert.ok(!h.reads.some((p) => p.includes('/b/')), 'the task left out is not even read')
  assert.ok((await h.cb.duyetNhanh({ text: '', tien: {}, ids: ['zz'] })).khongCo)
})

test('duyetNhanh narrowed to a process key', async () => {
  const h = harness({ tasks: [task('a'), task('m', { processKey: 'mua-sam', process: 'Đề nghị mua sắm' })], impact: { a: budget(1e6, 9e6), m: budget(1e6, 9e6) } })
  assert.deepEqual((await h.cb.duyetNhanh({ text: '', tien: {}, processKey: 'mua-sam' })).muc!.map((m) => m.id), ['m'])
})

test('quick approval names one process when the sentence does', async () => {
  const h = harness({ tasks: [task('a'), task('m', { processKey: 'mua-sam', process: 'Đề nghị mua sắm' })], impact: { a: budget(1e6, 9e6), m: budget(1e6, 9e6) } })
  assert.deepEqual((await h.cb.duyetNhanh({ text: 'duyệt hết các đề nghị mua sắm hợp lệ', tien: {} })).muc!.map((m) => m.id), ['m'])
  assert.deepEqual((await h.cb.duyetNhanh({ text: 'duyệt hết các hồ sơ hợp lệ', tien: {} })).muc!.map((m) => m.id), ['a', 'm'])
})

test('nothing to approve is said, not an empty card; more than 20 are cut with a note', async () => {
  const none = harness({ tasks: [task('b', { aiVerdict: 'can-luu-y' })], impact: { b: budget(1e6, 9e6) } })
  assert.deepEqual(await none.cb.duyetNhanh({ text: '', tien: { duoi: 5e6 } }), { khongCo: 'Chưa có hồ sơ nào dưới 5.000.000 đ duyệt nhanh được. 1 hồ sơ cần bạn xem riêng:\n• Hồ sơ b · nv.mkt · 1.000.000 đ (Chưa đạt kiểm tra tự động)',
    boQua: [{ id: 'b', dong: 'Hồ sơ b · nv.mkt · 1.000.000 đ', lyDo: 'Chưa đạt kiểm tra tự động' }], boQuaTong: 1 })
  const ids = Array.from({ length: 25 }, (_, i) => `t${i}`)
  const many = harness({ tasks: ids.map((id) => task(id)), impact: Object.fromEntries(ids.map((id) => [id, budget(1e6, 9e6)])) })
  const r = await many.cb.duyetNhanh({ text: '', tien: {} })
  assert.equal(r.muc!.length, 20)
  assert.match(r.tieuDe!, /còn 5 hồ sơ, nói lại để duyệt tiếp/)
})

test('no task list is an error, not "nothing to approve"', async () => {
  const cb = createChuanBi({ get: async () => null, post: async () => null, now: () => NOW })
  await assert.rejects(cb.duyetNhanh({ text: '', tien: {} }))
})

const TID = '11111111-1111-1111-1111-111111111111'
const choices = (...ids: string[]) => ({ [`/api/tasks/${TID}`]: { form: [{ id: 'decision', writable: true, enumValues: ids.map((id) => ({ id })) }] } })
const BOTH = choices('duyet', 'bo-sung', 'tu-choi')

test('a return follows the reviewer: the draft comes from the clarification route with their words; the card only fills the form', async () => {
  const h = harness({ detail: BOTH, posts: { [`/api/tasks/${TID}/clarification`]: { comment: 'Anh/chị bổ sung báo giá của nhà cung cấp giúp phòng.' } } })
  const r = await h.cb.soanYKien({ taskId: TID, quyetDinh: 'bo-sung', lyDo: 'thiếu báo giá' })
  assert.deepEqual(h.writes, [[`/api/tasks/${TID}/clarification`, { huong: 'thiếu báo giá' }]])
  assert.equal(r.viec, 'soan-y-kien')
  assert.deepEqual(r.muc, [{ id: TID, dong: 'Yêu cầu bổ sung', lyDo: 'Anh/chị bổ sung báo giá của nhà cung cấp giúp phòng.', chon: true }])
  assert.deepEqual(r.xacNhan, { nhan: 'Điền vào ô quyết định', cach: 'dien', dien: { decision: 'bo-sung', comment: 'Anh/chị bổ sung báo giá của nhà cung cấp giúp phòng.' } })
  assert.equal(r.mau, undefined)
})

test('a return whose draft fails uses the reviewer\'s words; a refusal never asks the model; no reason, a question', async () => {
  const down = harness({ detail: BOTH, posts: { [`/api/tasks/${TID}/clarification`]: new Error('model down') } })
  const r = await down.cb.soanYKien({ taskId: TID, quyetDinh: 'bo-sung', lyDo: 'thiếu báo giá' })
  assert.equal((r.xacNhan as Extract<HanhDongXacNhan, { cach: 'dien' }>).dien.comment, 'Đề nghị bổ sung: thiếu báo giá.')
  assert.equal(r.mau, true)
  const no = harness({ detail: BOTH })
  const refuse = await no.cb.soanYKien({ taskId: TID, quyetDinh: 'tu-choi', lyDo: 'vượt ngân sách' })
  assert.deepEqual((refuse.xacNhan as Extract<HanhDongXacNhan, { cach: 'dien' }>).dien, { decision: 'tu-choi', comment: 'Từ chối: vượt ngân sách.' })
  assert.equal(refuse.muc![0].dong, 'Từ chối')
  assert.deepEqual(no.writes, [])
  assert.deepEqual(await no.cb.soanYKien({ taskId: TID, quyetDinh: 'bo-sung', lyDo: '' }), { khongCo: 'Bạn muốn trả lại vì lý do gì? Ví dụ: "trả lại, thiếu báo giá".' })
})

test('the inbox order: rows in the order code computed, a sort that only changes the view, and a way to the quick group', async () => {
  const h = harness({ tasks: [task('a'), task('b', { aiVerdict: 'can-luu-y', createTime: day(6) }), task('c', { impactLevel: 'cao' })],
    impact: { a: budget(1e6, 9e6), b: budget(1e6, 9e6), c: budget(1e6, 9e6) } })
  const r = await h.cb.xepViec()
  assert.deepEqual(r.muc!.map((m) => [m.id, m.dong]), [['c', '1. Hồ sơ c'], ['b', '2. Hồ sơ b'], ['a', '3. Hồ sơ a']])
  assert.equal(r.muc![0].lyDo, 'xem kỹ, tác động Cao')
  assert.deepEqual(r.xacNhan, { nhan: 'Sắp danh sách việc theo thứ tự này', cach: 'sap-xep', sapXep: ['c', 'b', 'a'] })
  assert.deepEqual(r.phu, { nhan: 'Duyệt nhanh nhóm này', cau: 'duyệt giúp các hồ sơ hợp lệ' })
  assert.deepEqual(await harness().cb.xepViec(), { khongCo: 'Bạn không có việc nào đang chờ.' })
})

const OVERDUE = (key: string, process: string, days: number, count = 2) => ({ key, code: 'overdue', facts: { count, process, step: 'Trưởng phòng duyệt', days } })
const bulletin = (items: unknown[]) => ({ items })
const noPost = async () => { throw new Error('no post') }

test('a reminder lists the stuck steps the asker sees, one message each, sent only when confirmed', async () => {
  const get = async (p: string) => (p === '/api/ban-tin?gon=1' ? bulletin([OVERDUE('overdue:a', 'Đề nghị mua sắm', 5), { key: 'x', code: 'sharedContact', facts: {} },
    OVERDUE('overdue:b', 'Đề nghị tạm ứng', 4)]) : null)
  const cb = createChuanBi({ get, post: noPost, now: () => NOW })
  const all = await cb.nhac({ text: 'nhắc người duyệt các hồ sơ kẹt' })
  assert.deepEqual(all.muc!.map((m) => [m.id, m.dong, m.body]), [
    ['overdue:a', '2 hồ sơ "Đề nghị mua sắm" · bước "Trưởng phòng duyệt" · 5 ngày', { key: 'overdue:a' }],
    ['overdue:b', '2 hồ sơ "Đề nghị tạm ứng" · bước "Trưởng phòng duyệt" · 4 ngày', { key: 'overdue:b' }]])
  assert.deepEqual(all.xacNhan, { nhan: 'Gửi nhắc', cach: 'tung-dong', url: '/api/ban-tin/nhac' })
  assert.deepEqual((await cb.nhac({ text: 'nhắc những hồ sơ mua sắm đang kẹt' })).muc!.map((m) => m.id), ['overdue:a'])
  const none = createChuanBi({ get: async () => bulletin([]), post: noPost, now: () => NOW })
  assert.deepEqual(await none.nhac({ text: 'nhắc' }), { khongCo: 'Không có hồ sơ nào đang kẹt quá hạn mà bạn theo dõi.' })
})

test('a reminder names who gets it, and offers no step where nobody is left to remind', async () => {
  const HA = { username: 'a', ten: 'Hà', soHoSo: 2 }
  const who: Record<string, unknown> = { a: { nguoiNhan: [HA], daNhac: [] }, b: { nguoiNhan: [], daNhac: [HA] } }
  const cb = (keys: string[]) => createChuanBi({ get: async (p: string) => (p === '/api/ban-tin?gon=1' ? bulletin(keys.map((k) => OVERDUE('overdue:' + k, 'Mua sắm', 5)))
    : who[decodeURIComponent(p).split('overdue:')[1]!] ?? null), post: noPost, now: () => NOW })
  const some = await cb(['a', 'b']).nhac({ text: 'nhắc' })
  assert.deepEqual([some.tieuDe, some.muc!.map((m) => [m.id, m.lyDo])], ['Nhắc người đang giữ 1 bước bị kẹt', [['overdue:a', 'Hà sẽ thấy lời nhắc trên việc của họ']]])
  assert.deepEqual(await cb(['b']).nhac({ text: 'nhắc' }), { khongCo: 'Hôm nay Hà đã được nhắc rồi. Ngày mai bạn nhắc lại được.' })
  who.c = { nguoiNhan: [], daNhac: [] }
  assert.match((await cb(['c']).nhac({ text: 'nhắc' })).khongCo!, /không có ai để nhắc/)
})

test('a hand-over: leaders only, the person matched among the suggestions, the reason asked for when missing', async () => {
  const handOver = { viec: [{ id: 't1', tieuDe: 'Mua máy in', soNgay: 5 }, { id: 't2', tieuDe: 'Mua bàn', soNgay: 4 }],
    goiY: [{ username: 'tp.mkt', ten: 'Hoàng Thu Hà', ly: 'Phòng Marketing', viec: ['t1', 't2'] }, { username: 'gd.khang', ten: 'Đỗ Minh Quân', ly: 'Ban Giám đốc', viec: ['t1', 't2'] },
      { username: 'nv.ha', ten: 'Lê Thị Hà', ly: 'Phòng Marketing', viec: ['t1'] }] }
  const get = async (p: string) => (p === '/api/ban-tin?gon=1' ? bulletin([OVERDUE('overdue:a', 'Đề nghị mua sắm', 5), OVERDUE('overdue:b', 'Đề nghị tạm ứng', 7)])
    : p.startsWith('/api/ban-tin/giao-tam?key=') ? handOver : null)
  const cb = createChuanBi({ get, post: noPost, now: () => NOW })
  const r = await cb.giaoTam({ text: 'giao tạm hồ sơ mua sắm kẹt cho Quân vì trưởng phòng nghỉ', nguoi: 'Quân', lyDo: 'trưởng phòng nghỉ' })
  assert.deepEqual(r.muc!.map((m) => [m.id, m.dong]), [['t1', 'Mua máy in · chờ 5 ngày'], ['t2', 'Mua bàn · chờ 4 ngày']])
  assert.deepEqual(r.xacNhan, { nhan: 'Giao tạm cho Đỗ Minh Quân', cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec',
    body: { key: 'overdue:a', username: 'gd.khang', viec: [], lyDo: 'trưởng phòng nghỉ' }, canLyDo: false })
  // No process named: the longest-waiting step; no reason: asked for.
  const oldest = await cb.giaoTam({ text: 'giao tạm cho Quân', nguoi: 'Quân', lyDo: '' })
  assert.equal((oldest.xacNhan as Extract<HanhDongXacNhan, { cach: 'mot-lan' }>).body.key, 'overdue:b')
  assert.equal((oldest.xacNhan as Extract<HanhDongXacNhan, { cach: 'mot-lan' }>).canLyDo, true)
  assert.deepEqual(await cb.giaoTam({ text: 'giao tạm cho Hà', nguoi: 'Hà', lyDo: '' }),
    { khongCo: 'Bạn muốn giao cho ai: Hoàng Thu Hà, Lê Thị Hà?' })
  assert.deepEqual((await cb.giaoTam({ text: 'giao tạm cho Lê Thị Hà', nguoi: 'Lê Thị Hà', lyDo: 'x' })).muc!.map((m) => m.id), ['t1'], 'never the case they sent')
  const notLeader = createChuanBi({ get: async (p) => (p === '/api/ban-tin?gon=1' ? bulletin([OVERDUE('overdue:a', 'Đề nghị mua sắm', 5)]) : null), post: noPost, now: () => NOW })
  assert.deepEqual(await notLeader.giaoTam({ text: 'giao tạm cho Quân', nguoi: 'Quân', lyDo: 'x' }), { khongCo: 'Chỉ Ban Giám đốc được giao tạm hồ sơ.' })
})

test('a return or refusal the step does not offer is said, not filled; an unreadable task is an error', async () => {
  const onlyYesNo = harness({ detail: choices('duyet', 'tu-choi') })
  assert.deepEqual(await onlyYesNo.cb.soanYKien({ taskId: TID, quyetDinh: 'bo-sung', lyDo: 'thiếu báo giá' }),
    { khongCo: 'Bước này không có lựa chọn "Trả lại để bổ sung" để trợ lý soạn sẵn.' })
  assert.deepEqual(onlyYesNo.writes, [])
  assert.equal((await onlyYesNo.cb.soanYKien({ taskId: TID, quyetDinh: 'tu-choi', lyDo: 'x' })).viec, 'soan-y-kien')
  await assert.rejects(harness().cb.soanYKien({ taskId: TID, quyetDinh: 'tu-choi', lyDo: 'x' }))
})

test('when every request is left out, the answer says which and why', async () => {
  const h = harness({ tasks: [task('c', { impactLevel: 'cao' }), task('b', { aiVerdict: 'can-luu-y' })], impact: { c: budget(3e6, 5e6), b: budget(1e6, 9e6) } })
  const r = await h.cb.duyetNhanh({ text: '', tien: {} })
  assert.equal(r.khongCo, 'Chưa có hồ sơ nào duyệt nhanh được. 2 hồ sơ cần bạn xem riêng:'
    + '\n• Hồ sơ c · nv.mkt · 3.000.000 đ (Tác động Cao)\n• Hồ sơ b · nv.mkt · 1.000.000 đ (Chưa đạt kiểm tra tự động)')
  assert.deepEqual(r.boQua!.map((b) => b.id), ['c', 'b'])
  assert.equal(r.boQuaTong, 2)
  const five = harness({ tasks: ['a', 'b', 'c', 'd', 'e'].map((id) => task(id, { aiVerdict: 'can-luu-y' })), impact: {} })
  const lines = (await five.cb.duyetNhanh({ text: '', tien: {} })).khongCo!.split('\n')
  assert.equal(lines.length, 5, 'the head line, three requests and one line for the rest')
  assert.equal(lines.at(-1), '• … và 2 hồ sơ khác')
})

test('F2 a rated task whose budget could not be read is left out; an unrated one stays', async () => {
  const h = harness({ tasks: [task('r'), task('u', { impactLevel: null })], impact: {} })
  const r = await h.cb.duyetNhanh({ text: '', tien: {} })
  assert.deepEqual(r.muc!.map((m) => m.id), ['u'])
  assert.deepEqual(r.boQua!.map((b) => [b.id, b.lyDo]), [['r', 'Chưa đọc được ngân sách, hãy xem riêng']])
})

test('R2 only a failed impact read leaves a rated task out; a read impact without a budget stays eligible', async () => {
  const h = harness({ tasks: [task('r'), task('n')], impact: { n: { budget: null } } })
  const r = await h.cb.duyetNhanh({ text: '', tien: {} })
  assert.deepEqual(r.muc!.map((m) => m.id), ['n'])
  assert.deepEqual(r.boQua!.map((b) => b.id), ['r'])
})

test('quick approval leaves out the user\'s own cases', async () => {
  const h = harness({ tasks: [task('a'), task('own', { ownRequest: true })], impact: { a: budget(1e6, 9e6), own: budget(1e6, 9e6) } })
  const r = await h.cb.duyetNhanh({ text: 'duyệt nhanh', tien: {} })
  assert.deepEqual(r.muc!.map((m) => m.id), ['a'])
  assert.deepEqual(r.boQua!.map((m) => [m.id, m.lyDo]), [['own', 'Hồ sơ do bạn gửi']])
})

test('quick approval excludes non-review and unconfirmed steps and avoids detail/impact reads on non-review steps', async () => {
  const h = harness({
    tasks: [
      task('rev', { review: true }),
      task('supp', { name: 'Bổ sung đề nghị tạm ứng', review: false, impactLevel: null }),
      task('unk', { review: null, impactLevel: null }),
    ],
    impact: { rev: budget(1e6, 9e6) },
  })
  const r = await h.cb.duyetNhanh({ text: 'duyệt giúp các hồ sơ hợp lệ', tien: {} })
  assert.deepEqual(r.muc!.map((m) => m.id), ['rev'])
  assert.deepEqual(r.boQua!.map((b) => b.id), ['supp', 'unk'])
  assert.match(r.boQua![0].lyDo, /không phải bước duyệt/i)
  assert.match(r.boQua![1].lyDo, /Chưa xác nhận được bước duyệt/i)
  assert.equal(h.reads.includes('/api/tasks/supp'), false)
  assert.equal(h.reads.includes('/api/tasks/supp/impact?gon=1'), false)
  assert.equal(h.reads.includes('/api/tasks/rev'), false)
})
