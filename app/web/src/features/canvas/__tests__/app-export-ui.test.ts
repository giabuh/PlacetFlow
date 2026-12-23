// SPDX-License-Identifier: Apache-2.0
// Sharing an application: the person reads what leaves before there is a file.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import { templates } from '../../../../../server/studio/templates.ts'

const open = (graph = instantiate(templates[1], 'quan-ly', 'nhan-vien', ['kho', 'kho'])) => mountSfc('features/canvas/components/AppExportDialog.vue', { spec: null, inline: true, graph, slug: 'nhap-kho', version: '1.0.0', roles: [{ ma: 'kho' }, { ma: 'ke-toan' }] })
const button = (page: Awaited<ReturnType<typeof open>>) => page.need('app-pack-next')

test('the text of the package is shown first, and again after a change', async () => {
  const page = await open()
  await page.settle()
  assert.ok(page.text.includes('Xem nội dung gói') && !page.text.includes('Tải application.json'))
  await page.click('app-pack-next')
  for (const s of ['Nơi cài đặt đọc được', templates[1].name, 'Toàn bộ tệp', 'Tải application.json']) assert.ok(page.text.includes(s), s)
  const input = page.need('app-pack-version');
  (input.props['onUpdate:modelValue'] as (v: string) => void)('1.0.1')
  await page.settle()
  assert.ok(!page.text.includes('Nơi cài đặt đọc được'))
  assert.ok(button(page))
})

test('a code of another group of the organization stops the export', async () => {
  const graph = instantiate(templates[1], 'quan-ly', 'nhan-vien', ['kho', 'kho'])
  const start = graph.nodes.find((n) => n.kind === 'start')!
  start.props.fields.push({ id: 'noiNhan', name: 'Nơi nhận', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] })
  graph.process.workspace!.pages.push({ id: 'rieng', kind: 'custom', title: 'Trang riêng', audience: [], nav: true, blocks: [{ id: 'chu', type: 'text', text: 'x', when: [{ field: start.props.fields[0].id, op: 'eq', value: 'ke-toan' }] }] })
  const page = await open(graph)
  await page.settle()
  await page.click('app-pack-next')
  assert.ok(page.text.includes('Trang “Trang riêng” dùng mã nhóm “ke-toan”'))
  assert.ok(!page.text.includes('Tải application.json'))
})
