// SPDX-License-Identifier: Apache-2.0
// The designer's routes in the mock, with one process of each shape the form must show: the commonest company shape, one with
// routing, an escalation and a ledger the form only shows, and one view-only. Listed only for the administration page and the
// designer, so the overview's figures do not change.
import { normalizeSpec } from '../../server/spec-normalize.js'
import { SOURCES } from '../../server/test-sources.js'
import { adminProcesses, manages, roles } from './fixtures.js'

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
const SPECS = { [COMPANY.key]: COMPANY, [LEDGER.key]: LEDGER }
const row = (key, name, hasSpec, health) => ({ key, name, version: 4, deployedAt: new Date(Date.now() - 864e5).toISOString(), running: 3, managers: ['ctsv'], hasSpec, health })

export const catalog = () => ({ sources: Object.values(SOURCES), roles: roles(), templates: [{ code: 'phieu-xac-nhan-chung', label: 'Phiếu xác nhận' }, { code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt' }] })

export function specAnswer(key) {
  if (SPECS[key]) return { spec: SPECS[key], viewOnlyReason: null, version: 4, running: 3, graph: graphOf(SPECS[key]) }
  return { spec: null, viewOnlyReason: 'Tệp này được viết tay, nên chỉ xem được sơ đồ.', version: 4, running: 3, graph: graphOf({ ...COMPANY, rules: [] }) }
}

export function previewAnswer(spec, who) {
  const normal = normalizeSpec(spec)
  const errors = errorsOf(normal)
  const taken = adminRows(who).some((r) => r.key === normal.key) ? 'yours' : normal.key === 'duyet-to-trinh' ? 'other' : 'new'
  return { spec: normal, errors, graph: errors.length ? null : graphOf(normal), keyStatus: taken }
}
export function tryAnswer({ spec, looked = {} }) {
  const normal = normalizeSpec(spec)
  const reasons = normal.rules.filter((r) => r.when.every((c) => 'value' in c && looked[c.var] === c.value)).map((r) => r.reason)
  return { reasons, capDuyet: normal.routing ? normal.routing.default : null, steps: normal.approvals.map((a) => ({ id: a.id, name: a.name, group: a.group?.[0] ?? a.groupFrom })), defaults: normal.lookups.flatMap((l) => (looked[`${l.name}_found`] === false ? [] : [`${l.name}_${l.column}`])) }
}
// What an upload answers when its embedded spec does not rebuild to the same file (?stripped=1 in the mock).
export const STRIPPED = 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
export const conflictBody = (version) => ({ message: 'Đã có phiên bản mới hơn', version })
export const adminRows = (who) => [
  ...adminProcesses(who).map((p) => ({ ...p, hasSpec: false, health: { deadLetters: 0, oldestReviewDays: null } })),
  ...(manages(who, ['ctsv']) ? [row(COMPANY.key, COMPANY.name, true, { deadLetters: 0, oldestReviewDays: 1 }), row(LEDGER.key, LEDGER.name, true, { deadLetters: 2, oldestReviewDays: 5 }), row('de-nghi-chung', 'Đề nghị chung', false, null)] : []),
]

// The wire graph (graphJson in server/progress.js) as a chain; the mock has no BPMN to read one from.
function graphOf(spec) {
  const nodes = []
  const edges = []
  const node = (id, kind, name, flags = {}) => nodes.push({ id, kind, name, review: false, supplement: false, issue: false, ...flags })
  const edge = (from, to) => edges.push({ from, to })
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
  node('screenTimeout', 'boundaryEvent', '')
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
    edge(reviewId(a, i), 'end-rejected')
    edge(reviewId(a, i), entry(i + 1))
  })
  node('issue', 'serviceTask', 'Cấp phiếu', { issue: true })
  edge('issue', 'end-approved')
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
