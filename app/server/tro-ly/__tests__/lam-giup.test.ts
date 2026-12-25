// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLamGiup } from '../lam-giup.ts'
import { createQueue } from '../hang-doi.ts'
import type { LlmChatFn, PageRef } from '../types.ts'

const H: PageRef = { loai: 'hop-viec' }
const S: PageRef = { loai: 'ho-so', id: 't9' }
const log = { warn() {} }
const task = (id: string) => ({ id, title: `Hồ sơ ${id}`, initiator: 'nv.mkt', aiVerdict: 'hop-le', processKey: 'tam-ung', process: 'Đề nghị tạm ứng', impactLevel: 'thap', review: true })
const get = async (p: string) => (p === '/api/tasks' ? [task('a'), task('b')] : { budget: { amount: 1e6, remaining: 9e6 } })
const noModel = async (): Promise<never> => { throw new Error('the model must not be asked') }
const reply = (a: Record<string, unknown>): LlmChatFn => async () => ({ content: '', tool_calls: [{ function: { name: 'chon_viec', arguments: JSON.stringify(a) } }] })

test('a question is not an action: Hỏi đáp answers, and the model is not asked', async () => {
  assert.equal(await createLamGiup({ chat: noModel, log }).thu({ text: 'ngân sách còn bao nhiêu?', trang: H, get, post: noModel }), null)
  assert.equal(await createLamGiup({ chat: noModel, log }).thu({ text: 'duyệt giúp', trang: null, get, post: noModel }), null)
})

test('a quick approval comes back as a card with what the assistant prepared and the sentence it came from', async () => {
  const r = await createLamGiup({ chat: noModel, log }).thu({ text: 'duyệt giúp các hồ sơ hợp lệ', trang: H, get, post: noModel })
  assert.equal(r!.hanhDong!.viec, 'duyet-nhanh')
  assert.deepEqual(r!.hanhDong!.troLy, { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ' })
  assert.match(r!.answer.text, /Bạn xem lại rồi bấm xác nhận\.$/)
  assert.equal(r!.answer.by, 'tro-ly')
})

test('a return on an open task uses the page\'s task', async () => {
  const posted: string[] = []
  const post = async (p: string, b?: unknown) => (posted.push(p), { comment: 'Bổ sung báo giá.' })
  const withForm = async (p: string) => (p === '/api/tasks/t9' ? { form: [{ id: 'decision', enumValues: [{ id: 'bo-sung' }] }] } : get(p))
  const r = await createLamGiup({ chat: noModel, log }).thu({ text: 'trả lại, thiếu báo giá', trang: S, get: withForm, post })
  assert.deepEqual(posted, ['/api/tasks/t9/clarification'])
  assert.equal(r!.hanhDong!.muc[0].id, 't9')
})

test('unclear even to the model: sample sentences for the page; Claude\'s pick is marked', async () => {
  const r = await createLamGiup({ chat: reply({ viec: 'khong-ro' }), log }).thu({ text: 'duyệt', trang: H, get, post: noModel })
  assert.equal(r!.hanhDong, undefined)
  assert.match(r!.answer.text, /"duyệt giúp các hồ sơ hợp lệ dưới 5tr"/)
  // Only what this person may do is offered.
  const quyen = async () => ({ coGui: true, coDuyet: true, coNhac: false, coGiaoTam: false, coNganSach: true })
  const tq = await createLamGiup({ chat: reply({ viec: 'khong-ro' }), log }).thu({ text: 'xem dùm cái kia', trang: { loai: 'tong-quan', ky: 30 }, get, post: noModel, quyen })
  assert.doesNotMatch(tq!.answer.text, /nhắc|giao tạm/)
  assert.match(tq!.answer.text, /"phòng nào sắp hết ngân sách\?"/)
  const c = await createLamGiup({ chat: reply({ viec: 'khong-ro' }), claude: reply({ viec: 'xep-viec' }), log }).thu({ text: 'duyệt', trang: H, get, post: noModel })
  assert.equal(c!.hanhDong!.viec, 'xep-viec')
  assert.equal(c!.aiNgoai, true)
})

test('nothing to do is said plainly; a preparer that fails is a short apology', async () => {
  const empty = async (p: string) => (p === '/api/tasks' ? [] : null)
  assert.equal((await createLamGiup({ chat: noModel, log }).thu({ text: 'duyệt giúp các hồ sơ hợp lệ', trang: H, get: empty, post: noModel }))!.answer.by, 'tro-ly')
  const down = async () => null
  assert.deepEqual(await createLamGiup({ chat: noModel, log }).thu({ text: 'duyệt giúp các hồ sơ hợp lệ', trang: H, get: down, post: noModel }),
    { answer: { text: 'Chưa chuẩn bị được việc này, hãy thử lại.', by: 'mau' } })
})

test('the hint shows only with two or more quick approvals', async () => {
  const lg = createLamGiup({ chat: noModel, log })
  assert.deepEqual(await lg.goiY({ get }), { cau: 'duyệt giúp các hồ sơ hợp lệ', nhan: 'Có 2 hồ sơ duyệt nhanh được, xem?' })
  assert.equal(await lg.goiY({ get: async (p: string) => (p === '/api/tasks' ? [task('a')] : { budget: { amount: 1, remaining: 9 } }) }), null)
  assert.equal(await lg.goiY({ get: async () => null }), null)
})

test('the model is asked through the shared AI queue; a person asking too fast is told so', async () => {
  const queue = createQueue({ limits: { running: 2, waiting: 20, perMinute: 1 } })
  const lg = createLamGiup({ chat: reply({ viec: 'xep-viec' }), log, queue })
  const user = { username: 'tp.mkt' }
  assert.equal((await lg.thu({ text: 'duyệt', trang: H, get, post: noModel, user }))!.hanhDong!.viec, 'xep-viec')
  assert.match((await lg.thu({ text: 'duyệt', trang: H, get, post: noModel, user }))!.answer.text, /\d+ giây|thử lại/)
  // Code alone never waits in the queue.
  assert.equal((await lg.thu({ text: 'duyệt giúp các hồ sơ hợp lệ', trang: H, get, post: noModel, user }))!.hanhDong!.viec, 'duyet-nhanh')
})
