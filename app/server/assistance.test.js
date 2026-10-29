// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateDraft, requestGuidance, revisionVariables, parseRevisions, readScreeningRule } from './assistance.js'

const fields = [
  { id: 'docType', name: 'Loại giấy', writable: true, required: true, type: 'enum', enumValues: [{ id: 'xe-buyt', name: 'Đi xe buýt' }] },
  { id: 'title', name: 'Mục đích', writable: true, required: true, type: 'string' },
  { id: 'note', name: 'Ghi chú', writable: true, type: 'string' },
]

test('incomplete drafts report missing fields and discard injected workflow variables', () => {
  const draft = validateDraft(fields, { title: '  Đi xe buýt  ', initiator: 'someone-else', ruleOk: true })
  assert.deepEqual(draft, { values: { title: 'Đi xe buýt' }, missing: [{ id: 'docType', name: 'Loại giấy' }] })
  assert.throws(() => validateDraft(fields, { title: {} }), /không hợp lệ/)
  assert.throws(() => validateDraft(fields, { title: 'x'.repeat(201) }), /200/)
  assert.throws(() => validateDraft(fields, { docType: 'fake' }), /không hợp lệ/)
  assert.throws(() => validateDraft(fields, []), /không hợp lệ/)
})

test('guidance only offers documents when a real document was issued', () => {
  assert.equal(requestGuidance({ endTime: 'now', endActivityId: 'end-approved' }, {}, null).nextAction, 'contact')
  assert.equal(requestGuidance({ endTime: 'now', endActivityId: 'end-approved' }, { documentId: 'doc' }, null).nextAction, 'documents')
  assert.equal(requestGuidance({}, {}, { taskDefinitionKey: 'supplement' }).nextAction, 'supplement')
  assert.equal(requestGuidance({}, { issueError: 'Quota' }, { taskDefinitionKey: 'ctsvReview' }).nextAction, 'wait')
  assert.match(requestGuidance({}, {}, null).summary, /kiểm tra|xử lý/)
})

test('revision history keeps before and after and clears stale screening and approval fields', () => {
  const vars = revisionVariables(fields, { docType: 'xe-buyt', title: 'Cũ', note: 'cũ', comment: 'Nêu rõ mục đích', supplementBefore: JSON.stringify({ docType: 'xe-buyt', title: 'Cũ', note: 'cũ' }) }, { docType: 'xe-buyt', title: 'Mới', note: '' }, '2280600001')
  const byName = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  const revisions = parseRevisions(byName.revisionHistory)
  assert.equal(revisions.length, 1)
  assert.equal(revisions[0].question, 'Nêu rõ mục đích')
  assert.deepEqual(revisions[0].changes, [{ id: 'title', name: 'Mục đích', before: 'Cũ', after: 'Mới' }, { id: 'note', name: 'Ghi chú', before: 'cũ', after: '' }])
  assert.equal(byName.aiVerdict, '')
  assert.equal(byName.exceptionNote, '')
  assert.equal(byName.issueError, '')
  assert.equal(byName.ruleOk, false)
  assert.equal(byName.note, '')
  assert.throws(() => parseRevisions('{'), /lịch sử/)
})

test('screening rule comes from the trusted process XML only', () => {
  assert.equal(readScreeningRule('<dataObject id="screeningRule"><extensionElements><flowable:value>check_eligibility</flowable:value></extensionElements></dataObject>'), 'check_eligibility')
  assert.equal(readScreeningRule('<dataObject id="other"><flowable:value>bad</flowable:value></dataObject>'), null)
  assert.throws(() => readScreeningRule('<dataObject id="screeningRule"><flowable:value>../secrets</flowable:value></dataObject>'), /quy tắc/)
})
