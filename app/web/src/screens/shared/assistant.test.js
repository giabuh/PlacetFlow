// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NOTE_CODES, repairPart } from '../../../../server/proposal-repair.js'
import { SOURCES } from '../../../../server/test-sources.js'
import { aiFromCriteria, BUSY_LIMIT_MS, clearGoiY, createRun, formHasContent, goiYKey, NOTE_TEXT_CODES, noteText, notesByStep, readGoiY, saveGoiY, waitedSeconds } from './assistant.js'
import { emptySpec, formErrors, loadSpec, setMarkedColumn, setTop } from '../designer/form-state.js'
const ok = (part, extra = {}) => ({ part, status: 'ok', spec: { name: `sau-${part}` }, notes: [{ step: part * 2, kind: 'check', code: 'x', params: {} }], openErrors: 0, ...extra })
const failed = (part) => ({ part, status: 'failed', spec: { name: `giu-${part}` }, notes: [{ step: part, kind: 'fill', code: 'part_failed', params: { steps: [part] } }], openErrors: 0 })
const http = (status, body) => Object.assign(new Error(body?.message ?? 'x'), { status, body })
const memory = (seed = {}) => {
  const data = new Map(Object.entries(seed))
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) }
}
const scripted = (...answers) => {
  const seen = []
  const send = async (body) => {
    seen.push(body)
    const a = answers[Math.min(seen.length - 1, answers.length - 1)]
    if (a instanceof Error) throw a
    return typeof a === 'function' ? a(body) : a
  }
  return { send, seen }
}
const run = (send, more = {}) => createRun({ description: 'Mô tả', send, wait: async () => {}, ...more })
test('the parts go in order, each with the previous spec; all right finishes with notes and criteria', async () => {
  const { send, seen } = scripted(ok(1), ok(2), ok(3, { aiCriteria: ['A'] }))
  const r = run(send)
  await r.start()
  assert.deepEqual(seen.map((b) => [b.part, b.partial?.name]), [[1, undefined], [2, 'sau-1'], [3, 'sau-2']])
  assert.deepEqual([r.state.status, r.state.parts, r.state.aiCriteria, r.state.failedAt], ['finished', ['done', 'done', 'done'], ['A'], null])
  assert.equal(r.allNotes().length, 3)
})
test('part 1 failed stops, with nothing to open; parts 2 and 3 failed go on and offer a retry at the end', async () => {
  const first = scripted(failed(1))
  const a = run(first.send)
  await a.start()
  assert.deepEqual([first.seen.length, a.state.status, a.hasPartial()], [1, 'part1-failed', false])
  const second = scripted(ok(1), failed(2), ok(3))
  const b = run(second.send)
  await b.start()
  assert.deepEqual([second.seen.length, b.state.status, b.state.parts, b.state.failedAt], [3, 'finished', ['done', 'failed', 'done'], 2])
  assert.equal(second.seen[2].partial.name, 'giu-2')
})
test('a retry sends that part\'s own input again and reruns the later parts, dropping their old notes', async () => {
  const { send, seen } = scripted(ok(1), failed(2), ok(3, { aiCriteria: ['cu'] }), ok(2), ok(3))
  const r = run(send)
  await r.start()
  await r.retry()
  assert.deepEqual(seen.slice(3).map((b) => [b.part, b.partial.name]), [[2, 'sau-1'], [3, 'sau-2']])
  assert.deepEqual([r.state.parts, r.state.failedAt, r.state.aiCriteria], [['done', 'done', 'done'], null, []])
  assert.equal(r.allNotes().filter((n) => n.code === 'part_failed').length, 0)
})
test('a 503, a limit 429 and any other failure stop and keep the partial; "Mở phần đã có" only after part 1', async () => {
  for (const [error, status] of [[http(503), 'unavailable'], [http(429, { message: 'Rate limit exceeded' }), 'limited'], [http(500), 'failed-other'], [new TypeError('Failed to fetch'), 'failed-other']]) {
    const { send, seen } = scripted(ok(1), error)
    const r = run(send)
    await r.start()
    assert.deepEqual([seen.length, r.state.status, r.state.failedAt, r.state.spec.name, r.hasPartial()], [2, status, 2, 'sau-1', true], status)
  }
  const down = run(scripted(http(503)).send)
  await down.start()
  assert.equal(down.hasPartial(), false)
})
test('busy only waits, as one attempt, for 2 minutes at most; then it stops and keeps the partial', async () => {
  const BUSY = http(429, { code: 'busy', message: 'bận' })
  let clock = 0
  const waits = []
  const statuses = []
  const never = scripted(ok(1), BUSY)
  const r = createRun({ description: 'x', send: never.send, wait: async (ms) => { waits.push(ms); clock += ms }, now: () => clock, onChange: (s) => statuses.push(s.status) })
  await r.start()
  assert.equal(waits.length, BUSY_LIMIT_MS / 10_000)
  assert.ok(waits.every((ms) => ms === 10_000))
  assert.ok(statuses.includes('busy'))
  assert.deepEqual([r.state.status, r.state.spec.name], ['busy-timeout', 'sau-1'])
  const once = scripted(BUSY, ok(1), ok(2), ok(3))
  const fine = run(once.send)
  await fine.start()
  assert.deepEqual([once.seen.length, fine.state.status], [4, 'finished'])
})
test('Review Focus 5: Dừng ignores the running call; a late answer cannot touch a newer run or a stopped one', async () => {
  let answerLate
  const late = new Promise((r) => { answerLate = r })
  let inSecond
  const second = new Promise((d) => { inSecond = d })
  const { send, seen } = scripted(ok(1), () => { inSecond(); return late }, ok(2, { spec: { name: 'moi-2' } }), ok(3, { spec: { name: 'moi-3' } }))
  const r = run(send)
  const going = r.start()
  await second
  r.stop()
  assert.equal(r.state.status, 'stopped')
  const retrying = r.retry()
  answerLate(ok(2, { spec: { name: 'cu-tre' } }))
  await Promise.all([going, retrying])
  assert.equal(seen.length, 4, 'the stopped run sent nothing further')
  assert.equal(r.state.spec.name, 'moi-3', 'the late answer of the stopped call never landed')
  const stopped = scripted(ok(1), http(429, { code: 'busy' }))
  const waiting = createRun({ description: 'x', send: stopped.send, wait: async () => { waiting.stop() } })
  await waiting.start()
  assert.deepEqual([waiting.state.status, stopped.seen.length], ['stopped', 2], 'a stop during a busy wait resends nothing')
})
test('Review Focus 5: a second suggestion replaces the old notes; a damaged or missing record reads as none', () => {
  const storage = memory()
  saveGoiY(storage, 'k', { notes: [{ code: 'a' }], aiCriteria: ['cu'] })
  saveGoiY(storage, 'k', { notes: [], aiCriteria: ['moi'] })
  assert.deepEqual(readGoiY(storage, 'k'), { notes: [], aiCriteria: ['moi'] })
  assert.equal(goiYKey('dxos.thietKe.an.moi'), 'dxos.thietKe.an.moi.goiY')
  clearGoiY(storage, 'k')
  assert.equal(readGoiY(storage, 'k'), null)
  assert.equal(readGoiY(memory({ 'k.goiY': '{oops' }), 'k'), null)
  assert.doesNotThrow(() => saveGoiY({ setItem: () => { throw new Error('quota') } }, 'k', {}))
})
test('the hand-off keeps the form\'s managers and turns nothing on; only the button sets ai; the manager alone is no content to confirm', () => {
  assert.deepEqual([formHasContent({ ...emptySpec(), managers: ['x'] }), formHasContent({ ...emptySpec(), name: 'A' })], [false, true])
  const handed = setTop(loadSpec({ name: 'A', managers: [], fields: [] }), { managers: ['hanh-chinh'] })
  assert.deepEqual(handed.managers, ['hanh-chinh'])
  assert.equal('ai' in handed, false)
  assert.deepEqual(aiFromCriteria(handed, ['Giá cao']).ai, { criteria: ['Giá cao'], fields: [], context: [] })
})
test('every note code has a text, with its params and the organization\'s words', () => {
  assert.deepEqual(NOTE_CODES.filter((c) => !NOTE_TEXT_CODES.includes(c)), [])
  assert.deepEqual(NOTE_TEXT_CODES.filter((c) => !NOTE_CODES.includes(c)), [])
  assert.equal(noteText({ code: 'source_unknown', params: { view: 'x' } }), 'Nguồn "x" không có trong danh mục, đã bỏ.')
  assert.equal(noteText({ code: 'source_personal', params: { label: 'Hồ sơ' } }), 'Người duyệt sẽ thấy dữ liệu của "Hồ sơ". Hãy xem lại ở bước 3.')
  assert.equal(noteText({ code: 'routing_unread', params: { reason: 'Vượt' } }), 'Không đọc được điều kiện "Vượt". Hãy đặt lại phân cấp ở bước 5.')
  assert.equal(noteText({ code: 'routing_unread', params: { reason: '' } }).includes('""'), false, 'an unusable routing has no quoted reason')
  assert.match(noteText({ code: 'level_single_step', params: { name: 'Duyệt', level: 'cao' } }), /"Duyệt".*"cao"/)
  assert.match(noteText({ code: 'cut', params: { what: 'fields', max: 30, name: 'Ghi chú' } }), /quá nhiều mục nên chỉ giữ 30 mục đầu, đã bỏ mục "Ghi chú"/)
  assert.ok(NOTE_CODES.every((code) => noteText({ code, params: { name: 'A', level: 'b', label: 'C', group: 'D', view: 'v', reason: 'r', steps: [1, 2], max: 3 } })), 'no code renders blank')
  assert.deepEqual(notesByStep([{ step: 5 }, { step: 1 }, { step: 5 }]).map((g) => [g.step, g.notes.length]), [[1, 1], [5, 2]])
  assert.deepEqual([3999, 5000, 12999].map(waitedSeconds), [0, 5, 10])
})
// §7.3 writes only what the form's own controls write, so the server's pattern and setMarkedColumn must agree.
const CATALOG = { sources: Object.values(SOURCES), roles: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }], templates: [{ code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt' }] }
const BASE = { name: 'A', fields: [{ id: 'title', name: 'B', type: 'string', required: true }], lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [] }
const repaired = (approvals) => repairPart(3, { approvals, template: 'phieu-phe-duyet' }, { catalog: CATALOG, base: BASE }).spec
test('§7.3 parity: a marked column with a not-found step is what setMarkedColumn writes, and formErrors passes it', () => {
  const spec = repaired([{ name: 'Trưởng', from_column: 'can_bo.nhom_truong_don_vi' }, { name: 'Lãnh đạo', group: ['ban-giam-doc'], only_if_not_found: true }])
  const byForm = setMarkedColumn({ ...spec, approvals: [{ name: 'Trưởng', group: [], decisions: spec.approvals[0].decisions, id: spec.approvals[0].id }, spec.approvals[1]] }, 0, 'cb_nhom_truong_don_vi')
  assert.deepEqual(spec.approvals[0], byForm.approvals[0])
  assert.deepEqual(formErrors(spec), [])
})
test('§7.3 parity: a column step with an ordinary step after it, and an appended not-found step, pass formErrors', () => {
  assert.deepEqual(formErrors(repaired([{ name: 'Trưởng', from_column: 'can_bo.nhom_truong_don_vi' }, { name: 'Lãnh đạo', group: ['ban-giam-doc'] }])), [])
  assert.deepEqual(formErrors(repaired([{ name: 'Trưởng', from_column: 'can_bo.nhom_truong_don_vi' }])), [])
})
