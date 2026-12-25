// SPDX-License-Identifier: Apache-2.0
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { taskDetail } from '../../../../dev/fixtures.ts'
import { apiError } from '../../../core/api-error.ts'
import { RUN } from '../../../core/run.ts'
import { forgetForms } from '../keep-forms.ts'
import { answersOf, finishedHere } from '../step-answers.ts'

beforeEach(() => forgetForms())
const open = async (callApi: (path: string) => unknown, props: object = {}) => {
  const page = await mountSfc('features/requests/TaskPage.vue', { id: 'task-1', task: null, next: '#/viec/b', busy: '', callApi: async (p: string) => callApi(p), provide: { [RUN]: async (_: string, fn: () => unknown) => { await fn() } }, ...props } as Parameters<typeof mountSfc>[1])
  for (let i = 0; i < 4; i++) await page.settle()
  return page
}

test('a step somebody else finished is no error: it says so and offers the next one', async () => {
  for (const status of [403, 404]) {
    const page = await open(() => { throw apiError(status, { code: 'TASK_CLOSED', message: 'x' }) })
    assert.match(page.text, /Việc này không còn chờ bạn/)
    assert.equal(page.need('viec-tiep').props.href, '#/viec/b')
    assert.ok(!page.find((p) => p.role === 'alert'))
    page.unmount()
  }
  const back = await open(() => { throw apiError(404, { code: 'CASE_WITHDRAWN', message: 'Người gửi đã rút lại hồ sơ này nên không cần xử lý nữa.' }) }, { next: undefined })
  assert.match(back.text, /Người gửi đã rút lại hồ sơ này/)
  assert.equal(back.el('viec-tiep'), null)
  back.unmount()
})

test('whoever finished the step a moment ago is not told that a colleague did', async () => {
  finishedHere.add('task-1')
  try {
    const page = await open(() => { throw apiError(404, { code: 'TASK_CLOSED', message: 'x' }) })
    assert.match(page.text, /Bạn vừa xong việc này[\s\S]*đã được ghi nhận/)
    assert.doesNotMatch(page.text, /người khác/)
    assert.equal(page.need('viec-tiep').props.href, '#/viec/b')
    page.unmount()
  } finally { finishedHere.clear() }
})

test('a step that could not be read can be tried again; meanwhile the page has its shape', async () => {
  let up = false
  const page = await open(() => { if (!up) throw apiError(503, { message: 'Hệ thống bận' }); return taskDetail('task-1') })
  assert.match(page.text, /Chưa mở được hồ sơ này: Hệ thống bận/)
  up = true
  await page.press('Thử lại')
  assert.doesNotMatch(page.text, /Hệ thống bận/)
  page.unmount()
  const waiting = await open(() => new Promise(() => {}))
  assert.match(waiting.text, /Đang mở/)
  waiting.unmount()
})

test("the sender's own supplement is answered on the page of the request", async () => {
  const to: string[] = []
  const page = await open(() => ({ ...taskDetail('task-supp'), processInstanceId: 'pi-2' }), { onRequest: (id: string) => { to.push(id) } })
  assert.deepEqual(to, ['pi-2'])
  assert.doesNotMatch(page.text, /Gửi bổ sung/)
  page.unmount()
})

test('what is kept of a step does not carry the name only the list gave', async () => {
  const page = await open((path) => path === '/tasks/task-1' ? { ...taskDetail('task-staff-0'), id: 'task-1', title: undefined } : {}, { title: 'TS-001 An' })
  ;(page.need('f-lop').props['onUpdate:modelValue'] as (v: string) => void)('A1')
  await page.settle()
  assert.equal(answersOf('task-1')!.title, '')
  assert.equal(answersOf('task-1')!.values.lop, 'A1')
  page.unmount()
})
