// SPDX-License-Identifier: Apache-2.0
// The designer's routes in the mock, with one process of each shape the form must show: the commonest company shape, one with
// routing, an escalation and a ledger the form only shows, and one view-only. Listed only for the administration page and the
// designer, so the overview's figures do not change.
import { normalizeSpec } from '../../server/spec-normalize.js'
import { SOURCES } from '../../server/test-sources.js'
import { apiError } from '../src/api-error.js'
import { USERS, adminProcess, adminProcesses, manages, roles } from './fixtures.js'
import XAC_NHAN from '../../processes/specs/xac-nhan-sinh-vien.json' with { type: 'json' }
import DE_CUONG from '../../processes/specs/duyet-de-cuong.json' with { type: 'json' }
import TO_TRINH from '../../processes/specs/duyet-to-trinh.json' with { type: 'json' }

const DECISIONS = ['duyet', 'tu-choi', 'bo-sung']
const COMPANY = { specVersion: 1, key: 'de-nghi-mua-sam', name: 'Đề nghị mua sắm', description: 'Nhân viên đề nghị mua sắm, trưởng đơn vị duyệt.', department: 'Hành chính', nextFieldNo: 2, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung cần mua', type: 'string', required: true }], lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }],
  approvals: [{ id: 'buoc1Review', name: 'Trưởng đơn vị duyệt', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'cb_found', value: true }, escalateIf: { var: 'cb_found', value: false } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet' } }
const LEDGER = { specVersion: 1, key: 'de-nghi-chi-phi', name: 'Đề nghị chi phí', description: 'Có định mức và chuyển cấp theo số tiền.', department: 'Tài chính', nextFieldNo: 3, nextStepNo: 3, managers: ['ctsv'], starterGroups: ['nhan-vien'],
  fields: [{ id: 'title', name: 'Nội dung chi', type: 'string', required: true }, { id: 'muc2', name: 'Số tiền', type: 'long', required: true }],
  lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }, { name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' }],
  rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không tìm thấy thông tin của người gửi' }, { when: [{ var: 'dm_found', op: '==', value: false }], reason: 'Chưa có định mức năm nay' }],
  routing: { cases: [{ when: [{ var: 'cb_found', op: '==', value: false }], value: 'cap-cao', reason: 'Không xác định được nơi gửi' }, { when: [{ var: 'dm_found', op: '==', value: false }], value: 'cap-cao', reason: 'Chưa có định mức năm nay' }, { when: [{ var: 'dm_con_lai', op: '<', ref: 'muc2' }], value: 'cap-cao', reason: 'Vượt định mức còn lại' }], default: 'thuong' },
  approvals: [{ id: 'buoc1Review', name: 'Người phụ trách trực tiếp của nơi gửi xem xét nội dung, số tiền và chứng từ đi kèm trước khi chuyển', groupFrom: 'cb_nhom_truong_don_vi', decisions: DECISIONS, onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cap-cao' } }, { id: 'buoc2Review', name: 'Ban Giám đốc duyệt', group: ['ban-giam-doc'], decisions: DECISIONS }],
  document: { template: 'phieu-phe-duyet', ledger: { amount: 'muc2', unit: 'cb_don_vi' } } }
const SPECS = Object.fromEntries([COMPANY, LEDGER, XAC_NHAN, DE_CUONG, TO_TRINH].map((spec) => [spec.key, spec]))
const VIEW_ONLY_KEY = 'de-nghi-chung'
const HAS_ERRORS_MESSAGE = 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại'
const OTHER_GROUP = 'Quy trình này do nhóm khác quản lý'
const row = (key, name, hasSpec, health) => ({ key, name, version: 4, deployedAt: new Date(Date.now() - 864e5).toISOString(), running: 3, managers: ['ctsv'], hasSpec, health })

export const catalog = () => ({ sources: Object.values(SOURCES), roles: roles().filter((r) => r.ma !== 'admin'), templates: [{ code: 'phieu-xac-nhan-chung', label: 'Phiếu xác nhận' }, { code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt' }] })

// A bundled process has its own version and count; the two below stand for processes made in the designer.
const facts = (key) => ({ version: adminProcess(key)?.version ?? 4, running: adminProcess(key)?.running ?? 3 })

export function specAnswer(key) {
  if (SPECS[key]) return { spec: SPECS[key], viewOnlyReason: null, ...facts(key), graph: graphOf(SPECS[key]) }
  if (key !== VIEW_ONLY_KEY) return null
  return { spec: null, viewOnlyReason: 'Tệp này được viết tay, nên chỉ xem được sơ đồ.', ...facts(key), graph: graphOf({ ...COMPANY, rules: [] }) }
}

const isKnown = (key) => !!(SPECS[key] || adminProcess(key) || key === VIEW_ONLY_KEY)
const managersOf = (key) => adminProcess(key)?.managers ?? ['ctsv']
const refusal = (status, message, extra = {}) => apiError(status, { message, ...extra })

// As GET …/spec/:key: an unknown key is a 404, a process of another group a 403.
export function specRefusal(key, who) {
  if (!isKnown(key)) return refusal(404, 'Không tìm thấy quy trình')
  return manages(who, managersOf(key)) ? null : refusal(403, OTHER_GROUP)
}

export function previewAnswer(spec, who) {
  const normal = normalizeSpec(spec)
  const taken = !isKnown(normal.key) ? 'new' : manages(who, managersOf(normal.key)) ? 'yours' : 'other'
  // As the BFF: nobody may create a process for a group they are not in.
  const author = taken === 'new' && normal.managers?.length && !manages(who, normal.managers) ? [{ step: 1, field: 'managers', message: 'Quy trình mới phải giao cho ít nhất một nhóm bạn thuộc về' }] : []
  const errors = [...errorsOf(normal), ...author]
  return { spec: normal, errors, graph: errors.length ? null : graphOf(normal), keyStatus: taken }
}

// server/builder-try.js cannot load in the browser (it deploys draft tables), so its pure part is written again here, and
// parity compares the two: tryVariables, trySteps, and the rule and route tables a real try runs on Flowable.
const DEFAULTS = { text: '', number: 0, boolean: false }
const coerce = (raw, kind) => (kind === 'number' ? Number(raw) : kind === 'boolean' ? raw === true || raw === 'true' : String(raw))
const SAMPLE = { text: (column) => `mau-${column}`, number: () => 1, boolean: () => false }
function tryInputs(spec, { values, looked, useOwnRecord, readKeys }, who) {
  const errors = []
  const defaults = []
  const vars = { initiator: USERS[who].preferred_username }
  for (const f of spec.fields) {
    if (!f.required || f.type === 'file') continue
    const value = values?.[f.id]
    if (value === undefined || value === null || value === '') errors.push({ field: `values.${f.id}`, message: `Hãy nhập ${f.name}` })
    else if (f.type === 'long' && !Number.isFinite(Number(value))) errors.push({ field: `values.${f.id}`, message: `${f.name} phải là số` })
    else vars[f.id] = f.type === 'long' ? Number(value) : String(value)
  }
  for (const l of spec.lookups) {
    const { cot } = SOURCES[l.view]
    // What the BFF would read: here, a made-up row that is always found.
    const read = !!readKeys?.[l.name] || (useOwnRecord === true && l.from === 'initiator')
    const asked = looked?.[`${l.name}_found`]
    if (!read && typeof asked !== 'boolean') { errors.push({ field: `looked.${l.name}_found`, message: `Hãy chọn tìm thấy hay không tìm thấy ở nguồn ${l.name}` }); continue }
    const found = read || asked
    vars[`${l.name}_found`] = found
    for (const [column, { kieu }] of Object.entries(cot)) {
      const raw = !found ? undefined : read ? SAMPLE[kieu](column) : looked[`${l.name}_${column}`]
      const usable = raw !== undefined && raw !== null && raw !== ''
      if (found && !usable) defaults.push(`${l.name}_${column}`)
      vars[`${l.name}_${column}`] = usable ? coerce(raw, kieu) : DEFAULTS[kieu]
    }
  }
  return { vars, defaults, errors }
}

const COMPARE = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b }
const holds = (c, vars) => COMPARE[c.op](vars[c.var], 'ref' in c ? vars[c.ref] : c.value)
const allHold = (when, vars) => when.every((c) => holds(c, vars))
const stepOf = (a, vars) => ({ id: a.id, name: a.name, group: a.groupFrom ? String(vars[a.groupFrom] ?? '') : a.group.join(', ') })
function stepsOf(spec, vars) {
  const steps = []
  for (const a of spec.approvals) {
    if (a.onlyIf && vars[a.onlyIf.var] !== a.onlyIf.value) continue
    steps.push(stepOf(a, vars))
    if (a.escalateIf && vars[a.escalateIf.var] !== a.escalateIf.value) break
  }
  return [...steps, { id: 'issue', name: spec.document.stepName ?? 'Cấp văn bản', group: '' }]
}

// Why POST …/try refuses, in the route's order, or null.
export function tryRefusal(body, who) {
  const { spec, errors } = previewAnswer(body.spec, who)
  const taken = isKnown(spec.key) && !manages(who, managersOf(spec.key))
  if (errors.length) return refusal(400, HAS_ERRORS_MESSAGE, { errors })
  if (taken) return refusal(403, OTHER_GROUP)
  for (const l of spec.lookups) {
    const source = SOURCES[l.view]
    if (body.readKeys?.[l.name] && source.ca_nhan !== false) return refusal(400, `Nguồn "${source.nhan}" chứa dữ liệu cá nhân: không đọc được theo mã nhập tay`)
  }
  const inputs = tryInputs(spec, body, who).errors
  return inputs.length ? refusal(400, 'Hãy điền đủ giá trị để chạy thử', { errors: inputs }) : null
}

export function tryAnswer(body, who = 'admin') {
  const normal = normalizeSpec(body.spec)
  const { vars, defaults } = tryInputs(normal, body, who)
  const reasons = normal.rules.filter((r) => allHold(r.when, vars)).map((r) => r.reason)
  const capDuyet = normal.routing ? (normal.routing.cases.find((c) => allHold(c.when, vars))?.value ?? normal.routing.default) : null
  if (capDuyet) vars.capDuyet = capDuyet
  return { reasons, capDuyet, steps: stepsOf(normal, vars), defaults }
}

// POST …/deploy in the route's order. `versions` is the mock's memory of what was deployed, and takes the new version. `stale`:
// someone else deployed once while this form was open.
export function deployAnswer({ spec: raw, baseVersion }, who, versions, stale) {
  if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw refusal(400, 'Thiếu phiên bản gốc của bản thiết kế')
  const { spec, errors, keyStatus } = previewAnswer(raw, who)
  if (errors.length) throw refusal(400, HAS_ERRORS_MESSAGE, { errors })
  if (keyStatus === 'other') throw refusal(403, OTHER_GROUP)
  const { key } = spec
  const deployed = isKnown(key) ? facts(key).version : null
  if (stale && versions[key] === undefined && deployed !== null) versions[key] = deployed + 1
  const latest = versions[key] ?? deployed
  if (latest !== baseVersion) throw apiError(409, conflictBody(latest))
  versions[key] = (baseVersion ?? 0) + 1
  return { key, version: versions[key] }
}
// What an upload answers when its embedded spec does not rebuild to the same file (?stripped=1 in the mock).
export const STRIPPED = 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
export const conflictBody = (version) => ({ message: version === null ? 'Quy trình đã bị xóa khỏi nền tảng' : `Quy trình đã có phiên bản ${version} mới hơn bản bạn đang sửa`, version })
export const adminRows = (who) => [
  ...adminProcesses(who).map((p) => ({ ...p, hasSpec: true, health: { deadLetters: 0, oldestReviewDays: null } })),
  ...(manages(who, ['ctsv']) ? [row(COMPANY.key, COMPANY.name, true, { deadLetters: 0, oldestReviewDays: 1 }), row(LEDGER.key, LEDGER.name, true, { deadLetters: 2, oldestReviewDays: 5 }), row('de-nghi-chung', 'Đề nghị chung', false, null)] : []),
]

// The wire graph (graphJson in server/progress.js) as a chain; the mock has no BPMN to read one from.
function graphOf(spec) {
  const nodes = []
  const edges = []
  const node = (id, kind, name, flags = {}) => nodes.push({ id, kind, name, review: false, supplement: false, issue: false, ...flags })
  const edge = (from, to, label) => edges.push({ from, to, ...(label && { label }) })
  const reviewId = (a, i) => a.id ?? `buoc${i + 1}Review`
  const entry = (i) => (i === spec.approvals.length ? 'issue' : spec.approvals[i].onlyIf ? `gw${i}` : reviewId(spec.approvals[i], i))
  node('start', 'startEvent', '')
  const services = [spec.lookups.length && ['lookup', 'Tra cứu dữ liệu'], spec.rules.length && ['rule', 'Kiểm tra điều kiện'], spec.routing && ['route', 'Xác định cấp duyệt'], ['screen', 'AI đọc trước']].filter(Boolean)
  let last = 'start'
  for (const [id, name] of services) {
    node(id, 'serviceTask', name)
    edge(last, id)
    last = id
  }
  node('screenTimeout', 'boundaryEvent', '', { attachedTo: 'screen', duration: 'PT2M' })
  edge('screen', 'screenTimeout')
  edge('screenTimeout', entry(0))
  edge('screen', entry(0))
  spec.approvals.forEach((a, i) => {
    if (a.onlyIf) {
      node(`gw${i}`, 'exclusiveGateway', '')
      edge(`gw${i}`, reviewId(a, i))
      edge(`gw${i}`, entry(i + 1))
    }
    node(reviewId(a, i), 'userTask', a.name, { review: true })
    edge(reviewId(a, i), 'end-rejected', 'Từ chối')
    edge(reviewId(a, i), entry(i + 1))
  })
  node('issue', 'serviceTask', spec.document?.stepName ?? 'Cấp văn bản', { issue: true })
  edge('issue', 'end-approved', 'Đã cấp')
  node('end-approved', 'endEvent', 'Hoàn tất')
  node('end-rejected', 'endEvent', 'Từ chối')
  return { start: 'start', nodes, edges }
}

// A small stand-in for the schema, since server/spec.js cannot load in the browser.
function errorsOf(spec) {
  const blank = (s) => !String(s ?? '').trim()
  return [
    blank(spec.name) && { step: 1, field: 'name', message: 'Hãy đặt tên' },
    !spec.managers?.length && { step: 1, field: 'managers', message: 'Hãy chọn nhóm quản lý' },
    !spec.openToAll && !spec.starterGroups?.length && { step: 1, field: 'starterGroups', message: 'Hãy chọn ai được gửi' },
    !spec.fields?.length && { step: 2, field: 'fields', message: 'Cần ít nhất một mục cần điền' },
    ...(spec.rules ?? []).flatMap((r, i) => (blank(r.reason) ? [{ step: 4, field: `rules.${i}.reason`, message: 'Hãy ghi lý do' }] : [])),
    !spec.approvals?.length && { step: 5, field: 'approvals', message: 'Cần ít nhất một cấp duyệt' },
    blank(spec.document?.template) && { step: 6, field: 'document.template', message: 'Hãy chọn mẫu giấy' },
  ].filter(Boolean)
}

// The assistant's three answers. Normalized as the BFF's: a parity test compares shapes.
const SUGGEST_NOTES = { 1: [{ step: 1, kind: 'check', code: 'description_used', params: {} }], 2: [{ step: 3, kind: 'check', code: 'source_personal', params: { label: 'Hồ sơ nhân viên' } }], 3: [{ step: 5, kind: 'fill', code: 'approver_missing', params: { name: 'Bước cuối', unmatched: 'trưởng ca' } }] }
const PART1 = { name: 'Đề nghị mua thiết bị', description: 'Đề nghị mua thiết bị kèm số tiền', department: '', fields: [{ name: 'Nội dung', type: 'string', required: true }, { name: 'Số tiền', type: 'long', required: true }] }
const PART2 = { ...PART1, lookups: [{ view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [{ when: [{ var: 'muc1', op: '>', value: 20000000 }], reason: 'Trên 20 triệu' }] }
const PART3 = { ...PART2, approvals: [{ name: 'Bước cuối', group: [], decisions: ['duyet', 'tu-choi', 'bo-sung'] }], document: { template: 'phieu-phe-duyet' } }
export function suggestAnswer(part) {
  const spec = normalizeSpec({ document: { template: '' }, ...[PART1, PART2, PART3][part - 1] })
  return { part, status: 'ok', spec, notes: SUGGEST_NOTES[part], ...(part === 3 && { aiCriteria: ['Số tiền cao bất thường so với nội dung'] }), openErrors: 2 }
}
// What the parity test's stub model answers, by the tool's description.
export const suggestArgs = (description) => (description.startsWith('Đề xuất tên') ? PART1 : description.startsWith('Đề xuất nguồn')
  ? { lookups: [{ view: 'can_bo', from: 'initiator' }], rules: [{ when: [{ var: 'muc1', op: '>', value: 20000000 }], reason: 'Trên 20 triệu' }] }
  : { approvals: [{ name: 'Bước cuối', group: ['khong-co'], unmatched: 'trưởng ca' }], template: 'phieu-phe-duyet', ai_criteria: ['Số tiền cao bất thường so với nội dung'] })
