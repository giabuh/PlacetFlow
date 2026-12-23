// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateDraft, requestGuidance, revisionVariables, parseRevisions } from '../assistance.ts'
import type { FormProperty, RevisionChange } from '../types.ts'

const fields: FormProperty[] = [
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
  assert.equal(requestGuidance({}, { initiator: 'sv1' }, { assignee: 'sv1', name: 'Bổ sung thông tin' }).nextAction, 'supplement')
  assert.equal(requestGuidance({}, { initiator: 'sv1', issueError: 'Quota' }, { assignee: null, name: 'Phòng CTSV duyệt' }).nextAction, 'wait')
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

test('guidance follows the organization\'s words, and the default words read as before', () => {
  const words = { deNghi: 'phiếu', vanBan: 'giấy tờ', donVi: 'bộ phận', nguoiDuyet: 'quản lý' }
  assert.equal(requestGuidance({}, {}, null, words).summary, 'Phiếu đang được kiểm tra và xử lý. Bạn chưa cần làm gì.')
  assert.equal(requestGuidance({}, {}, null).summary, 'Đề nghị đang được kiểm tra và xử lý. Bạn chưa cần làm gì.')
  assert.match(requestGuidance({ endTime: 'x', endActivityId: 'end-rejected' }, {}, null, words).summary, /^Phiếu đã bị từ chối\. Hãy đọc ý kiến quản lý, rồi sửa và gửi lại/)
  assert.equal(requestGuidance({ endTime: 'x', endActivityId: 'end-approved' }, { documentId: 'd' }, null, words).label, 'Xem giấy tờ')
})

test('guidance marks what the state alone does not say', () => {
  assert.equal(requestGuidance({}, { issueError: 'Quota' }, { assignee: null, name: 'Duyệt' }).problem, true)
  assert.equal(requestGuidance({ endTime: 'x', endActivityId: 'end-approved' }, {}, null).problem, true, 'approved, and no paper came')
  assert.equal(requestGuidance({ endTime: 'x', endActivityId: 'end-rejected' }, {}, null).problem, undefined)
  assert.equal(requestGuidance({}, {}, { assignee: null, name: 'Duyệt' }).problem, undefined)
})

test('the sender\'s answer to the reviewer is kept with the round it belongs to', () => {
  const rounds = (reply?: string) => parseRevisions(revisionVariables(fields, { comment: 'Vì sao?' }, { docType: 'xe-buyt', title: 'A' }, 'sv1', undefined, reply).find((v) => v.name === 'revisionHistory')!.value)
  assert.equal(rounds('Đã nộp bản giấy')[0]!.reply, 'Đã nộp bản giấy')
  assert.equal('reply' in rounds()[0]!, false)
})

test('an approved end reads approved whatever its suffix; with no issue step it says approved, not "no document"', () => {
  const ended = (endActivityId: string) => ({ endTime: '2026-11-05T00:00:00Z', endActivityId })
  assert.equal(requestGuidance(ended('end-approved-2'), { documentId: 'd1' }, null).nextAction, 'documents')
  assert.match(requestGuidance(ended('end-rejected-2'), {}, null).summary, /bị từ chối/)
  assert.match(requestGuidance(ended('end-approved'), {}, null).summary, /chưa ghi nhận/)
  const plain = requestGuidance(ended('end-approved-2'), { approvalTrail: JSON.stringify([{ step: 'Duyệt', by: 'a', decision: 'duyet' }]) }, null, undefined, { hasIssue: false })
  assert.deepEqual({ nextAction: plain.nextAction, label: plain.label }, { nextAction: 'done', label: 'Đã duyệt' })
  assert.match(plain.summary, /đã được duyệt/)
  const alone = requestGuidance(ended('end-approved'), {}, null, undefined, { hasIssue: false })
  assert.deepEqual([alone.label, alone.summary], ['Hoàn thành', 'Đề nghị đã hoàn thành.'], 'nobody approved it')
  for (const history of [ended('end-other'), { endTime: '2026-11-05T00:00:00Z', endActivityId: null }]) {
    const { summary, nextAction } = requestGuidance(history, {}, null)
    assert.match(summary, /^Đề nghị đã hủy, không có quyết định/)
    assert.equal(nextAction, 'done')
  }
})

const reviseProps: FormProperty[] = [
  { id: 'title', name: 'Tiêu đề', type: 'string', writable: true, required: true },
  { id: 'soTien', name: 'Số tiền', type: 'long', writable: true, required: true },
  { id: 'soLuong', name: 'Số lượng', type: 'long', writable: true },
]

test('a revise reached without bo-sung compares with the current values, not a stale snapshot', () => {
  const previous = { title: 'Cũ', soTien: 5, decision: '', supplementBefore: JSON.stringify({ title: 'Rất cũ', soTien: 1 }) }
  const vars = revisionVariables(reviseProps, previous, { title: 'Cũ', soTien: 7 }, 'u1')
  const changes = JSON.parse(vars.find((v) => v.name === 'supplementChanges')!.value as string) as RevisionChange[]
  assert.deepEqual(changes.map((c) => [c.id, c.before, c.after]), [['soTien', 5, 7]])
})

test('a revise after bo-sung keeps comparing with the snapshot the reviewer took', () => {
  const previous = { title: 'Mới hơn', soTien: 9, decision: 'bo-sung', supplementBefore: JSON.stringify({ title: 'Cũ', soTien: 5 }) }
  const changes = JSON.parse(revisionVariables(reviseProps, previous, { title: 'Cũ', soTien: 6 }, 'u1').find((v) => v.name === 'supplementChanges')!.value as string) as RevisionChange[]
  assert.deepEqual(changes.map((c) => c.id), ['soTien'])
})

test('a malformed snapshot without bo-sung does not throw and compares with the current values', () => {
  const previous = { title: 'Cũ', soTien: 5, decision: 'duyet', supplementBefore: 'not json' }
  const changes = JSON.parse(revisionVariables(reviseProps, previous, { title: 'Cũ', soTien: 7 }, 'u1').find((v) => v.name === 'supplementChanges')!.value as string) as RevisionChange[]
  assert.deepEqual(changes.map((c) => [c.id, c.before, c.after]), [['soTien', 5, 7]])
})

test('revised long fields are written as long; an empty optional one stays an empty string', () => {
  const vars = revisionVariables(reviseProps, { decision: 'bo-sung', supplementBefore: '{}' }, { title: 'A', soTien: 12 }, 'u1')
  assert.deepEqual(vars.slice(0, 3), [
    { name: 'title', type: 'string', value: 'A' },
    { name: 'soTien', type: 'long', value: 12 },
    { name: 'soLuong', type: 'string', value: '' },
  ])
  assert.deepEqual(vars.at(-1), { name: 'ruleOk', type: 'boolean', value: false })
})
