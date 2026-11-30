// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mergeFiles, missingFiles, isInstalled, stepStates, reach, type DrawingEntry } from '../pack.ts'

const f = (name: string, content = '') => ({ name, content })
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

test('the steps say how far the person has come and where the errors are; the AI draws only once installed', () => {
  const clean = { files: both, preview: { ok: true, units: [{ status: 'new' }] } }
  assert.deepEqual(stepStates({ files: [] }), ['current', 'next', 'next', 'next'])
  assert.deepEqual(stepStates({ at: 1, files: both, preview: { ok: false } }), ['done', 'bad', 'next', 'next'])
  assert.deepEqual(stepStates({ at: 2, ...clean }), ['done', 'done', 'current', 'next'])
  assert.deepEqual(stepStates({ at: 2, ...clean, result: { ok: false } }), ['done', 'done', 'bad', 'next'])
  assert.deepEqual(stepStates({ at: 3, ...clean, result: { ok: true } }), ['done', 'done', 'done', 'current'])
  assert.deepEqual(stepStates({ at: 1, ...clean, result: { ok: true }, suggestion: {} }), ['done', 'current', 'done', 'done'], 'going back keeps later steps done')
  assert.deepEqual([reach({ files: [] }), reach({ files: both }), reach({ files: both, preview: { ok: false } }), reach(clean), reach({ ...clean, result: { ok: true } })], [0, 1, 1, 2, 3])
  assert.equal(reach({ files: both, preview: { ok: true, units: [{ status: 'update' }] } }), 3, 'files picked again after an install')
})

test('the summary step installs with no second question, and the AI step opens only after the install', () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  assert.match(screen, /<UiButton id="pack-install"[^>]*@click="install"/)
  assert.match(screen, /<UiButton id="pack-next-3"[^>]*:disabled="!!busy \|\| !installed"/)
  assert.doesNotMatch(screen, /UiDialog/)
})

test('a suggestion is drawn on the small canvas, then the same drawing is opened on the canvas', () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  assert.match(screen, /<MiniCanvas [^>]*:description="proposal\.moTaVe" :drawn="drawn\[proposal\.ten\] \?\? null"/)
  assert.ok(screen.includes('drawn.value[p.ten] ? JSON.stringify(drawn.value[p.ten].input) : p.moTaVe'))
  const canvas = readFileSync(new URL('../../canvas/Canvas.vue', import.meta.url), 'utf8')
  assert.match(canvas, /if \(!handed\) return openAssistant\(described\)/)
})

test('the work is kept in the browser per user and shared by its tabs, never with the first-time passwords', async () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../Settings.vue', import.meta.url), 'utf8')
  assert.match(screen, /const \{ files, preview, result, suggestion, failure, asking, table, drawing, at, drawn \} = kept/)
  assert.doesNotMatch(screen, /const (files|preview|result|suggestion|failure|table) = ref\(/)
  assert.match(settings, /const \{ tab \} = kept/)
  const { kept, keepInBrowser, restore } = await import('../pack.ts')
  const store = new Map([['placetflow-goi:an', JSON.stringify({ files: [{ name: 'don-vi.csv', content: 'x' }], tab: 'pack', table: 'people' })]])
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }
  keepInBrowser(storage, 'an')
  assert.deepEqual([kept.files.value.length, kept.tab.value, kept.table.value], [1, 'pack', 'people'], 'a reload or another tab finds the work')
  kept.result.value = { ok: true, done: ['Đơn vị: 6'], accounts: [{ ma: 'lx.son', hoTen: 'Sơn', matKhau: 'bi-mat-1' }] }
  const saved = store.get('placetflow-goi:an')!
  assert.match(saved, /Đơn vị: 6/)
  assert.doesNotMatch(saved, /bi-mat-1|lx\.son/, 'the passwords are never written')
  assert.equal(kept.result.value.accounts.length, 1, 'this tab still shows them')
  restore(JSON.stringify({ result: { ok: true, done: ['Đơn vị: 6'], accounts: [] }, table: 'units' }))
  assert.deepEqual([kept.result.value.accounts.length, kept.table.value], [1, 'units'], 'another tab writing keeps this tab\'s passwords')
  assert.equal(restore('không phải JSON'), false)
})

test('a suggestion card follows its canvas tab forward only: opened, drawn, deployed', async () => {
  const { noteDrawing } = await import('../pack.ts')
  const drawing: Record<string, DrawingEntry> = { 'Tạm ứng': { id: 'a', state: 'opened' }, 'Mua sắm': { id: 'b', state: 'opened' } }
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

test('opening a drawing that is not deployed opens the new-process draft, a deployed one opens by its key', () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  assert.ok(screen.includes("const openDrawn = (d) => (d.state === 'deployed' && d.key ? navigate('canvasOpen', { key: d.key }) : navigate('canvas'))"))
})
