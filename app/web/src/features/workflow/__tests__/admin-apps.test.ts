// SPDX-License-Identifier: Apache-2.0
// The administration list tells applications from plain processes, drafts from what is in use, and opens both views of the canvas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { AdminProcessRow } from '../../../../../server/workflow/types.ts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'
import { adminRows, canvasOf, releaseOf, type StudioRow } from '../admin-apps.ts'

const process = (key: string, more: Partial<AdminProcessRow> = {}): AdminProcessRow => ({ key, name: key, version: 3, deployedAt: '2026-10-01T00:00:00Z', running: 0, managers: [], hasSpec: false, health: null, ...more })
const studio = (id: string, more: Partial<StudioRow> = {}): StudioRow => ({ id, name: 'App ' + id[0], kind: 'app', active: 2, revision: 2, pages: 0, edited: false, ...more })
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const KEY_A = 'pfapp-aaaaaaaaaaaa4aaa'

test('a process, its own application and a draft nobody published each say what they are', () => {
  const rows = adminRows([process('mua-sam'), process('cap-phat', { app: { pages: 2 } }), process(KEY_A, { app: { pages: 1 } })],
    [studio(A, { edited: true, pages: 3 }), studio(B, { active: null, revision: 1, pages: 5 }), studio(C, { kind: 'enrollment' })])
  assert.deepEqual(rows.map((r) => [r.name, r.pages, r.draft, releaseOf(r)]), [
    ['mua-sam', null, false, 'Bản 3'],
    ['cap-phat', 2, false, 'Bản 3'],
    [KEY_A, 1, false, 'Bản 2 · có bản nháp mới hơn'],
    ['App b', 5, true, 'Bản nháp, chưa xuất bản'],
  ])
  assert.deepEqual(canvasOf(rows[1]!, 'flow'), ['canvasOpen', { key: 'cap-phat' }, {}])
  assert.deepEqual(canvasOf(rows[1]!, 'app'), ['canvasOpen', { key: 'cap-phat' }, { xem: 'giao-dien' }])
  assert.deepEqual(canvasOf(rows[2]!, 'app'), ['canvas', {}, { 'ung-dung': A, xem: 'giao-dien' }])
})

test('after a rollback the list does not claim a newer draft', () => {
  const [row] = adminRows([process(KEY_A)], [studio(A, { active: 1, revision: 3 })])
  assert.equal(releaseOf(row!), 'Bản 1')
})

test('a first publication that did not finish is still a draft', () => {
  const [row, ...more] = adminRows([process(KEY_A)], [studio(A, { active: null })])
  assert.deepEqual([row!.draft, releaseOf(row!), more.length], [true, 'Bản nháp, chưa xuất bản', 0])
})

const mount = (answers: Record<string, unknown>, went: unknown[] = []) => mountSfc('features/workflow/Admin.vue', { username: 'an', roles: [],
  callApi: async (path: string) => { const found = answers[path] ?? []; if (found instanceof Error) throw found; return found },
  provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: (...to: unknown[]) => { went.push(to) } } })

test('each row opens the canvas on the workflow or on the pages; a draft offers nothing about running cases', async () => {
  const went: unknown[] = []
  const page = await mount({ '/admin/processes': [process('cap-phat', { app: { pages: 2 } })], '/admin/studio': [studio(B, { active: null })] }, went)
  assert.match(page.text, /2 trang tự sắp xếp/)
  await page.press('Giao diệncap-phat')
  await page.press('Quy trìnhApp b')
  assert.deepEqual(went, [['canvasOpen', { key: 'cap-phat' }, { xem: 'giao-dien' }], ['canvas', {}, { 'ung-dung': B }]])
  await assert.rejects(page.press('Tác độngApp b'))
})

test('a release that would be refused today is marked, with the reason and the way to the canvas', async () => {
  const went: unknown[] = [], why = 'Đường "Hết giờ" của bước "Duyệt" dẫn tới bước "Ghi" khi chưa ai duyệt'
  const page = await mount({ '/admin/processes': [process('cap-phat', { refusals: [why] }), process('mua-sam')], '/admin/studio': [] }, went)
  assert.doesNotMatch(page.text, /Hết giờ/)
  assert.equal(page.text.match(/Cần sửa/g)?.length, 2, 'one row, as a table and as a card')
  await assert.rejects(page.press('Xem điểm cần sửamua-sam'))
  await page.press('Xem điểm cần sửacap-phat')
  assert.match(page.text, /Hết giờ/)
  await page.press('Mở trên khung vẽ')
  assert.deepEqual(went, [['canvasOpen', { key: 'cap-phat' }, {}]])
})

test('when the drafts cannot be read the deployed ones stay and the page says so', async () => {
  const page = await mount({ '/admin/processes': [process('cap-phat')], '/admin/studio': new Error('503') })
  assert.match(page.text, /cap-phat/)
  assert.match(page.text, /Chưa tải được các bản nháp ứng dụng/)
})

test('with nothing deployed the page says how to begin', async () => {
  assert.match((await mount({})).text, /Chưa có ứng dụng nào/)
})
