// SPDX-License-Identifier: Apache-2.0
// The portal: the viewer's applications first, and something to do next when there is none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { apiError } from '../../../core/api-error.ts'
import { RELOAD, RUN } from '../../../core/run.ts'
import type { WorkspaceSummary } from '../../../../../server/workspaces/types.ts'

const app = (over: Partial<WorkspaceSummary> = {}): WorkspaceSummary => ({ key: 'nhap-kho', name: 'Nhập kho', subject: 'Phiếu nhập', create: 'Tạo phiếu nhập', palette: 'teal', waiting: 2, canStart: true, manage: false, ...over })
const mount = (answer: unknown, { roles = ['nhan-vien'], ...props }: Record<string, unknown> & { roles?: string[] } = {}) => mountSfc('features/integrations/Apps.vue', {
  navContext: { roles, reviewer: false }, user: { name: 'An' }, taskCount: 0,
  callApi: async (path: string) => { if (path !== '/workspaces') return { apps: [] }; if (answer instanceof Error) throw answer; return answer },
  provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) }, ...props })

test('an application shows its subject, its colour, the waiting work and one main action', async () => {
  const page = await mount([app(), app({ key: 'cap-phat', name: 'Cấp phát', subject: 'Cấp phát', palette: 'indigo', waiting: 0 })])
  assert.match(page.text, /Phiếu nhập/)
  assert.equal(page.need('app-nhap-kho').props['data-accent'], 'teal')
  assert.equal(page.need('app-main-nhap-kho').props.href, '#/ung-dung/nhap-kho')
  assert.match(page.text, /Xử lý 2 việc/)
  assert.equal(page.need('app-main-cap-phat').props.href, '#/ung-dung/cap-phat/create')
  assert.equal(page.text.match(/Cấp phát/g)?.length, 2, 'the heading and the button read aloud; a subject that repeats the name is not written again')
})

test('without an application the page says what happens next, and an administrator can make one', async () => {
  for (const none of [[], apiError(403, { message: 'Không có quyền' }), apiError(404, { message: 'Không có' })]) {
    const page = await mount(none)
    assert.match(page.text, /Bạn chưa có ứng dụng nào/)
    assert.equal(page.el('apps-retry'), null)
    assert.equal(page.el('apps-create'), null)
  }
  assert.equal((await mount([], { roles: ['quan-tri-quy-trinh'] })).need('apps-create').props.href, '#/khung-ve')
})

test('an administrator who already has applications can make another from the same page; nobody else is offered it', async () => {
  assert.equal((await mount([app()], { roles: ['quan-tri-quy-trinh'] })).need('apps-create').props.href, '#/khung-ve')
  assert.equal((await mount([app()])).el('apps-create'), null)
})

test('a failed read is an error with a way to try again, not an empty list; known applications stay', async () => {
  const page = await mount(apiError(502, { message: 'Nền tảng từ chối yêu cầu' }))
  assert.doesNotMatch(page.text, /chưa có ứng dụng/)
  assert.match(page.text, /Nền tảng từ chối yêu cầu/)
  assert.ok(page.el('apps-retry'))
  const known = await mount(apiError(502, { message: 'Nền tảng từ chối yêu cầu' }), { navContext: { roles: [], apps: [app()] } })
  assert.ok(known.el('app-nhap-kho'))
})

test('the work of the person that did not load is named in its place; what did load stays', async () => {
  const page = await mount([app()], { problem: { what: 'đề nghị của bạn', failed: 'Mất kết nối', stale: false }, tasks: [{ id: 't1', title: 'Phiếu nhập 7', name: 'Kiểm đếm', process: 'Nhập kho', processKey: 'nhap-kho' }], taskCount: 1 })
  assert.match(page.text, /Chưa tải được đề nghị của bạn: Mất kết nối/)
  assert.match(page.text, /Thử lại/)
  assert.match(page.text, /Phiếu nhập 7/)
})
