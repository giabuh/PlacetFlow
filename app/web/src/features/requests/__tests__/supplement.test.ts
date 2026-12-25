// SPDX-License-Identifier: Apache-2.0
// What is asked of the sender is answered on the page of the request.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { taskDetail, timeline } from '../../../../dev/fixtures.ts'
import { apiError } from '../../../core/api-error.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { parseRoute } from '../../../core/router.ts'
import { answers, closedStep } from '../step-answers.ts'

afterEach(() => { answers.clear(); closedStep.value = '' })
const asked = timeline('pi-2')!, running = { ...asked, taskId: null, running: true, status: 'Hồ sơ đang được xử lý' }

async function open(press: () => unknown = () => ({ ok: true }), broken = false) {
  const posts: { values: Record<string, string>; reply?: string }[] = []
  let done = false
  const page = await mountSfc('features/requests/RequestTrack.vue', { id: 'pi-2', busy: '',
    callApi: async (path: string, o?: { method?: string; body?: unknown }) => {
      if (o?.method === 'POST') { posts.push(structuredClone(o.body) as typeof posts[0]); const r = await press(); done = true; return r }
      if (path.startsWith('/tasks/')) { if (broken) throw new Error('Mất kết nối'); return taskDetail('task-supp') }
      return done ? running : asked
    },
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [REFRESH]: async () => {}, [RELOAD]: ref(0), [NAVIGATE]: () => {}, [ROUTE]: ref(parseRoute('#/de-nghi/pi-2')) } })
  const rest = async () => { for (let i = 0; i < 8; i++) await page.settle() }
  await rest()
  const type = async (id: string, value: string) => { (page.need(id).props['onUpdate:modelValue'] as (v: string) => void)(value); await rest() }
  return { page, posts, rest, type, mend: () => { broken = false } }
}

test('the page says who asks for what, and holds the form; sending says so and shows what comes next', async () => {
  const { page, posts, rest, type } = await open()
  assert.match(page.text, /Trần Thị Bình cần bạn bổ sung[\s\S]*Bạn ghi rõ phường cư trú hiện tại/)
  assert.equal(page.text.match(/Bạn ghi rõ phường cư trú hiện tại/g)!.length, 3, 'the sentence, the step, and beside the box for the answer')
  assert.match(page.text, /Người duyệt hỏi\s*Bạn ghi rõ phường cư trú hiện tại\.\s*Trả lời người duyệt/)
  await type('f-note', 'Phường Bến Thành')
  await page.press('Gửi bổ sung')
  await rest()
  assert.equal(posts[0]!.values.note, 'Phường Bến Thành')
  assert.equal('reply' in posts[0]!, false)
  assert.match(page.text, /Đã gửi bổ sung\./)
  assert.match(page.text, /Đã nhận phần bổ sung, hệ thống đang kiểm tra.*Sau đó Trần Thị Bình xem lại\. Bạn chưa cần làm gì\./)
  assert.equal(page.el('f-note'), null)
  page.unmount()
})

test('the page left open learns who took the request, and what came of it, by itself', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] })
  const wait = { nextAction: 'wait', label: 'Đang xử lý' } as const
  let now: Record<string, unknown> = running
  const page = await mountSfc('features/requests/RequestTrack.vue', { id: 'pi-2', busy: '', callApi: async () => now,
    provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() }, [REFRESH]: async () => {}, [RELOAD]: ref(0), [NAVIGATE]: () => {}, [ROUTE]: ref(parseRoute('#/de-nghi/pi-2')) } })
  const after = async (ms: number) => { t.mock.timers.tick(ms); for (let i = 0; i < 8; i++) await page.settle() }
  await after(0)
  now = { ...running, running: false, status: 'Trưởng phòng duyệt', guidance: { ...wait, summary: 'Đang chờ', holder: { name: 'Trưởng phòng' } } }
  await after(5_000)
  assert.match(page.text, /Trưởng phòng đang xem/)
  // The server hands it on a moment later: the sender was the only approver.
  now = { ...now, guidance: { ...wait, summary: 'Đang chờ Ban Giám đốc', holder: { name: 'Ban Giám đốc', instead: 'Trưởng phòng' } } }
  await after(8_000)
  assert.match(page.text, /Ban Giám đốc đang xem .*thay Trưởng phòng/)
  now = { ...now, done: true, status: 'Đã duyệt', guidance: undefined }
  await after(60_000)
  assert.doesNotMatch(page.text, /đang xem/)
  page.unmount()
})

test('a supplement with nothing changed is asked about once; a word to the reviewer is an answer', async () => {
  const same = await open()
  await same.page.press('Gửi bổ sung')
  await same.rest()
  assert.equal(same.posts.length, 0)
  assert.match(same.page.text, /Bạn chưa sửa mục nào/)
  await same.page.press('Vẫn gửi')
  await same.rest()
  assert.equal(same.posts.length, 1)
  same.page.unmount()
  const told = await open()
  await told.type('f-tra-loi', 'Em đã nộp bản giấy')
  await told.page.press('Gửi bổ sung')
  await told.rest()
  assert.equal(told.posts[0]!.reply, 'Em đã nộp bản giấy')
  told.page.unmount()
})

test('what was typed is there again after leaving, the word to the reviewer too', async () => {
  const first = await open()
  await first.type('f-note', 'Phường 7')
  await first.type('f-tra-loi', 'Em gửi sau')
  first.page.unmount()
  const again = await open()
  assert.equal(again.page.need('f-note').value, 'Phường 7')
  assert.equal(again.page.need('f-tra-loi').value, 'Em gửi sau')
  again.page.unmount()
})

test('a form that does not open says so beside the question and can be asked for again; a refused one keeps what was typed', async () => {
  const failed = await open(undefined, true)
  assert.match(failed.page.text, /cần bạn bổ sung[\s\S]*Chưa mở được phần bổ sung: Mất kết nối/)
  failed.mend()
  await failed.page.press('Thử lại')
  await failed.rest()
  assert.ok(failed.page.el('f-note'))
  failed.page.unmount()
  const refused = await open(() => { throw apiError(400, { message: 'Quá dài' }) })
  await refused.type('f-note', 'Dài')
  await refused.page.press('Gửi bổ sung')
  await refused.rest()
  assert.match(refused.page.text, /Quá dài/)
  assert.equal(refused.page.need('f-note').value, 'Dài')
  refused.page.unmount()
})
