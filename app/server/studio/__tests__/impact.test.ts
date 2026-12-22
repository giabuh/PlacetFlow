// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { imported, portable, compile } from '../application.ts'
import { example, pageProblem } from '../manifest.ts'
import { dependencies, review } from '../impact.ts'

const roles = ['managers', 'intake', 'staff', 'teachers']
function ready() {
  const draft = imported(example())
  draft.graph.process.managers = ['managers']
  draft.graph.process.starters = ['intake']
  draft.connection = 'local'
  const [start, step] = draft.graph.nodes
  assert.equal(start.kind, 'start')
  assert.equal(step.kind, 'staff')
  step.props.groups = ['staff']
  return { start, step, draft }
}

test('a shared input reaches both audiences while fee never reaches placement', () => {
  const index = dependencies(example().page)
  assert.deepEqual(index.get('start.phone')?.map((r) => r.audience), ['intake', 'placement'])
  assert.deepEqual(index.get('start.fee')?.map((r) => r.audience), ['intake'])
  const { start, draft } = ready()
  const base = structuredClone(draft)
  assert.deepEqual(review(draft, base, roles, roles), { findings: [], blocked: false })
  start.props.fields.splice(1, 1)
  const result = review(draft, base, roles, roles)
  assert.equal(result.blocked, true)
  assert.deepEqual(result.findings.map((r) => [r.audience, r.target]), [['intake', 'field-phone'], ['placement', 'field-phone']])
  assert.throws(() => compile(draft, 'pfapp-0000000000000000'))
})

test('stable field references preserve the local caption and page order across graph edits', () => {
  const { draft, step, start } = ready()
  draft.page.order.reverse()
  draft.page.captions = { lop: 'Nhóm học' }
  const base = structuredClone(draft)
  step.props.fields[0].name = 'Lớp đăng ký'
  start.props.fields[1].name = 'Số liên hệ'
  step.props.fields.reverse()
  const result = review(draft, base, roles, roles)
  assert.equal(result.blocked, false)
  assert.equal(result.findings.filter((f) => f.target === 'field-phone' && f.level === 'automatic').length, 2)
  assert.deepEqual(result.findings.filter((f) => f.level === 'preserved').map((f) => f.target), ['caption-lop', 'reorder'])
  assert.deepEqual(imported(portable(draft)).page, base.page)
  assert.equal(portable(draft).labels.lop, 'Lớp đăng ký')
  assert.equal(base.graph.nodes[1].kind, 'staff')
  assert.equal(base.graph.nodes[1].props.fields[0].name, 'Tên lớp')
  delete draft.page.captions
  assert.ok(review(draft, base, roles, roles).findings.some((f) => f.target === 'field-lop' && f.message.includes('Nhóm học')))
})

test('a removed step breaks its page and action, missing roles and incompatible inputs block, a role change warns', () => {
  const { draft, step } = ready()
  const base = structuredClone(draft)
  step.props.groups = ['teachers']
  assert.equal(review(draft, base, roles, roles).findings[0].level, 'warning')
  assert.equal(review(draft, base, roles, []).blocked, true)
  step.props.groups = ['lost']
  step.props.fields[0].type = 'long'
  const result = review(draft, base, roles, roles)
  assert.deepEqual(result.findings.filter((f) => f.level === 'block').map((f) => f.target), ['field-lop', 'handler'])
  draft.graph.nodes.splice(1, 1)
  draft.graph.edges = []
  assert.equal(review(draft, base, roles, roles).findings.filter((f) => f.target === 'graph').length, 2)
})

test('invalid actions and captions cannot use review or import to bypass the page contract', () => {
  const { draft } = ready()
  const invalid = { ...draft, page: { ...draft.page, action: 'task.delete' } }
  assert.equal(review(invalid, draft, roles, roles).findings[0].target, 'button')
  for (const captions of [{ fee: 'Học phí' }, { lop: '0901234567' }, [], null, { soBuoi: {} }]) {
    const page = { ...draft.page, captions }
    assert.ok(pageProblem(page))
    assert.throws(() => imported({ ...example(), page }))
  }
  assert.throws(() => review({}, draft, roles, roles))
})
