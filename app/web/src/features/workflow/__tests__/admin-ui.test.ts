// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

const words = readFileSync(new URL('../../../../../examples/school-words.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const canvas = ['../../canvas/components/', '../../canvas/model/'].map((d) => new URL(d, import.meta.url))
const ownFiles = () => [...canvas.flatMap((dir) => readdirSync(dir).filter((f) => /\.(vue|ts|mts)$/.test(f) && !f.endsWith('.test.ts')).map((f) => new URL(f, dir))),
  ...['../../canvas/Canvas.vue', '../../../ui/FlowDiagram.vue', '../../../ui/flow-layout.ts', '../../../ui/UiFormSteps.vue'].map((f) => new URL(f, import.meta.url))]

test('the canvas and its neighbours have no school wording and never say Trường', () => {
  for (const file of ownFiles()) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /(?<!\p{L})trường(?!\p{L}| hợp)/iu, `${file}: say "mục"`) // "trường hợp" is a case, not a school
    for (const word of words) assert.doesNotMatch(text, new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'iu'), `${file}: ${word}`)
  }
})

test('the management page lists processes first and has no file upload: a new process starts on the canvas', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.ok(admin.indexOf('<UiRow v-for="row in list"') < admin.indexOf('<UiDialog'))
  assert.doesNotMatch(admin, /<details|<summary|dành cho người viết tệp|upload|UiFilePicker|Tải tệp BPMN/)
})

test('the last change of a process opens on this page, and a new process starts from one button', () => {
  const admin = readFileSync(new URL('../Admin.vue', import.meta.url), 'utf8')
  assert.match(admin, /<TacDong v-else-if="impact\?\.result" :result="impact\.result" canvas-link \/>/)
  assert.match(admin, /@click="create">Tạo \{\{ t\('quyTrinh'\) \}\}</)
  assert.doesNotMatch(admin, /designer|Chỉ xem|hasSpec|>Khung vẽ<|Vẽ \{\{ t\('quyTrinh'\) \}\} mới/)
})
