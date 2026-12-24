// SPDX-License-Identifier: Apache-2.0
// The administration list says of each process the way a case goes, one state, what is open and what can be done with it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { AdminProcessRow } from '../../../../../server/workflow/types.ts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'
import { actionsOf, adminRows, canvasOf, factsOf, stateOf, type StudioRow } from '../admin-apps.ts'

const process = (key: string, more: Partial<AdminProcessRow> = {}): AdminProcessRow => ({ key, name: key, version: 3, deployedAt: '2026-10-01T00:00:00Z', running: 0, managers: [], way: 'Nhân viên gửi → Phòng Hành chính duyệt', stopped: false, hasSpec: false, health: null, ...more })
const studio = (id: string, more: Partial<StudioRow> = {}): StudioRow => ({ id, name: 'App ' + id[0], kind: 'app', active: 2, revision: 2, pages: 0, edited: false, way: null, ...more })
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const KEY_A = 'pfapp-aaaaaaaaaaaa4aaa'

const ok = { deadLetters: 0, oldestReviewDays: null }

test('a process, its own application and a draft nobody uses yet are one list, and each opens on the canvas', () => {
  const rows = adminRows([process('mua-sam'), process('cap-phat', { app: { pages: 2 } }), process(KEY_A, { app: { pages: 1 } })],
    [studio(A, { edited: true, pages: 3 }), studio(B, { active: null, revision: 1, pages: 5 }), studio(C, { kind: 'enrollment' })])
  assert.deepEqual(rows.map((r) => [r.name, r.draft]), [['mua-sam', false], ['cap-phat', false], [KEY_A, false], ['App b', true]])
  assert.deepEqual(canvasOf(rows[1]!, 'flow'), ['canvasOpen', { key: 'cap-phat' }, {}])
  assert.deepEqual(canvasOf(rows[1]!, 'app'), ['canvasOpen', { key: 'cap-phat' }, { xem: 'giao-dien' }])
  assert.deepEqual(canvasOf(rows[2]!, 'app'), ['canvas', {}, { 'ung-dung': A, xem: 'giao-dien' }])
  assert.match(factsOf(rows[2]!), /Có sửa đổi chưa đưa vào sử dụng/)
})

test('a first publication that did not finish is still a draft', () => {
  const [row, ...more] = adminRows([process(KEY_A)], [studio(A, { active: null })])
  assert.deepEqual([stateOf(row!).text, more.length], ['Bản nháp', 0])
})

test('one state per row: what needs somebody first, and a stopped one that also needs somebody still says it is stopped', () => {
  const of = (more: Partial<AdminProcessRow>) => adminRows([process('x', { health: ok, ...more })], [])[0]!
  assert.equal(stateOf(of({})).text, 'Đang dùng')
  assert.deepEqual(stateOf(of({ health: { deadLetters: 2, oldestReviewDays: 9 }, refusals: ['x'], stopped: true })), { tone: 'bad', text: 'Có việc bị kẹt (2)' })
  assert.match(factsOf(of({ health: { deadLetters: 2, oldestReviewDays: 9 }, stopped: true })), /Đã ngừng nhận/)
  assert.equal(stateOf(of({ refusals: ['x'], stopped: true })).text, 'Cần sửa trước lần cập nhật sau')
  assert.equal(stateOf(of({ stopped: true })).text, 'Đã ngừng nhận')
  assert.equal(stateOf(of({ health: { deadLetters: 0, oldestReviewDays: 3 } })).text, 'Đang dùng')
  assert.match(stateOf(of({ health: { deadLetters: 0, oldestReviewDays: 4 } })).text, /4 ngày/)
  assert.match(factsOf(of({ health: null })), /Chưa đọc được tình trạng/)
})

test('the menu offers what the server would accept', () => {
  const ids = (deployed: AdminProcessRow[], mine: StudioRow[] = []) => actionsOf(adminRows(deployed, mine)[0]!).map((x) => x.id)
  assert.deepEqual(ids([process('mua-sam')]), ['flow', 'app', 'impact', 'stop'])
  assert.deepEqual(ids([process('mua-sam', { version: 1, stopped: true })]), ['flow', 'app', 'resume'])
  assert.deepEqual(ids([process(KEY_A)], [studio(A)]), ['flow', 'app', 'impact', 'stop'])
  assert.deepEqual(ids([process(KEY_A)]), ['flow', 'app', 'impact'], 'somebody else made it')
  assert.deepEqual(ids([process('x', { version: 1, refusals: ['y'], health: { deadLetters: 1, oldestReviewDays: null } })]), ['flow', 'app', 'fix', 'stop'])
  assert.deepEqual(ids([], [studio(B, { active: null })]), ['flow', 'app', 'drop'])
})

