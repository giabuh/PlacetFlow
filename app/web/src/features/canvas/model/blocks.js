// SPDX-License-Identifier: Apache-2.0
// The canvas block catalog: palette, titles, icons, port labels, and the ops that add a new block or start a new graph.
import { words } from '../../../core/terms.js'
import { FORMAT, NODE_SIZE, PREFIX, baseOf, nextId, partId, portsOf, usedIds } from './contract.js'
import { branchWord, kindTitle } from './labels.js'

// The plain title of a step kind, with the org's words (model/labels.js). `w` defaults to the current org's words.
export const titleOf = (kind, w = words) => kindTitle({ words: w }, kind)

export const PALETTE = (w = words) => [
  { group: 'Dữ liệu & luật', blocks: [
    { kind: 'lookup', title: titleOf('lookup', w), desc: 'Đọc dữ liệu từ nguồn đã đăng ký' },
    { kind: 'write', title: titleOf('write', w), desc: `Gửi ${w.t('phongBan')} chủ nguồn phiếu thêm hoặc sửa một dòng` },
    { kind: 'rule', title: titleOf('rule', w), desc: 'Bảng luật cho ra giá trị hoặc lý do' },
    { kind: 'branch', title: titleOf('branch', w), desc: 'Chọn đường đi theo điều kiện' },
  ] },
  { group: 'Con người', blocks: [
    { kind: 'approval', title: titleOf('approval', w), desc: 'Một nhóm duyệt, từ chối hoặc yêu cầu bổ sung' },
    { kind: 'staff', title: titleOf('staff', w), desc: `${w.T('nguoiDuyet')} điền thêm thông tin` },
    { kind: 'revise', title: titleOf('revise', w), desc: `${w.T('nguoiGui')} sửa lại ${w.t('hoSo')}` },
  ] },
  { group: 'Hệ thống', blocks: [
    { kind: 'screening', title: titleOf('screening', w), desc: `AI đọc ${w.t('hoSo')} theo tiêu chí` },
    { kind: 'issue', title: titleOf('issue', w), desc: `Tạo và ký ${w.t('vanBan')}` },
  ] },
  { group: 'Sắp có', disabled: true, blocks: [{ kind: null, title: 'Song song', desc: 'Nhiều nhóm duyệt cùng lúc' }] },
]

// `desc` reads the org's word when asked, never at import (core/terms.js is filled after the imports have run).
export const END_ITEM = { kind: 'end', title: 'Kết quả', get desc() { return `Một kết quả cuối của ${words.t('hoSo')}` } }

export const KIND_ICON = {
  start: '▶', lookup: '⌕', rule: '≡', branch: '⑂', approval: '✓', approvalTask: '✓', staff: '✎', revise: '↺', screening: '✦', issue: '▣', issueTask: '▣', write: '⇥', end: '■',
}

const FIXED_LABEL = {
  duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung', issued: 'Đã cấp', failed: 'Cấp lỗi', timer: 'Hết giờ', otherwise: 'Còn lại', out: '',
}

// A branch row reads "Nhánh N" here; flow-view.js swaps in the row's sentence where it has the labels to write it.
export function PORT_LABEL(node) {
  const label = {}
  for (const port of portsOf(node)) {
    const at = node.kind === 'branch' ? node.props.rows.findIndex((r) => r.id === port) : -1
    label[port] = at >= 0 ? branchWord(at) : FIXED_LABEL[port] ?? 'Một đường ra'
  }
  return label
}

const PROPS = {
  lookup: () => ({}),
  rule: (table) => ({ table }),
  branch: () => ({ rows: [], otherwise: true }),
  approval: () => ({ groups: null, groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false }),
  staff: () => ({ groups: null, groupFrom: null, fields: [] }),
  revise: () => ({ fields: [] }),
  screening: () => ({}),
  issue: () => ({}),
  write: () => ({ view: '', op: 'them', key: { column: '', from: '' }, fields: [] }),
  end: () => ({ outcome: 'approved' }),
}

function defaultName(graph, kind) {
  const title = titleOf(kind)
  const taken = new Set(graph.nodes.map((n) => n.name))
  let name = title
  for (let n = 2; taken.has(name); n++) name = `${title} ${n}`
  return name
}

export function newBlockOps(graph, kind, position) {
  if (!Object.hasOwn(PROPS, kind)) throw new Error(`block: unknown kind ${kind}`)
  const used = usedIds(graph)
  const id = nextId(used, PREFIX[kind])
  used.add(id)
  const name = defaultName(graph, kind)
  const side = []
  let table = ''
  if (kind === 'rule') {
    const base = baseOf(graph.process.key || 'moi')
    const files = new Set(graph.tables.map((t) => t.file))
    const keys = new Set(graph.tables.map((t) => t.key))
    let m = 1
    while (files.has(`t${m}`) || keys.has(`${base}_t${m}`)) m++
    table = `${base}_t${m}`
    side.push({ op: 'setTable', key: table, path: '', value: {
      key: table, file: `t${m}`, fileId: `${base}T${m}`, fileName: name, name, hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [],
    } })
  }
  if (kind === 'screening' && graph.screening === null) {
    side.push({ op: 'setProcess', path: 'screening', value: { criteria: [], normal: [], fields: [], context: [], attachment: false } })
  }
  if (kind === 'issue' && graph.document === null) side.push({ op: 'setProcess', path: 'document', value: { template: null, ledger: null } })
  const parts = kind === 'approval' ? { gateway: partId(id, 'Gw', used), doneFlow: partId(id, 'Done', used) }
    : kind === 'issue' ? { gateway: partId(id, 'Gw', used), toFlow: partId(id, 'Done', used) } : {}
  const node = { id, kind, name, position: { ...position }, size: { ...NODE_SIZE }, doc: '', props: PROPS[kind](table), parts,
    timer: kind === 'screening' ? { id: partId(id, 'Timer', used), duration: 'PT2M', edge: null } : null }
  return { id, ops: [{ op: 'addNode', node }, ...side] }
}

export function newGraph({ managers }) {
  const node = (id, kind, name, x, props, y = 0) => ({ id, kind, name, position: { x, y }, size: { ...NODE_SIZE }, doc: '', props, parts: {}, timer: null })
  return {
    format: FORMAT,
    process: { key: '', keySource: 'name', name: '', description: '', department: '', managers, starters: null, licence: null, doc: '' },
    layout: 'di', viewOnly: null, lookups: [], tables: [], screening: null, document: null,
    nodes: [
      node('start', 'start', titleOf('start'), 0, { fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }] }),
      // Ids match the server's endRenames, so saving renames nothing.
      node('end-approved', 'end', 'Được duyệt', 560, { outcome: 'approved' }),
      node('end-rejected', 'end', 'Bị từ chối', 560, { outcome: 'rejected' }, 140),
    ],
    edges: [], notes: [], imports: null, dropped: [],
  }
}

const idsOf = (list) => new Set(list.map((x) => x.id))
export function newFieldId(graph) {
  return nextId(new Set([...usedIds(graph), ...graph.nodes.flatMap((n) => [...idsOf(n.props.fields ?? [])])]), 'muc')
}
export const newEnumId = (field) => nextId(idsOf(field.values ?? []), 'gt')
export function newLookupName(graph, view) {
  // LOOKUP_NAME is letters only: a word starting with a digit adds nothing, and an empty result starts from x.
  let name = view.split('_').map((w) => w[0] ?? '').join('').toLowerCase().replace(/[^a-z]/g, '') || 'x'
  const taken = new Set(graph.lookups.map((l) => l.name))
  while (taken.has(name)) name += 'x'
  return name
}
