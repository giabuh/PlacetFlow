// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { layoutGraph } from '../../ui/flow-layout.js'
import { simplifyGraph } from '../../ui/flow-simplify.js'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, stepNames } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const GRAPH = { start: 's', nodes: [{ id: 's', kind: 'startEvent', name: '' }, { id: 'g', kind: 'exclusiveGateway', name: 'Cần duyệt?' }, { id: 't', kind: 'boundaryEvent', name: '', duration: 'PT2M' }, { id: 'a', kind: 'userTask', name: 'Trưởng nhóm duyệt', review: true }],
  edges: [{ from: 's', to: 'g' }, { from: 'g', to: 'a' }, { from: 'a', to: 't' }] }
const words = readFileSync(new URL('../../../../examples/school-words.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const here = new URL('./', import.meta.url)
const ownFiles = () => [...readdirSync(here).filter((f) => /\.(vue|js)$/.test(f) && !f.endsWith('.test.js')).map((f) => new URL(f, here)),
  ...['../Designer.vue', '../admin-health.js', '../../ui/FlowDiagram.vue', '../../ui/flow-layout.js', '../../ui/UiFormSteps.vue'].map((f) => new URL(f, here))]

test('the designer has no school wording and never says Trường', () => {
  for (const file of ownFiles()) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /(?<!\p{L})trường(?!\p{L})/iu, `${file}: say "mục"`)
    for (const word of words) assert.doesNotMatch(text, new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu'), `${file}: ${word}`)
  }
})

test('a spec lost on upload stays on the screen as an alert until the next upload or a dismissal, not as a toast', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(admin, /toast\([^)]*specStripped/)
  assert.match(admin, /stripped\.value = result\.specStripped \?\? ''/)
  assert.match(admin, /upload = \(\) => run\([^\n]*\n\s*stripped\.value = ''/)
  assert.match(admin, /<UiAlert v-if="stripped" tone="error">/)
  assert.match(admin, /@click="stripped = ''">Đóng</)
  assert.match(admin, /\{\{ T\('quyTrinh'\) \}\} này mở ở chế độ chỉ xem/)
})

test('the diagram frame scrolls by keyboard, marks the current step and repeats itself as text', async () => {
  const html = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, current: 'a', label: 'Sơ đồ' })
  assert.match(html, /tabindex="0"/)
  assert.match(html, /overflow-auto/)
  assert.match(html, /<polygon/)
  assert.match(html, /◷ tối đa 2 phút/)
  assert.match(html, /sr-only[\s\S]*Trưởng nhóm duyệt: đang ở bước này/)
  assert.doesNotMatch(html, />\s*(s|g|t)\s*</, 'no id is drawn')
})

test('a fitted diagram scales to its frame and never grows past its own size', async () => {
  const { width, height } = layoutGraph(simplifyGraph(GRAPH, { detail: true }).graph, { direction: 'down' })
  const fit = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH, fit: true })
  assert.match(fit, /<svg[^>]*width="100%"/)
  assert.match(fit, new RegExp(`viewBox="0 0 ${width} ${height}"`))
  assert.match(fit, new RegExp(`max-width:\\s*${width}px`))
  assert.doesNotMatch(fit, new RegExp(`<svg[^>]*height="${height}"`))
  assert.doesNotMatch(fit, /max-h-screen/, 'the side column already scrolls')
  const plain = await renderSfc('ui/FlowDiagram.vue', { graph: GRAPH })
  assert.match(plain, new RegExp(`<svg[^>]*width="${width}"`))
  assert.match(plain, /max-h-screen/)
})

test('condition rows offer the operators of the kind and tie errors to their row', async () => {
  const spec = { ...emptySpec(), rules: [{ when: [{ var: 'tien', op: '>', value: 5 }, { var: 'loai', op: '==', value: 'a' }], reason: 'R' }] }
  const variables = [{ id: 'tien', label: 'Số tiền', kind: 'number' }, { id: 'loai', label: 'Loại', kind: 'enum', values: [{ id: 'a', name: 'Thiết bị' }] }]
  const html = await renderSfc('screens/designer/ConditionRows.vue', { spec, path: 'rules.0.when', variables, prefix: 'r0', errors: [{ step: 4, field: 'rules.0.when.1.value', message: 'Giá trị không có trong danh sách' }] })
  assert.match(html, /lớn hơn/)
  assert.match(html, />\s*và\s*</)
  assert.match(html, /Thiết bị/)
  assert.match(html, /role="alert"[^>]*>[^<]*Giá trị không có trong danh sách/)
})

