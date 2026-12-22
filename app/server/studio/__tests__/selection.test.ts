// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { imported, portable } from '../application.ts'
import { example, pageProblem } from '../manifest.ts'
import { selection } from '../selection.ts'
import { review } from '../impact.ts'

test('first publication needs a complete application and an explicit compatible scope', () => {
  const draft = imported(example())
  assert.equal(selection(draft, null, 'auto').scope, 'all')
  assert.throws(() => selection(draft, null, 'page'))
  assert.throws(() => selection(draft, null, 'mobile'))
  assert.throws(() => selection(draft, draft, 'unknown'))
})

test('phone and page releases reuse trusted active bindings and omit unrelated edits', () => {
  const active = imported(example())
  const draft = structuredClone(active)
  draft.graph.process.managers = ['different']
  draft.graph.nodes = []
  draft.connection = 'local'
  draft.slug = 'private'
  draft.page.mobileOrder = ['soBuoi', 'lop']
  assert.equal(selection(draft, active, 'auto').scope, 'mobile')
  draft.page.button = 'Đã chọn'
  draft.page.order.reverse()
  assert.equal(selection(draft, active, 'auto').scope, 'page')
  assert.deepEqual(selection(draft, active, 'page').source, { ...active, page: draft.page })
  const phone = selection(draft, active, 'mobile').source
  assert.deepEqual(phone, { ...active, page: { ...active.page, mobileOrder: ['soBuoi', 'lop'] } })
  assert.deepEqual(imported(portable(phone)).page, phone.page)
  assert.deepEqual(selection(active, phone, 'mobile').source, active)
  assert.deepEqual(active.page, example().page)
  assert.equal(selection(draft, active).source, draft)
})

test('only a permutation of both editable fields is accepted on phones', () => {
  for (const mobileOrder of [null, 'lop', [], ['lop'], ['lop', 'lop'], ['fee', 'soBuoi']]) {
    const draft = imported(example())
    const page = { ...draft.page, mobileOrder }
    assert.ok(pageProblem(page))
    assert.throws(() => imported({ ...example(), page }))
    const result = review(selection({ page }, draft, 'mobile').source, draft, [], [])
    assert.ok(result.blocked)
    assert.equal(result.findings[0].target, 'mobile')
  }
})
