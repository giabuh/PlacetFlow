// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mergeFiles, missingFiles, isInstalled, stepStates, reach } from '../pack.ts'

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

test('the steps say how far the person has come and where the errors are; step 3 opens on a clean check', () => {
  const clean = { files: both, preview: { ok: true, units: [{ status: 'new' }] } }
  assert.deepEqual(stepStates({ files: [] }), ['current', 'next', 'next', 'next'])
  assert.deepEqual(stepStates({ at: 1, files: both, preview: { ok: false } }), ['done', 'bad', 'next', 'next'])
  assert.deepEqual(stepStates({ at: 2, ...clean }), ['done', 'done', 'current', 'next'])
  assert.deepEqual(stepStates({ at: 3, ...clean, suggestion: {} }), ['done', 'done', 'done', 'current'])
  assert.deepEqual(stepStates({ at: 3, ...clean, suggestion: {}, result: { ok: false } }), ['done', 'done', 'done', 'bad'])
  assert.deepEqual(stepStates({ at: 3, ...clean, suggestion: {}, result: { ok: true } }), ['done', 'done', 'done', 'current'], 'step 4 is current until the person leaves it')
  assert.deepEqual(stepStates({ at: 1, ...clean, result: { ok: true }, suggestion: {} }), ['done', 'current', 'done', 'done'], 'going back keeps later steps done')
  assert.deepEqual(stepStates({ at: 2, ...clean, suggestion: {} }).slice(3), ['next'], 'step 4 is done only once installed')
  assert.deepEqual([reach({ files: [] }), reach({ files: both }), reach({ files: both, preview: { ok: false } }), reach(clean), reach({ ...clean, result: { ok: true } })], [0, 1, 1, 3, 3])
  assert.equal(reach({ files: both, preview: { ok: true, units: [{ status: 'update' }] } }), 3, 'files picked again after an install')
})

const screenText = () => readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
const bodyOf = (src: string, from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)))

test('the steps run: files, check, AI drafts, then one install of the organisation and the ticked processes', () => {
  const screen = screenText()
  assert.ok(screen.includes("['Chọn tệp', 'Kiểm tra dữ liệu', `AI đề xuất và vẽ ${t('quyTrinh')}`, 'Xem lại và cài']"))
  const step4 = screen.slice(screen.indexOf('v-if="on === 3"'))
  assert.match(step4, /<UiButton id="pack-install"[^>]*@click="install"/)
  assert.doesNotMatch(screen.slice(0, screen.indexOf('v-if="on === 3"')), /id="pack-install"/)
  assert.match(screen, /<UiButton id="pack-next-2"[^>]*@click="go\(2\)"/)
  assert.match(screen, /<UiButton id="pack-next-3"[^>]*@click="go\(3\)"/)
  assert.doesNotMatch(screen, /UiDialog/)
})

test('step 3 shows cards only; the one hand-off to the canvas is for a card that failed to install', () => {
  const screen = screenText()
  assert.match(screen, /<PackProcessCard v-for="c in cards"/)
  assert.equal(screen.split('localStorage.setItem(`${DESCRIBE_KEY}').length - 1, 1)
  assert.match(screen, /v-if="c\.status === 'install-failed'"[^>]*@click="draw\(c\)"/)
  assert.ok(screen.includes("navigate('canvasOpen', { key: c.key })"))
  const canvas = readFileSync(new URL('../../canvas/Canvas.vue', import.meta.url), 'utf8')
  assert.match(canvas, /if \(!handed\) return openAssistant\(described\)/)
})

test('the work is kept in the browser per user and shared by its tabs, never with the first-time passwords', async () => {
  const screen = readFileSync(new URL('../PackInstall.vue', import.meta.url), 'utf8')
  const settings = readFileSync(new URL('../Settings.vue', import.meta.url), 'utf8')
  assert.match(screen, /const \{ files, preview, result, suggestion, failure, asking, table, at, cards \} = kept/)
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

test('the cards of step 3 are kept with the work and emptied by a new pick', async () => {
  const { kept, snapshot, restore } = await import('../pack.ts')
  kept.cards.value = [{ proposal: { ten: 'A', lyDo: '', nguoiDuyet: '', moTaVe: '' }, status: 'ready', ticked: true, edited: false }]
  const text = snapshot()
  kept.cards.value = []
  assert.equal(restore(text), true)
  assert.deepEqual(kept.cards.value.map((c) => [c.proposal.ten, c.status, c.ticked]), [['A', 'ready', true]])
  kept.cards.value = []
  assert.equal(JSON.parse(snapshot()).cards.length, 0)
})

test('picking files again and asking the AI again empty the cards with every edit and install outcome on them', () => {
  const screen = screenText()
  for (const [from, to] of [['async function take(', 'const pick ='], ['const clear =', 'const install ='], ['const askAi =', 'function draw(']]) assert.match(bodyOf(screen, from, to), /cards\.value = \[\]/, from)
})
