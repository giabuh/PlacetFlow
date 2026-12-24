// SPDX-License-Identifier: Apache-2.0
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { parseRoute } from '../../../core/router.ts'
import { answersOf, dropAnswers, keepAnswers, lostAnswers, loseAnswers } from '../step-answers.ts'
import { answerOffer, draftOf, newDraft, openDraft, startFrom } from '../start.ts'
import { forgetForms, keepForms } from '../keep-forms.ts'
import { kept } from '../../registers/kept.ts'
import { openTalks, writeTalk } from '../../tro-ly/hoi-thoai.ts'
import type { FormFieldView } from '../Fields.vue'

const field = (id: string, type = 'string', over: Partial<FormFieldView> = {}): FormFieldView => ({ id, name: 'Mục ' + id, type, required: false, readable: true, writable: true, ...over })
const FORM = [field('so', 'long'), field('loai', 'enum', { enumValues: [{ id: 'k1', name: 'Khô' }, { id: 'k2', name: 'Lạnh' }] }), field('anh', 'string', { device: 'photo' }), field('noi', 'string', { device: 'location' }), field('attachment')]
const task = (form: (FormFieldView & { value?: unknown })[] = FORM) => ({ id: 't1', name: 'Kiểm đếm', form })
const EMPTY = { so: '', loai: '', anh: '', noi: '', attachment: '' }
const process = { id: 'p:1', key: 'p', fields: [field('ten'), field('attachment')] }
const back = parseRoute('#/ung-dung/nhap/ho-so/1')
function tab() {
  const held = new Map<string, string>()
  return { held, getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v) }, removeItem: (k: string) => { held.delete(k) } }
}
beforeEach(() => forgetForms())

test('step answers keep text and choices, and only name the files and captures to add again', () => {
  keepAnswers(task(), { ...EMPTY, so: '12', loai: 'k2', anh: '["a/b.jpg"]', noi: '{"lat":1,"lng":2}' })
  const kept = answersOf('t1')!
  assert.deepEqual({ ...kept.values }, { so: '12', loai: 'k2' })
  assert.deepEqual([...kept.again], ['anh', 'noi'])
  assert.deepEqual(kept.shown.map((s) => ({ ...s })), [{ id: 'so', name: 'Mục so', value: '12' }, { id: 'loai', name: 'Mục loai', value: 'Lạnh' }])
})

test('a step nobody changed keeps nothing, also after a change was undone', () => {
  const given = task([{ ...field('so', 'long'), value: 5 as never }])
  keepAnswers(given, { so: '5' })
  assert.equal(answersOf('t1'), undefined)
  keepAnswers(given, { so: '6' })
  assert.ok(answersOf('t1'))
  keepAnswers(given, { so: '5' })
  assert.equal(answersOf('t1'), undefined)
})

test('only answers of a step that is gone count as lost, by case when one is named', () => {
  keepAnswers(task(), { ...EMPTY, so: '1' }, { record: 'c1' })
  keepAnswers({ ...task(), id: 't2' }, { ...EMPTY, so: '2' }, { record: 'c2' })
  assert.deepEqual(lostAnswers(), [])
  loseAnswers('t1')
  assert.deepEqual(lostAnswers().map(([id]) => id), ['t1'])
  assert.deepEqual(lostAnswers('c2'), [])
  dropAnswers('t1')
  assert.deepEqual(lostAnswers(), [])
})

