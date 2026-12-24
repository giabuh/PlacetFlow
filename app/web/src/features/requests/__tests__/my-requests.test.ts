// SPDX-License-Identifier: Apache-2.0
// The list of what a person sent: what each row offers, and that the address keeps the filter and the page.
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { requests } from '../../../../dev/fixtures.ts'
import { NAVIGATE, ROUTE } from '../../../core/run.ts'
import { drafts, newDraft } from '../start.ts'

const PROCESS = { id: 'xac-nhan-sinh-vien:1', key: 'xac-nhan-sinh-vien', name: 'Giấy xác nhận', fields: [] }
async function mount(props: object = {}, query: Record<string, string> = {}) {
  const went: unknown[][] = []
  const page = await mountSfc('features/requests/MyRequests.vue', { requests: requests(), processes: [PROCESS], busy: '', ...props,
    provide: { [NAVIGATE]: (...a: unknown[]) => went.push(a), [ROUTE]: ref({ name: 'mine', params: {}, query }) } } as Parameters<typeof mountSfc>[1])
  await page.settle()
  return { page, went }
}
afterEach(() => drafts.clear())

test('what waits for the sender is first, with its question and one button; what only runs has none', async () => {
  const { page } = await mount()
  assert.match(page.text, /hoãn nghĩa vụ quân sự[\s\S]*Cần bạn bổ sung[\s\S]*Cần bổ sung: Bạn ghi rõ phường[\s\S]*Phòng CTSV đang xem/)
  assert.equal(page.need('supplement-pi-2').props.href, '#/de-nghi/pi-2')
  assert.equal(page.need('case-pi-1').props.href, '#/de-nghi/pi-1')
  assert.ok(!page.el('supplement-pi-1') && !page.el('paper-pi-1'))
  assert.match(page.text, /Lý do: Đã cấp 1 giấy trong học kỳ này/)
  assert.doesNotMatch(page.text, /Theo dõi/)
})

test('the paper opens from its row, the newest one; a failure is said in the row', async () => {
  const asked: string[] = []
  let fail = false
  const { page } = await mount({ callApi: async (path: string) => { asked.push(path); if (fail) throw new Error('Mất kết nối'); return path.endsWith('/timeline') ? { documentId: 'moi' } : new Blob(['x'], { type: 'text/plain' }) } })
  const before = globalThis.window
  globalThis.window = { open: () => null } as unknown as typeof window
  try {
    fail = true
    await page.click('paper-pi-3')
    await page.settle()
    assert.match(page.text, /Chưa mở được văn bản: Mất kết nối/)
    fail = false
    asked.length = 0
    await page.click('paper-pi-3')
    for (let i = 0; i < 4; i++) await page.settle()
    assert.deepEqual(asked, ['/requests/pi-3/timeline', '/documents/moi/pdf'])
  } finally { globalThis.window = before }
})

test('the button names the paper as the form promised it', async () => {
  const named = await mount({ processes: [{ ...PROCESS, document: 'Phiếu phê duyệt' }] }), unknown = await mount({ processes: [] })
  assert.match(named.page.text, /Xem Phiếu phê duyệt/)
  assert.match(unknown.page.text, /Xem văn bản/)
})

test('the filter and the page are read from the address and written to it', async () => {
  const { page, went } = await mount({}, { loc: 'da-xong', 'quy-trinh': '' })
  assert.doesNotMatch(page.text, /hoãn nghĩa vụ quân sự/)
  await page.click('mine-running')
  assert.deepEqual(went.at(-1), ['mine', {}, { loc: 'dang-xu-ly', 'quy-trinh': '', trang: undefined }])
  const second = await mount({}, { trang: '2' })
  assert.match(second.page.text, /Hiển thị 11–13 trên 13/)
})

