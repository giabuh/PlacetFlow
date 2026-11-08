// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const words = readFileSync(new URL('../../../../../examples/school-words.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const canvas = ['../../canvas/components/', '../../canvas/model/'].map((d) => new URL(d, import.meta.url))
const ownFiles = () => [...canvas.flatMap((dir) => readdirSync(dir).filter((f) => /\.(vue|js)$/.test(f) && !f.endsWith('.test.js')).map((f) => new URL(f, dir))),
  ...['../../canvas/Canvas.vue', '../admin-health.js', '../../../ui/FlowDiagram.vue', '../../../ui/flow-layout.js', '../../../ui/UiFormSteps.vue'].map((f) => new URL(f, import.meta.url))]

test('the canvas and its neighbours have no school wording and never say Trường', () => {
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
  assert.match(admin, /Đã triển khai nhưng không giữ bản biểu mẫu: \{\{ stripped \}\}\. \{\{ T\('quyTrinh'\) \}\} này vẫn mở và sửa được trên khung vẽ\./)
})

test('the management page lists processes first and opens the file upload in a dialog from a button next to "Tạo"', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.ok(admin.indexOf("đã triển khai`") < admin.indexOf('<UiDialog'))
  assert.doesNotMatch(admin, /<details|<summary|dành cho người viết tệp/)
  assert.match(admin, /@click="uploading = true">Tải tệp BPMN\/DMN<\/UiButton>\s*<UiButton variant="primary"/)
  assert.match(admin, /<UiDialog :open="uploading"/)
  assert.match(admin, /<UiFilePicker id="process-files"/)
})

test('every process opens on the canvas from one button, and a new one starts there', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.match(admin, /navigate\('canvasOpen', \{ key: row\.key \}\)">Mở<span class="sr-only">/)
  // Tác động opens the impact of the running version in a dialog on this page (the Tác động thay đổi tab is gone).
  assert.match(admin, /@click="openImpact\(row\)">Tác động<span class="sr-only">/)
  assert.match(admin, /<TacDong v-else-if="impact\?\.result" :result="impact\.result" canvas-link \/>/)
  assert.match(admin, /label: 'Thao tác', actions: true/)
  assert.match(admin, /navigate\('canvas'\)">Tạo \{\{ t\('quyTrinh'\) \}\}</)
  assert.doesNotMatch(admin, /designer|Chỉ xem|hasSpec|>Khung vẽ<|Vẽ \{\{ t\('quyTrinh'\) \}\} mới/)
})