test('a start from another record asks before it replaces typed work, and replaces an untouched form', () => {
  startFrom(process, { id: '1', title: 'Lô 1', values: { a: 'Một' } }, { ten: 'a' }, {}, back)
  startFrom(process, { id: '2', title: 'Lô 2', values: { a: 'Hai' } }, { ten: 'a' }, {}, back)
  assert.equal(draftOf('p')!.values.ten, 'Hai')
  draftOf('p')!.values.ten = 'Hai sửa'
  startFrom(process, { id: '3', title: 'Lô 3', values: { a: 'Ba' } }, { ten: 'a' }, {}, back)
  assert.equal(draftOf('p')!.values.ten, 'Hai sửa')
  assert.equal(draftOf('p')!.offer!.from!.title, 'Lô 3')
  answerOffer(process, false)
  assert.deepEqual([draftOf('p')!.values.ten, draftOf('p')!.offer], ['Hai sửa', undefined])
  startFrom(process, { id: '3', title: 'Lô 3', values: { a: 'Ba' } }, { ten: 'a' }, {}, back)
  const before = draftOf('p')!.requestId
  answerOffer(process, true)
  assert.deepEqual([draftOf('p')!.values.ten, draftOf('p')!.offer], ['Ba', undefined])
  assert.notEqual(draftOf('p')!.requestId, before)
})

test('the forms of this tab come back after a reload, without files, for the same person only', async () => {
  const store = tab()
  const stop = keepForms(store, 'lan')
  newDraft(process)
  Object.assign(draftOf('p')!.values, { ten: 'Lô A', attachment: 'lan/x.pdf' })
  keepAnswers(task(), { ...EMPTY, so: '12' })
  await nextTick()
  const { requestId } = draftOf('p')!
  const saved = store.held.values().next().value!
  assert.ok(!saved.includes('x.pdf'))
  stop()
  forgetForms()
  store.held.set('placetflow-forms', saved)
  keepForms(store, 'lan')()
  openDraft(process)
  assert.deepEqual({ ...draftOf('p')!.values }, { ten: 'Lô A' })
  assert.deepEqual([...draftOf('p')!.again!], ['attachment'])
  assert.equal(draftOf('p')!.requestId, requestId, 'sending it again is still the same request')
  assert.equal(answersOf('t1')!.values.so, '12')
  forgetForms()
  store.held.set('placetflow-forms', saved)
  keepForms(store, 'minh')()
  assert.equal(draftOf('p'), undefined)
  assert.equal(store.held.size, 0)
})

test('what was typed into a register comes back too, and goes at sign-out', async () => {
  const store = tab()
  const stop = keepForms(store, 'lan')
  kept.set('dong:s1', { cells: ['K1', ''] })
  await nextTick()
  const saved = store.held.values().next().value!
  stop()
  forgetForms()
  assert.equal(kept.size, 0)
  store.held.set('placetflow-forms', saved)
  keepForms(store, 'lan')()
  assert.deepEqual(kept.get('dong:s1')?.cells, ['K1', ''])
})

test('signing out leaves nothing behind, and a full or blocked storage never stops the typing', async () => {
  const store = tab()
  keepForms(store, 'lan')
  keepAnswers(task(), { ...EMPTY, so: '12' })
  await nextTick()
  assert.equal(store.held.size, 1)
  forgetForms()
  await nextTick()
  assert.deepEqual([store.held.size, answersOf('t1')], [0, undefined])
  const full = { ...tab(), setItem() { throw new Error('quota') } }
  const stop = keepForms(full, 'lan')
  keepAnswers(task(), { ...EMPTY, so: '13' })
  await nextTick()
  assert.equal(answersOf('t1')!.values.so, '13')
  stop()
  const broken = tab()
  broken.held.set('placetflow-forms', '{')
  assert.doesNotThrow(() => keepForms(broken, 'lan')())
})

test('signing out also removes the draft of the assistant and a decision waiting for a passkey', () => {
  const store = tab()
  keepForms(store, 'lan')
  store.held.set('placetflow.nhap', '{}')
  store.held.set('placetflow-passkey-pending', '{}')
  store.held.set('khac', '1')
  forgetForms()
  assert.deepEqual([...store.held.keys()], ['khac'])
})

test('signing out also removes the talk with the assistant', () => {
  const local = tab()
  openTalks({ ...local, length: 0, key: () => null }, 'lan')
  writeTalk(local, 'lan', [{ ai: false, text: 'Hồ sơ của An' }])
  assert.equal(local.held.size, 1)
  forgetForms()
  assert.equal(local.held.size, 0)
  openTalks(null, undefined)
})
