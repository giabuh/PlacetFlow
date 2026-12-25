// SPDX-License-Identifier: Apache-2.0
// Taking a request back from its page: what the dialog says, what comes after, and every way it can fail.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { requests, timeline } from '../../../../dev/fixtures.ts'
import { apiError, noAnswer } from '../../../core/api-error.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { parseRoute } from '../../../core/router.ts'
import { draftOf } from '../start.ts'

const open = requests().find((r) => timeline(r.process_instance_id)!.canWithdraw)!.process_instance_id
const refused = requests().find((r) => r.status === 'Từ chối')!.process_instance_id
const after = { ...timeline(refused)!, status: 'Đã rút lại', steps: [], seals: [], events: [] }
const processes = [{ id: 'xac-nhan-sinh-vien:3:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận', fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true, readable: true, writable: true }] }]

async function track(press: () => object, now = () => timeline(open)! as object) {
  const posts: string[] = [], went: unknown[][] = []
  let reads = 0, refreshed = 0
  const page = await mountSfc('features/requests/RequestTrack.vue', { id: open, busy: '', processes,
    callApi: async (path: string, o?: { method?: string }) => { if (o?.method === 'POST') { posts.push(path); return press() } reads++; return now() },
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [REFRESH]: async () => { refreshed++ }, [RELOAD]: ref(0), [NAVIGATE]: (...a: unknown[]) => went.push(a), [ROUTE]: ref(parseRoute('#/de-nghi/' + open)) } })
  const rest = async () => { for (let i = 0; i < 6; i++) await page.settle() }
  await rest()
  return { page, posts, went, rest, reads: () => reads, refreshed: () => refreshed,
    confirm: async () => { (page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: object) => void)({ preventDefault() {} }); await rest() } }
}

test('the dialog says what happens; afterwards the page says it is withdrawn and offers a new request, filled in', async () => {
  let done = false
  const t = await track(() => { done = true; return { ok: true } }, () => (done ? after : timeline(open)!))
  await t.page.click('withdraw')
  assert.match(t.page.text, /không ai phải xử lý nữa/)
  assert.match(t.page.text, /Không khôi phục được/)
  assert.deepEqual(t.posts, [], 'nothing before the confirmation')
  await t.confirm()
  assert.deepEqual([t.posts, t.refreshed()], [['/requests/' + open + '/withdraw'], 1])
  assert.match(t.page.text, /Bạn đã rút lại đề nghị này/)
  assert.equal(t.page.el('withdraw'), null)
  assert.match(t.page.text, /Tạo đề nghị mới/)
  await t.page.click('send-again')
  assert.deepEqual(t.went.at(-1), ['start', { key: 'xac-nhan-sinh-vien' }])
  assert.ok(draftOf('xac-nhan-sinh-vien')!.values.title)
})

test('a request somebody worked on, or that is over, has no such button', async () => {
  const worked = requests().find((r) => !r.done && !timeline(r.process_instance_id)!.canWithdraw)!.process_instance_id
  for (const id of [worked, refused]) assert.equal((await track(() => ({}), () => timeline(id)!)).page.el('withdraw'), null, id)
})

test('somebody was first: the dialog says so with nothing left to confirm, and closing it reads the request again', async () => {
  const t = await track(() => { throw apiError(409, { code: 'withdraw-late', message: 'Đã có người xử lý hồ sơ này nên không rút lại được nữa.' }) })
  await t.page.click('withdraw')
  await t.confirm()
  assert.match(t.page.text, /Không rút lại được nữa[\s\S]*Đã có người xử lý/)
  assert.equal(t.reads(), 1)
  await t.confirm() // its one button closes it
  assert.deepEqual([t.posts.length, t.reads()], [1, 2])
})

test('a lost answer stays in the dialog, and pressing again finishes it', async () => {
  let turn = 0
  const t = await track(() => { if (!turn++) throw noAnswer(true); return { ok: true } })
  await t.page.click('withdraw')
  await t.confirm()
  assert.match(t.page.text, /chưa rõ đề nghị đã được rút lại hay chưa/)
  await t.confirm()
  assert.equal(t.posts.length, 2)
  assert.equal(t.page.text.includes('chưa rõ'), false)
})

test('beside taking back, one sentence says that this is how a sent request is corrected', async () => {
  const t = await track(() => ({}), () => ({ ...timeline(open)!, processKey: 'xac-nhan-sinh-vien' }))
  assert.match(t.page.text, /Rút lại đề nghị[\s\S]*Muốn sửa hoặc thêm gì\? Rút lại rồi gửi lại, nội dung được điền sẵn\./)
  const stopped = await track(() => ({}), () => ({ ...timeline(open)!, processKey: 'da-ngung' }))
  assert.ok(stopped.page.el('withdraw'))
  assert.match(stopped.page.text, /Muốn sửa hoặc thêm gì, hãy nhờ .* yêu cầu bổ sung\./, 'it cannot be sent again')
})
