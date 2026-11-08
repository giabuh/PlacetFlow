// SPDX-License-Identifier: Apache-2.0
// What each block card shows (up to 4 summary lines) and the card size that follows from it.
import { DECISION_ORDER, portsOf } from './contract.js'
import { sentenceOf, rulesOf } from './sentences.js'
import { roleNamer } from './managers.js'
import { ALWAYS, variablesOf } from '../forms/table-vars.js'
import { byOrder } from '../forms/lookup-columns.js'

const MAX = 4
const ICON = { string: 'Aa', long: '#', enum: '◉', file: '📎' }
const line = (text, icon = '') => ({ icon, text, muted: false })
const prompt = (text) => ({ icon: '', text, muted: true })
const UNIT = { D: 'ngày', H: 'giờ', M: 'phút' }
// shortcut: only P<n>D, PT<n>H and PT<n>M read as words, anything else shows its ISO text.
const hanOf = (d) => {
  const m = /^P(?:(\d+)D|T(\d+)([HM]))$/.exec(d ?? '')
  return m ? `Hạn ${m[1] ?? m[2]} ${UNIT[m[1] ? 'D' : m[3]]}` : `Hạn ${d}`
}
const DECISION = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const fieldLines = (fields) => (fields.length ? fields.map((f) => line(f.name + (f.required ? ' *' : ''), ICON[f.type] ?? 'Aa')) : [prompt('Chưa có mục nào')])

export function linesOf(node, graph, catalog) {
  const { props } = node
  const label = new Map(variablesOf(graph, catalog).map((v) => [v.id, v.label]))
  const labelOf = (v) => label.get(v) ?? v
  const roleOf = roleNamer(catalog.roles)
  switch (node.kind) {
    case 'start': case 'revise':
      return fieldLines(props.fields)
    case 'lookup':
      if (!graph.lookups.length) return [prompt('Chưa chọn nguồn dữ liệu')]
      return byOrder(graph.lookups).map((l) => line(`${catalog.sources.find((s) => s.view === l.view)?.nhan ?? l.view}, theo ${l.from === 'initiator' ? 'người gửi' : labelOf(l.from)}`))
    case 'rule': {
      const table = graph.tables.find((t) => t.key === props.table)
      if (!table?.rows.length) return [prompt('Chưa có quy tắc')]
      return rulesOf(table).map((r) => line(`${r.when.length ? `Nếu ${r.when.map((c) => (c.raw ? `${labelOf(c.var)} ${c.raw}` : sentenceOf(c, labelOf, roleOf))).join(' và ')}` : ALWAYS} → ${Object.entries(r.then).map(([k, v]) => (k === 'capDuyet' ? roleOf(v?.raw ?? v) : (v?.raw ?? v))).join(', ')}`))
    }
    case 'branch':
      if (!props.rows.length) return [prompt('Chưa có điều kiện')]
      return props.rows.map((r) => line(r.when.map((c) => sentenceOf(c, labelOf, roleOf)).join(' và ') || 'Không điều kiện'))
    case 'approval': case 'approvalTask': case 'staff': {
      const out = []
      if (node.timer) out.push(line(hanOf(node.timer.duration))) // first, so "+ N mục nữa" never hides it
      if (props.groupFrom) out.push(line(`Theo ${labelOf(props.groupFrom)}`))
      else if (props.groups?.length) out.push(...props.groups.map((g) => line(roleOf(g))))
      else if (node.kind !== 'staff') out.push(prompt('Chưa chọn nhóm duyệt'))
      if (node.kind === 'staff') out.push(...fieldLines(props.fields))
      return out
    }
    case 'screening':
      return [line(`${graph.screening?.criteria.length ?? 0} tiêu chí`)]
    case 'issue': case 'issueTask': {
      const code = graph.document?.template
      return [code ? line(catalog.templates.find((t) => t.code === code)?.label ?? code) : prompt('Chưa chọn mẫu văn bản')]
    }
    case 'end': // the outcome shows as the card's fill and header, so no line
      return []
    default:
      return []
  }
}

export function summaryOf(node, graph, catalog) {
  const all = linesOf(node, graph, catalog)
  return { lines: all.slice(0, MAX), more: Math.max(0, all.length - MAX) }
}

// Size ops for every block whose stored size differs from its card size, so layout and export use real sizes.
export function sizeOps(graph, catalog) {
  return graph.nodes.flatMap((n) => {
    const s = cardSize(n, graph, catalog)
    return n.size.w === s.w && n.size.h === s.h ? [] : [{ op: 'setProps', id: n.id, path: 'size', value: s }]
  })
}

export function cardSize(node, graph, catalog) {
  const { lines, more } = summaryOf(node, graph, catalog)
  const shown = node.kind === 'branch' ? 0 : lines.length + (more ? 1 : 0) // a branch's lines are its port rows
  const h = 56 + 22 * shown + 28 * portsOf(node).length
  return { w: node.kind === 'start' || node.kind === 'end' ? 220 : 240, h: Math.max(node.kind === 'end' ? 64 : 96, h) }
}

// §13.5: who approves, by when, and which decisions they may take, in one sentence.
export function approvalSentence(node, graph, catalog) {
  const { props } = node
  const who = props.groupFrom ? `Người theo ${variablesOf(graph, catalog).find((v) => v.id === props.groupFrom)?.label ?? props.groupFrom}`
    : (props.groups ?? []).map(roleNamer(catalog.roles)).join(', ')
  const han = node.timer ? `, ${hanOf(node.timer.duration).replace(/^Hạn/, 'hạn')}` : ''
  const chosen = DECISION_ORDER.filter((d) => (props.decisions ?? ['duyet']).includes(d)).map((d) => DECISION[d]).join(', ')
  return `${who ? `${who} duyệt${han}` : `Chưa chọn ai duyệt${han}`}. Được chọn: ${chosen}.`
}