test('an invalid mark sits on the control the error names', async () => {
  const spec = { ...emptySpec(), rules: [{ when: [{ var: 'tien', op: '>', value: 'x' }, { var: 'loai', op: '==', ref: 'khac' }], reason: 'R' }] }
  const variables = [{ id: 'tien', label: 'Số tiền', kind: 'number' }, { id: 'loai', label: 'Loại', kind: 'text' }, { id: 'khac', label: 'Khác', kind: 'text' }]
  const render = (field) => renderSfc('screens/designer/ConditionRows.vue', { spec, path: 'rules.0.when', variables, prefix: 'r0', errors: [{ step: 4, field, message: 'Sai' }] })
  const marked = (html, id) => tagWith(html, `id="r0-${id}"`).includes('aria-invalid')
  const onValue = await render('rules.0.when.0.value')
  assert.deepEqual(['0-var', '0-op', '0-value'].map((id) => marked(onValue, id)), [false, false, true])
  assert.match(tagWith(onValue, 'id="r0-0-value"'), /aria-describedby="r0-0-errors"/)
  assert.equal(marked(await render('rules.0.when.0.op'), '0-op'), true)
  assert.equal(marked(await render('rules.0.when.1.ref'), '1-ref'), true)
  assert.equal(marked(await render('rules.0.when.0'), '0-var'), true, 'an error on the row itself goes on its first control')
  assert.equal(marked(await render('rules.0.when.0.var'), '0-value'), false)
})

test('the shell keeps each step alive and has a way back and a way to retry, whatever state it is in', () => {
  const shell = readFileSync(new URL('../Designer.vue', import.meta.url), 'utf8')
  assert.match(shell, /<KeepAlive :key="generation">\s*<component :is="STEPS\[step - 1\]"/)
  assert.equal(shell.match(/Về danh sách/g).length, 1, 'one way back, above every state')
  assert.match(shell, /^ {2}<div class="flex flex-col gap-4">\s*<div[^>]*>\s*<UiButton[^>]*navigate\('admin'\)[^>]*>← Về danh sách/m)
  assert.match(shell, /@click="open">Thử lại</)
  assert.match(shell, /loadError/)
})

test('step 6 opens what each part of the assistant answers, before any field is complete', async () => {
  const shapes = [{ ...emptySpec(), name: 'A' }, { ...emptySpec(), fields: [{ id: 'title', name: 'B', type: 'string', required: true }], lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }] }]
  for (const spec of shapes) assert.match(await renderSfc('screens/designer/Step6AiDocument.vue', { spec, catalog: CATALOG, errors: [] }), /Dùng AI để sàng lọc/)
})

test('the side panel lists each remaining error under its step and offers the diagram and the try tabs', async () => {
  const errors = [{ step: 2, field: 'fields', message: 'Cần đúng một mục tiêu đề' }, { field: 'x', message: 'Lỗi chung' }]
  const html = await renderSfc('screens/designer/SidePanel.vue', { graph: null, graphOld: false, errors, stepNames: stepNames(), pending: false })
  assert.match(html, /role="tablist"/)
  assert.equal(html.match(/role="tab"/g).length, 2)
  assert.match(html, /<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>\s*Sơ đồ/)
  assert.match(html, /Chạy thử/)
  assert.match(html, /Còn 2 lỗi/)
  assert.match(html, /<button[^>]*>[^<]*Bước 2 · Mục cần điền: Cần đúng một mục tiêu đề/)
  assert.match(html, /Chung[\s\S]*Lỗi chung/)
})

test('with no graph and no error yet the side panel says it is checking', async () => {
  const html = await renderSfc('screens/designer/SidePanel.vue', { graph: null, graphOld: false, errors: [], stepNames: stepNames(), pending: true })
  assert.match(html, /Đang kiểm tra…/)
})

test('the designer has one toolbar row and one action bar holding the step buttons, the status and Triển khai', () => {
  const shell = readFileSync(new URL('../Designer.vue', import.meta.url), 'utf8')
  const inside = (marker) => shell.split(marker)[1]?.split(/\n {4,6}<\/div>\n/)[0] ?? ''
  const toolbar = inside('data-designer-toolbar')
  assert.match(toolbar, /Về danh sách/)
  assert.match(toolbar, /<AssistantPanel/)
  const bar = inside('data-designer-actions')
  assert.match(shell, /data-designer-actions[^>]*class="[^"]*\bsticky\b|class="[^"]*\bsticky\b[^"]*"[^>]*data-designer-actions/)
  for (const text of ['Bước trước', 'Bước sau', '@click="askDeploy"', 'Còn ${errors.length} lỗi']) assert.ok(bar.includes(text), text)
  const side = shell.slice(shell.indexOf('<SidePanel'), shell.indexOf('</SidePanel>'))
  assert.match(side, /<TryPanel/)
  assert.doesNotMatch(shell, /Xem sơ đồ/)
})

test('the management page lists processes first and keeps the file upload in a closed details that opens on a message', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.ok(admin.indexOf("đã triển khai`") < admin.indexOf('<details'))
  assert.match(admin, /<summary[^>]*>Tải tệp BPMN\/DMN \(dành cho người viết tệp\)<\/summary>/)
  assert.match(admin, /<details[^>]*:open="!!stripped"/)
})
