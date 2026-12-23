// SPDX-License-Identifier: Apache-2.0
// The last look before a process is put into use: its sentences, what changed, where the dry run ends, and what is one press away.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { thayDoiCompare } from '../../../../dev/fixtures.ts'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { graphFromTemplate } from '../model/app-workspace.ts'
import type { DryRun } from '../model/dry-run.ts'

const graph = graphFromTemplate(applicationTemplates.find((a) => a.id === 'nghi-phep')!, 'hanh-chinh', null, ['giam-doc', 'hanh-chinh'])
const catalog = { roles: [{ ma: 'giam-doc', ten: 'Ban giám đốc' }, { ma: 'hanh-chinh', ten: 'Hành chính' }], sources: [] }
const RUN: DryRun = { left: 0, rows: [{ name: 'Duyệt', tone: 'good', text: 'Được duyệt', tip: '' }] }
const dialog = async (props: Record<string, unknown> = {}) => {
  const page = await mountSfc('features/canvas/components/DeployDialog.vue', { inline: true, graph, catalog, first: true, tryAll: async () => RUN, ...props })
  await page.settle()
  return page
}

test('a first time reads the whole process: who sends, who decides, where an answer leads; then the dry run', async () => {
  const { text } = await dialog()
  assert.match(text, /Quy trình sẽ chạy như sau.*Mọi người.*Ban giám đốc.*duyệt.*Kết quả chạy thử.*Đã thử 1 trường hợp, tất cả đều đi tới kết quả.*Được duyệt/s)
  assert.doesNotMatch(text, /Chi tiết|đang mở|Khác với bản/)
})

test('a dry run that fails can be asked again and does not stand in the way', async () => {
  let down = true
  const page = await dialog({ tryAll: async () => { if (down) throw new Error('Máy chủ đang bận'); return RUN } })
  assert.match(page.text, /Chưa chạy thử được: Máy chủ đang bận/)
  down = false
  await page.press('Thử lại')
  assert.match(page.text, /Đã thử 1 trường hợp/)
  const odd = await dialog({ tryAll: async () => ({ left: 2, rows: [...RUN.rows, { name: 'Từ chối', tone: 'bad', text: 'Từ chối nhưng được duyệt', tip: '' }] }) })
  assert.match(odd.text, /Xem lại các trường hợp được đánh dấu.*2 trường hợp cần bạn điền giá trị/s)
})

test('a later version reads only what changed, with the tables under Chi tiết; what happens to open cases is said', async () => {
  const impact = { ...thayDoiCompare('admin', 'mua-sam', { draft: { baseVersion: 2, graph: { format: 'placetflow-canvas/1' } } }), cau: [{ id: 'a', name: 'Duyệt đơn', before: 'Kho duyệt.', after: 'Ban giám đốc duyệt.' }] }
  const { text } = await dialog({ first: false, impact, running: 12, stopped: true, renamed: true, overwrites: 7, warnings: ['Thiếu tên'] })
  assert.match(text, /Khác với bản đang dùng.*Duyệt đơn.*Trước:.*Kho duyệt\..*Nay:.*Ban giám đốc duyệt\./s)
  assert.match(text, /12 hồ sơ đang mở vẫn theo bản cũ/)
  assert.match(text, /đang ngừng nhận hồ sơ mới.*sẽ nhận trở lại/s)
  assert.match(text, /trang kiểm tra văn bản sẽ hiện tên mới/)
  assert.match(text, /thay thế phiên bản 7/)
  assert.match(text, /Cần lưu ý \(1\).*Thiếu tên.*Chi tiết/s)
  assert.match((await dialog({ first: false, impact: { ...impact, cau: [] } })).text, /Các bước giống bản đang dùng/)
})

test('a comparison that fails still lets it be put into use', async () => {
  const { text } = await dialog({ first: false, impactError: 'Nền tảng từ chối yêu cầu' })
  assert.match(text, /Chưa so sánh được với bản đang dùng \(Nền tảng từ chối yêu cầu\)\. Vẫn đưa vào sử dụng được\./)
  assert.match(text, /Quy trình sẽ chạy như sau/, 'the whole of it, when the difference is unknown')
})

test('afterwards: who can send, and only the ways that work for this person', async () => {
  const props = { inline: true, graph, catalog, processKey: 'pfapp-1', userRoles: ['hanh-chinh'] }
  const page = await mountSfc('features/canvas/components/InUseDialog.vue', props)
  assert.match(page.text, /Mọi người gửi được “Nghỉ phép” từ bây giờ/)
  assert.match(page.text, /Đơn gửi thử là hồ sơ thật/)
  assert.equal(page.need('in-use-app').props.href, '#/ung-dung/pfapp-1')
  const other = structuredClone(graph)
  other.process.starters = ['giam-doc']
  delete other.process.workspace
  const closed = await mountSfc('features/canvas/components/InUseDialog.vue', { ...props, graph: other })
  assert.equal(closed.el('in-use-app') === null, true)
  assert.match(closed.text, /Bạn không thuộc nhóm được gửi/)
})
