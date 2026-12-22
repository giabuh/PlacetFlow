// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compile, imported, portable, readDraft } from '../application.ts'
import { example, manifestProblem, requirementsFor } from '../manifest.ts'
import { fieldAccess, taskFieldsOf } from '../../../workflow/task-fields.ts'
import { parseXml } from '../../../workflow/bpmn.ts'
import { releasedPage } from '../page.ts'

const fixture = (name: string) => JSON.parse(readFileSync(new URL('../fixtures/' + name + '.json', import.meta.url), 'utf8'))
test('application v1 round trip strips local grants, private settings and employee data', () => {
  const m = fixture('valid')
  assert.deepEqual(m, example())
  const draft = imported(m)
  assert.equal(draft.connection, null)
  assert.throws(() => compile(draft, 'pfapp-0123456789abcdef'), /Chọn sổ/)
  draft.graph.process.managers = ['local-manager']
  draft.graph.process.starters = ['admissions']
  draft.graph.process.description = 'private credential, 0901234567'
  draft.connection = 'local'
  const task = draft.graph.nodes[1]
  assert.equal(task.kind, 'staff')
  task.props.groups = ['teachers']
  draft.graph.groups = [{ id: 'g1', name: 'Local label', nodes: ['start', 'placement'], collapsed: false, auto: false }]
  assert.deepEqual(readDraft(JSON.parse(JSON.stringify(draft))), draft)
  const pack = portable(draft)
  assert.deepEqual(pack, m)
  assert.equal(pack.requirements.filter((r) => r.id === 'form.field').length, 1)
  assert.deepEqual(pack.requirements, requirementsFor(pack.page))
  assert.equal(pack.requirements.length, 3)
  const xml = compile(draft, 'pfapp-0123456789abcdef').xml
  assert.match(xml, /candidateGroups="teachers"/)
  const policy = fieldAccess(taskFieldsOf(parseXml(xml)), 'placement')
  assert.deepEqual(policy.project({ phone: 'private', lop: 'A', fee: 12 }), { phone: 'private', lop: 'A' })
})
test('unknown dependencies, actions, repeated fields, disconnected references and record payloads block import', () => {
  const m = example()
  for (const value of [fixture('incompatible'), { ...m, requirements: [] }, { ...m, grants: [] }, { ...m, records: ['An'] },
    { ...m, page: { ...m.page, action: 'other' } }, { ...m, page: { ...m.page, order: ['lop', 'lop'] } },
    { ...m, workflow: { ...m.workflow, register: 'another' } }, { ...m, labels: { ...m.labels, phone: '0901234567' } }]) {
    assert.ok(manifestProblem(value))
    assert.throws(() => imported(value))
  }
  const draft = imported(m)
  draft.graph.edges.pop()
  assert.throws(() => portable(draft), /Mẫu ghi danh/)
})
test('a missing or incompatible published page cannot fall back to legacy completion', async () => {
  const page = example().page
  const gateway = (value: unknown) => (async () => value) as Parameters<typeof releasedPage>[0]
  await assert.rejects(releasedPage(gateway([]), 'svc', 'def', 'placement'), /liên kết/)
  await assert.rejects(releasedPage(gateway([{ source: { page: { ...page, action: 'unknown' } } }]), 'svc', 'def', 'placement'), /Thao tác/)
})

test('accounting uses a portable page, private group assignment, a receipt and a strict read policy', async () => {
  const { cashier, paymentPage, removePayment } = await import('../payment.ts')
  const m = { ...example(), payment: paymentPage() }
  assert.throws(() => imported({ ...m, payment: { ...m.payment, action: 'workflow.start' } }))
  assert.throws(() => imported({ ...m, payment: { ...m.payment, roles: ['accounts'] } }))
  const draft = imported(m)
  draft.graph.process.managers = ['local-manager']
  draft.graph.process.starters = ['admissions']
  draft.connection = 'local'
  const placement = draft.graph.nodes[1]
  assert.equal(placement.kind, 'staff')
  placement.props.groups = ['teachers']
  assert.throws(() => compile(draft, 'pfapp-0123456789abcdef'), /thu học phí/)
  cashier(draft.graph)!.props.groups = ['accounts']
  assert.deepEqual(portable(draft), m)
  assert.equal(cashier(imported(portable(draft)).graph)?.props.groups, null)
  const built = compile(draft, 'pfapp-0123456789abcdef')
  assert.deepEqual(built.groups, ['local-manager', 'admissions', 'teachers', 'accounts'])
  const policies = taskFieldsOf(parseXml(built.xml))
  const record = { phone: 'private', fee: 12, receipt: 'PT-01', lop: 'K1' }
  assert.deepEqual(fieldAccess(policies, 'payment').project(record), { fee: 12, receipt: 'PT-01' })
  assert.deepEqual(fieldAccess(policies, 'placement').project(record), { phone: 'private', lop: 'K1' })
  assert.ok(removePayment(draft.graph))
  assert.throws(() => portable(draft))
  delete draft.payment
  assert.deepEqual(portable(draft), example())
})

test('a released child has exactly one pinned native call and never returns the receipt', async () => {
  const { cashier,paymentPage } = await import('../payment.ts')
  const { validate } = await import('../build.ts')
  const { isStudioKey } = await import('../../../workflow/system.ts')
  const payment = { ...paymentPage(), child:true as const }
  const manifest = { ...example(), payment }
  assert.throws(() => imported(manifest),/workflow.call/)
  manifest.requirements = requirementsFor(manifest.page,payment)
  const base = imported(manifest)
  assert.throws(() => imported({ ...example(),payment:{ ...payment,child:'latest' } }))
  assert.throws(() => imported({ ...example(),payment:{ ...payment,calledElement:'another' } }))
  assert.deepEqual(portable(base).payment,payment)
  base.connection = 'local'
  base.graph.process.managers = ['owner']
  base.graph.process.starters = ['desk']
  const placement = base.graph.nodes[1]
  assert.equal(placement.kind,'staff')
  placement.props.groups = ['staff']
  cashier(base.graph)!.props.groups = ['cashier']
  const release = validate('12345678-1234-4321-a000-000000000000',base,['owner','desk','cashier','staff'],['quan-tri-quy-trinh','owner'])
  const files = JSON.parse(release.artifact)
  const child = release.key.replace('pfapp-','pfsub-')
  assert.equal(isStudioKey(child),true)
  assert.deepEqual(Object.keys(files),[release.key,child])
  assert.match(files[release.key],/sameDeployment="true" flowable:inheritVariables="false"/)
  assert.match(files[release.key],/quanLyNhom/)
  assert.doesNotMatch(files[release.key],/receipt/)
  assert.match(files[child],/receipt/)
  assert.doesNotMatch(files[child],/callActivity/)
})