test('nothing sent yet leads to the first one; a half-filled form is one press away', async () => {
  assert.equal((await mount({ requests: [] })).page.need('create-first').props.href, '#/quy-trinh')
  assert.equal((await mount({ requests: [], processes: [] })).page.el('create-first'), null)
  newDraft({ id: 'xac-nhan-sinh-vien:1', key: 'xac-nhan-sinh-vien', fields: [] })
  drafts.get('xac-nhan-sinh-vien')!.values.note = 'Em ở phường 7'
  const { page } = await mount()
  assert.match(page.text, /đang điền dở: Giấy xác nhận/)
  assert.equal(page.need('draft-xac-nhan-sinh-vien').props.href, '#/quy-trinh/xac-nhan-sinh-vien')
})

test('older ones come on request', async () => {
  let more = 0
  const { page } = await mount({ more: true, onMore: () => { more++ } })
  assert.match(page.text, /Đang hiện 13 đề nghị gần nhất/)
  await page.click('mine-more')
  assert.equal(more, 1)
  assert.equal((await mount()).page.el('mine-more'), null)
})

test('the approved, the refused and the rest each have their filter, an old address still works, and a line says the amount', async () => {
  const base = requests()[0]!
  const row = (id: string, status: string, over = {}) => ({ ...base, process_instance_id: id, title: 'Mua ' + id, process: 'Đề nghị mua sắm', status, done: true, running: false, amount: null, comment: null, guidance: { summary: '', nextAction: 'done', label: '' }, ...over })
  const list = [row('a', 'Đã duyệt', { amount: 96_000_000 }), row('b', 'Hoàn thành'), row('c', 'Từ chối'), row('d', 'Đã rút lại'), row('e', 'Trưởng phòng duyệt', { done: false })]
  const shown = async (loc?: string) => { const { page } = await mount({ requests: list }, loc ? { loc } : {}); return { text: page.text, ids: ['a', 'b', 'c', 'd', 'e'].filter((id) => page.el('case-' + id)).join('') } }
  assert.match((await shown()).text, /96\.000\.000 đ/)
  assert.deepEqual([(await shown('da-duyet')).ids, (await shown('tu-choi')).ids, (await shown('khac')).ids, (await shown('dang-xu-ly')).ids, (await shown('da-xong')).ids], ['ab', 'c', 'd', 'e', 'abcd'])
  assert.doesNotMatch((await mount({ requests: list.slice(0, 3) })).page.text, /Đã rút, đã hủy/)
  assert.match((await shown()).text, /Đã rút, đã hủy/)
  assert.doesNotMatch((await shown()).text, /thu hồi|Khác/)
  assert.match((await mount({ requests: [...list, row('g', 'Đã thu hồi')] })).page.text, /Đã rút, đã hủy, đã thu hồi/)
  assert.match((await mount({ requests: [list[4]!] }, { loc: 'da-duyet' })).page.text, /Không có đề nghị nào được duyệt/)
})

test('a row says how long somebody else has had it; the late one comes before the rest and says so', async () => {
  const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString()
  const base = requests().find((r) => !r.done && !r.taskId && !r.running)!
  const row = (id: string, over = {}) => ({ ...base, process_instance_id: id, title: 'Mua ' + id, waitingSince: ago(30), overdue: false, ...over })
  const { page } = await mount({ requests: [row('moi'), row('lau', { waitingSince: ago(150), overdue: true }), row('chay', { running: true, waitingSince: null }), row('toi', { taskId: 't', guidance: { ...base.guidance, nextAction: 'supplement' } })] })
  assert.match(page.text, /Mua toi[\s\S]*Mua lau[\s\S]*chờ 6 ngày, chậm hơn thường lệ[\s\S]*Mua moi[\s\S]*chờ 1 ngày/)
  assert.deepEqual([page.el('waits-chay'), page.el('waits-toi')], [null, null])
})

test('an empty page says what belongs here and leads to the work of others', async () => {
  const { page } = await mount({ requests: [] })
  assert.match(page.text, /Trang này chỉ có đề nghị bạn gửi\. Việc người khác gửi tới bạn ở Việc cần làm/)
  assert.equal(page.need('to-tasks').props.href, '#/viec')
})
