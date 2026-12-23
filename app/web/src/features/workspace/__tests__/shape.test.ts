// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, findPage, shapeStep } from '../shape.ts'
import { measurePath, recordsPath } from '../live.ts'
import type { ResolvedBlock, ResolvedPage } from '../../../../../server/studio/app.ts'

const field = (id: string, name = id) => ({ id, name, type: 'string', required: false })
const page = (id: string, kind: ResolvedPage['kind'], blocks: ResolvedBlock[] = [], step?: string): ResolvedPage => ({ id, kind, title: id, audience: [], nav: false, generated: false, blocks, ...(step && { step }) })

test('a form follows the order and labels of the page; hidden fields go, required and platform fields never do', () => {
  const items = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'an', name: 'Ẩn' }, { id: 'batBuoc', name: 'C', required: true }, { id: 'decision', name: 'Quyết định' }]
  assert.deepEqual(arrange(items, [field('b', 'Số B'), field('a')], true).map((i) => [i.id, i.name]), [['b', 'Số B'], ['a', 'a'], ['batBuoc', 'C'], ['decision', 'Quyết định']])
  assert.deepEqual(arrange(items, [field('b')], false).map((i) => i.id), ['b', 'a', 'an', 'batBuoc', 'decision'], 'a case of an older version loses nothing')
})

const task = { processDefinitionId: 'd:2', mode: 'staff', form: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], details: [{ id: 'title', name: 'Tên' }, { id: 'kin', name: 'Kín' }], staffData: [{ step: 'Một', fields: [{ id: 'kin', name: 'Kín' }] }] }
test('a step page gives its labels to the form and hands it the summary, inside containers too', () => {
  const p = page('p', 'step', [{ id: 's', type: 'section', children: [{ id: 'sum', type: 'summary', fields: [field('title', 'Lô')] }, { id: 't', type: 'text', text: 'Ghi chú' }] }, { id: 'f', type: 'form', fields: [field('y'), field('x')] }], 'mot')
  const r = shapeStep({ pages: [p], definition: 'd:2' }, { id: 'mot', name: 'Một' }, task)
  assert.deepEqual(r.task.form.map((f) => f.id), ['y', 'x'])
  assert.deepEqual([r.task.details, r.task.staffData], [[{ id: 'title', name: 'Lô' }], []])
  assert.deepEqual(r.page.blocks[0]!.children!.map((b) => b.id), ['t'])
  assert.equal(p.blocks[0]!.children!.length, 2, 'the application itself is not changed')
})

test('the sender\'s supplement step keeps the summary block', () => {
  const p = page('p', 'step', [{ id: 'sum', type: 'summary' }, { id: 'f', type: 'form', fields: [field('x')] }], 'mot')
  assert.deepEqual(shapeStep({ pages: [p], definition: 'd:2' }, { id: 'mot', name: 'Một' }, { ...task, mode: 'supplement' }).page.blocks.map((b) => b.id), ['sum', 'f'])
})

test('a step without a usable page still gets its form', () => {
  for (const pages of [[], [page('p', 'step', [], 'mot')]]) {
    const r = shapeStep({ pages, definition: 'd:2' }, { id: 'mot', name: 'Một' }, task)
    assert.deepEqual([r.page.blocks.map((b) => b.type), r.task], [['form'], task])
  }
})

test('an address finds its page by id, home and create by kind as well; a page that is gone finds nothing', () => {
  const pages = [page('trang-dau', 'home'), page('them', 'create'), page('rieng', 'custom')]
  assert.deepEqual([undefined, 'home', 'create', 'rieng', 'mat'].map((id) => findPage({ pages }, id)?.id), ['trang-dau', 'trang-dau', 'them', 'rieng', undefined])
})

test('a record query names its steps and leaves out what is not set', () => {
  assert.equal(recordsPath('kho/1', { scope: 'all' }), '/workspaces/kho%2F1/records')
  assert.equal(recordsPath('kho', { scope: 'mine', stages: ['a', 'b'], q: ' lô 1 ', limit: 20, offset: 40 }), '/workspaces/kho/records?scope=mine&stage=a%2Cb&q=l%C3%B4+1&limit=20&offset=40')
  assert.equal(measurePath('kho', { by: 'field', field: 'loai', sum: 'gia', scope: 'mine', stages: ['a', 'b'] }), '/workspaces/kho/measure?scope=mine&stage=a%2Cb&by=field&field=loai&sum=gia')
  assert.equal(measurePath('kho', {}), '/workspaces/kho/measure')
})

test('only a staff step hides what its page leaves out: a supplement or a review keeps every field it was sent', () => {
  const p = page('p', 'step', [{ id: 'f', type: 'form', fields: [field('y')] }], 'mot')
  const formOf = (mode: string) => shapeStep({ pages: [p], definition: 'd:2' }, { id: 'mot', name: 'Một' }, { ...task, mode }).task.form.map((f) => f.id)
  assert.deepEqual([formOf('staff'), formOf('supplement'), formOf('review')], [['y'], ['y', 'x'], ['y', 'x']])
})

test('a day reads the same on the page of a step as in the lists', () => {
  const p = page('p', 'step', [{ id: 's', type: 'summary', fields: [field('a')] }, { id: 'f', type: 'form', fields: [] }], 'mot')
  const details = [{ id: 'a', name: 'a', value: '2026-12-28' }]
  const { task: shaped } = shapeStep({ pages: [p], definition: 'd:1' }, { id: 'mot', name: 'Một' }, { processDefinitionId: 'd:1', mode: 'staff', form: [], details })
  assert.deepEqual(shaped.details, [{ id: 'a', name: 'a', value: '28/12/2026' }])
})
