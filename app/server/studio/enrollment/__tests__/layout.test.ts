// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { example, pageProblem } from '../manifest.ts'
import { type PageLayout } from '../../presentation.ts'
import { imported, portable, readDraft } from '../application.ts'
import { selection } from '../selection.ts'
import { review } from '../impact.ts'

const layout: PageLayout = { columns: 1, density: 'compact', notes: [{ section: 'form', text: 'Kiểm tra tên lớp', style: 'accent' }] }
test('page layout round trips through the portable schema, scoped publication isolates mobile overrides', () => {
  const active = imported(example())
  const draft = structuredClone(active)
  draft.page.layout = layout
  draft.page.mobileOrder = ['soBuoi', 'lop']
  assert.deepEqual(portable(readDraft(draft)).page.layout, layout)
  assert.equal(selection(draft, active, 'auto').scope, 'page')
  const phone = selection(draft, active, 'mobile').source.page
  assert.equal(phone.layout, undefined)
  assert.deepEqual(phone.mobileOrder, draft.page.mobileOrder)
  assert.equal(active.page.mobileOrder, undefined)
  assert.ok(review(draft, active, [], []).findings.some(f => f.target === 'layout' && f.level === 'preserved'))
})
test('layout rejects arbitrary HTML, CSS, URLs, unknown sections and more than four notes', () => {
  const note = layout.notes[0]
  for (const extra of [{ css: 'display:none' }, { columns: 3 }, { density: 'other' }, { notes: Array(5).fill(note) },
    ...[{ section: 'other' }, { style: 'hidden' }, { text: '<input>' }, { text: 'https://invalid.test' }, { text: '' }].map(v => ({ notes: [{ ...note, ...v }] }))]) {
    const draft = imported(example())
    const page = { ...draft.page, layout: { ...layout, ...extra } }
    assert.ok(pageProblem(page))
    assert.throws(() => readDraft({ ...draft, page }))
    assert.equal(review({ ...draft, page }, draft, [], []).findings[0].target, 'layout')
  }
})

test('only a successful completion can open an allowed destination from a page release', () => {
  const active = imported(example())
  const draft = structuredClone(active)
  for (const target of ['tasks', 'workbench', 'catalog'] as const) {
    draft.page.afterSubmit = target
    assert.equal(imported(portable(draft)).page.afterSubmit, target)
    assert.equal(selection(draft, active, 'auto').scope, 'page')
    assert.equal(selection(draft, active, 'mobile').source.page.afterSubmit, undefined)
  }
  for (const extra of [{ afterSubmit: 'https://example.org' }, { afterSubmit: 'admin' }, { action: 'register.enroll' }]) {
    assert.throws(() => readDraft({ ...draft, page: { ...draft.page, ...extra } }))
  }
})
