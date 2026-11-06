// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mergeFiles, missingFiles, isInstalled, stepStates } from '../pack.js'

const f = (name, content = '') => ({ name, content })
const both = [f('don-vi.csv'), f('nhan-vien.csv')]

test('picking again adds files, and the same name replaces the old one whatever its case', () => {
  const merged = mergeFiles([f('don-vi.csv', 'cũ')], [f('DON-VI.csv', 'mới'), f('nhan-vien.csv')])
  assert.deepEqual(merged.map((x) => x.content), ['mới', ''])
  assert.deepEqual(missingFiles(merged), [])
  assert.deepEqual(missingFiles([f('mo-ta.txt')]), ['don-vi.csv', 'nhan-vien.csv'])
})

test('a process can be drawn once the units exist, also when the files are picked again after an install', () => {
  assert.equal(isInstalled(null, null), false)
  assert.equal(isInstalled({ units: [{ status: 'new' }, { status: 'update' }] }, null), false)
  assert.equal(isInstalled({ units: [{ status: 'update' }] }, null), true)
  assert.equal(isInstalled({ units: [{ status: 'new' }] }, { ok: true }), true)
  assert.equal(isInstalled({ units: [{ status: 'new' }] }, { ok: false }), false)
})

test('the steps say how far the person has come and where the errors are', () => {
  assert.deepEqual(stepStates({ files: [] }), ['current', 'next', 'next', 'next'])
  assert.deepEqual(stepStates({ files: both, preview: { ok: false } }), ['done', 'bad', 'next', 'next'])
  assert.deepEqual(stepStates({ files: both, preview: { ok: true } }), ['done', 'done', 'current', 'next'])
  assert.deepEqual(stepStates({ files: both, preview: { ok: true }, result: { ok: false } }), ['done', 'done', 'bad', 'next'])
  assert.deepEqual(stepStates({ files: both, preview: { ok: true }, result: { ok: true } }), ['done', 'done', 'done', 'current'])
})

test('the AI can be asked as soon as the files read clean, before the install: it writes nothing', () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  const button = screen.match(/<UiButton id="pack-ai"[^>]*>/)[0]
  assert.match(button, /:disabled="!!busy \|\| !preview\.ok"/)
  assert.doesNotMatch(button, /result/)
})

test('a suggestion is never a dead end: before the install its button offers the install', () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(screen, /:disabled="!installed"/)
  assert.match(screen, /<UiButton v-else-if="installed"[^>]*@click="draw\(p\)"/)
  assert.match(screen, /<UiButton v-else[^>]*@click="confirming = true">Cài gói để vẽ</)
})

test('leaving Settings and coming back keeps the work, in memory only: the result holds first-time passwords', async () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../Settings.vue', import.meta.url), 'utf8')
  assert.match(screen, /const \{ files, preview, result, suggestion, failure, asking, table, drawing \} = kept/)
  assert.doesNotMatch(screen, /const (files|preview|result|suggestion|failure|table) = ref\(/)
  assert.match(settings, /const \{ tab \} = kept/)
  assert.doesNotMatch(screen + settings, /sessionStorage/)
  assert.deepEqual([...screen.matchAll(/localStorage\.setItem\(([^,]+),/g)].map((m) => m[1]), ['`${DESCRIBE_KEY}${id}`'])
  const { kept } = await import('../pack.js')
  assert.equal(kept.tab.value, 'org')
})

test('a suggestion card follows its canvas tab forward only: opened, drawn, deployed', async () => {
  const { noteDrawing } = await import('../pack.js')
  const drawing = { 'Tạm ứng': { id: 'a', state: 'opened' }, 'Mua sắm': { id: 'b', state: 'opened' } }
  assert.equal(noteDrawing(drawing, { id: 'zz', state: 'drawn' }), false, 'a tab of another page')
  assert.equal(noteDrawing(drawing, { id: 'a', state: 'drawn', name: 'Tạm ứng chuyến xe' }), true)
  assert.equal(noteDrawing(drawing, { id: 'a', state: 'drawn', todo: ['Hãy chọn nhóm được gửi'] }), true, 'the same state updates what is left')
  assert.deepEqual(drawing['Tạm ứng'].todo, ['Hãy chọn nhóm được gửi'])
  assert.equal(noteDrawing(drawing, { id: 'a', state: 'deployed', name: 'Tạm ứng chuyến xe', key: 'tam-ung-chuyen-xe' }), true)
  assert.equal(noteDrawing(drawing, { id: 'a', state: 'drawn' }), false, 'a late message cannot undo a deploy')
  assert.equal(noteDrawing(drawing, { id: 'a', state: 'nonsense' }), false)
  assert.deepEqual(drawing['Tạm ứng'], { id: 'a', state: 'deployed', name: 'Tạm ứng chuyến xe', key: 'tam-ung-chuyen-xe' })
  assert.equal(drawing['Mua sắm'].state, 'opened')
})