type Sent = [method: string, path: string, body?: unknown]
async function mount(answers: Record<string, unknown>, went: unknown[] = []) {
  const sent: Sent[] = []
  const page = await mountSfc('features/workflow/Admin.vue', { username: 'an',
    callApi: async (path: string, options: { method?: string; body?: unknown } = {}) => {
      if (options.method) sent.push([options.method, path, options.body])
      const found = answers[path] ?? []
      if (found instanceof Error) throw found
      return found
    },
    provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: (...to: unknown[]) => { went.push(to) } } })
  // Opens the menu of a row and presses one of its entries.
  const menu = async (name: string, item: string) => { (page.find((p) => p['aria-label'] === 'Thao tác khác với ' + name && p['aria-haspopup'])!.props.onClick as () => void)(); await page.settle(); await page.press(item) }
  return { page, sent, menu }
}

test('a row says the way a case goes and what is open; its name and its menu open it, and no code is shown', async () => {
  const went: unknown[] = []
  const { page, menu } = await mount({ '/admin/processes': [process('cap-phat', { name: 'Cấp phát', running: 3, health: ok })], '/admin/studio': [studio(B, { active: null })] }, went)
  assert.match(page.text, /Nhân viên gửi → Phòng Hành chính duyệt/)
  assert.match(page.text, /3 hồ sơ đang xử lý/)
  assert.doesNotMatch(page.text, /cap-phat/)
  assert.ok(page.find((p) => p.href === '#/quan-ly/khung-ve/cap-phat' || String(p.href).includes('cap-phat')))
  await menu('Cấp phát', 'Sửa giao diện')
  await menu('App b', 'Sửa quy trình')
  assert.deepEqual(went, [['canvasOpen', { key: 'cap-phat' }, { xem: 'giao-dien' }], ['canvas', {}, { 'ung-dung': B }]])
})

test('stopping asks first and says what happens to the open cases; taking cases again does not ask', async () => {
  const answers = { '/admin/processes': [process('cap-phat', { name: 'Cấp phát', running: 3 }), process('mua', { name: 'Mua', stopped: true })] }
  const { page, sent, menu } = await mount(answers)
  await menu('Cấp phát', 'Ngừng nhận hồ sơ mới')
  assert.match(page.text, /3 hồ sơ đang xử lý vẫn đi tiếp/)
  assert.deepEqual(sent, [])
  await page.press('Ngừng nhận')
  await menu('Mua', 'Nhận hồ sơ mới trở lại')
  assert.deepEqual(sent, [['POST', '/admin/processes/cap-phat/intake', { open: false }], ['POST', '/admin/processes/mua/intake', { open: true }]])
})

test('deleting a draft asks first, and a refusal stays in the dialog with its reason', async () => {
  const answers: Record<string, unknown> = { '/admin/studio': [studio(B, { active: null, revision: 4 })] }
  const { page, sent, menu } = await mount(answers)
  await menu('App b', 'Xóa bản nháp')
  assert.match(page.text, /không lấy lại được/)
  answers['/admin/studio/' + B + '?revision=4'] = new Error('Bản nháp đã thay đổi.')
  await page.press('Xóa bản nháp')
  assert.match(page.text, /Bản nháp đã thay đổi\./)
  delete answers['/admin/studio/' + B + '?revision=4']
  answers['/admin/studio'] = []
  await page.press('Xóa bản nháp')
  assert.equal(sent.length, 2)
  assert.doesNotMatch(page.text, /App b/)
})

test('a release that would be refused today is marked, with the reason and the way to the canvas', async () => {
  const went: unknown[] = [], why = 'Đường "Hết giờ" của bước "Duyệt" dẫn tới bước "Ghi" khi chưa ai duyệt'
  const { page } = await mount({ '/admin/processes': [process('cap-phat', { refusals: [why] }), process('mua-sam')], '/admin/studio': [] }, went)
  assert.doesNotMatch(page.text, /Hết giờ/)
  assert.equal(page.text.match(/Cần sửa/g)?.length, 1)
  await assert.rejects(page.press('Xem điểm cần sửamua-sam'))
  await page.press('Xem điểm cần sửacap-phat')
  assert.match(page.text, /Hết giờ/)
  await page.press('Mở để sửa')
  assert.deepEqual(went, [['canvasOpen', { key: 'cap-phat' }, {}]])
})

test('when the drafts cannot be read the deployed ones stay and the page says so', async () => {
  const { page } = await mount({ '/admin/processes': [process('cap-phat')], '/admin/studio': new Error('503') })
  assert.match(page.text, /cap-phat/)
  assert.match(page.text, /Chưa tải được các bản nháp/)
})

test('a list that failed says so with a way to try again, never that there is nothing', async () => {
  const answers: Record<string, unknown> = { '/admin/processes': new Error('Mất kết nối') }
  const { page } = await mount(answers)
  assert.match(page.text, /Chưa tải được danh sách quy trình: Mất kết nối/)
  assert.doesNotMatch(page.text, /Chưa có quy trình nào/)
  answers['/admin/processes'] = [process('cap-phat')]
  await page.press('Thử lại')
  assert.match(page.text, /cap-phat/)
  assert.doesNotMatch(page.text, /Mất kết nối/)
})

test('with nothing deployed the page says how to begin, with one button', async () => {
  const { text } = (await mount({})).page
  assert.match(text, /Chưa có quy trình nào/)
  assert.equal(text.match(/Tạo quy trình(?! đầu)/g)?.length, 1)
})
