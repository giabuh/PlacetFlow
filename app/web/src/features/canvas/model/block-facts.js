// SPDX-License-Identifier: Apache-2.0
// What one block uses, makes and where it goes next, as label/value rows: the hover card reads the short form, the side panel
// the full one (spec 2026-11-11 §2.3). A row with nothing to say is left out, never invented.
import { KIND_FAMILY, titleOf } from './blocks.js'
import { portsOf } from './contract.js'
import { blockData, isSystem, labelOf } from './data-view.js'
import { portLabels, toneOf } from './flow-view.js'
import { labelCtx } from './label-ctx.js'
import { MISSING_TEMPLATE, sourceLabel } from './labels.js'
import { roleNamer } from './managers.js'
import { rulesOf } from './sentences.js'
import { hanOf } from './summary.js'
import { byOrder } from '../forms/lookup-columns.js'
import { t } from '../../../core/terms.js'

const MAX_CHIPS = 4
const FOUND = /: có dữ liệu$/
const ICON = { duyet: '✓', 'tu-choi': '✕', 'bo-sung': '↺' }
const nameOf = (n) => (n?.name?.trim() ? n.name : titleOf(n?.kind))

// Labels of one source read once: "A: có dữ liệu" and "A · x" are "A", two or more columns "A (n mục)".
export function groupLabels(labels) {
  const groups = new Map()
  for (const label of labels) {
    const [source, ...col] = label.replace(FOUND, '').split(' · ')
    const g = groups.get(source) ?? { n: 0 }
    if (col.length) g.n++
    groups.set(source, g)
  }
  return [...groups].map(([source, { n }]) => (n > 1 ? `${source} (${n} mục)` : source))
}

const chips = (label, list, full) => {
  const all = [...new Set(list)]
  return all.length ? { label, chips: full ? all : all.slice(0, MAX_CHIPS), more: full ? 0 : Math.max(0, all.length - MAX_CHIPS) } : null
}

export function blockFacts(node, graph, { catalog, dataMap = {}, findings = [] }, { full = false } = {}) {
  const mine = findings.filter((f) => f.node === node.id)
  const bad = mine.filter((f) => f.severity === 'error')
  const first = bad[0] ?? mine[0]
  const facts = {
    title: nameOf(node), kind: titleOf(node.kind),
    // what the card's tile draws: the icon key and the tile's tone
    icon: node.kind === 'end' ? node.props.outcome : node.kind, tile: node.kind === 'end' ? node.props.outcome : node.kind === 'start' ? 'start' : KIND_FAMILY[node.kind],
    badges: {
      errors: bad.length, warnings: mine.length - bad.length,
      personal: Object.values(dataMap).some((v) => v.personal && (v.producers.includes(node.id) || v.users.includes(node.id))),
    },
    rows: [],
  }
  if (first) facts.finding = { severity: first.severity, message: first.message }
  const { props } = node
  const ctx = labelCtx(catalog)
  const add = (row) => { if (row) facts.rows.push(row) }
  const text = (label, value) => value && add({ label, text: value })
  const used = blockData(dataMap, node.id)
  const named = (names) => names.filter((n) => !isSystem(graph, n)).map((n) => labelOf(graph, catalog, n))

  const labels = portLabels(node, graph, catalog)
  const edgeOf = (port) => graph.edges.find((e) => e.source === node.id && e.port === port)
  const targetOf = (port) => nameOf(graph.nodes.find((n) => n.id === edgeOf(port)?.target))
  const next = { out: node.kind === 'revise' ? 'QUAY LẠI' : 'TIẾP THEO', timer: 'HẾT GIỜ' }
  const ports = () => {
    for (const port of portsOf(node)) {
      const e = edgeOf(port)
      if (!e) continue
      if (next[port]) add({ port, word: next[port], tone: 'label', to: targetOf(port) })
      else add({ port, word: (node.kind === 'branch' && e.label) || labels[port], tone: toneOf(port), icon: ICON[port] ?? '', to: targetOf(port) })
    }
  }
  const timer = node.timer ? hanOf(node.timer.duration).replace(/^Hạn /, '') : ''

  switch (node.kind) {
    case 'start':
      facts.line = props.fields?.length ? `Điểm bắt đầu · ${t('nguoiGui')} điền ${props.fields.length} mục` : 'Điểm bắt đầu'
      break
    case 'end':
      facts.line = `Kết quả cuối: ${props.outcome === 'approved' ? 'được duyệt' : 'bị từ chối'}`
      break
    case 'rule': {
      const table = graph.tables.find((x) => x.key === props.table)
      add(chips('DÙNG', groupLabels(named(used.uses)), full))
      add(chips('RA', named(used.produces), full))
      ports()
      if (table) facts.meta = `${rulesOf(table).length} luật`
      break
    }
    case 'branch':
      ports()
      facts.meta = `${portsOf(node).length} nhánh`
      break
    case 'lookup': {
      const sources = byOrder(graph.lookups).map((l) => sourceLabel(ctx, l.view))
      add(chips('NGUỒN', sources, full))
      add(chips('LẤY', named(used.produces).filter((l) => !FOUND.test(l)).map((l) => l.split(' · ').pop()), full))
      ports()
      if (sources.length) facts.meta = `${new Set(sources).size} nguồn`
      break
    }
    case 'approval': case 'approvalTask': case 'staff': {
      const roleOf = roleNamer(catalog.roles)
      const who = props.groupFrom ? `Người theo ${labelOf(graph, catalog, props.groupFrom)}` : (props.groups ?? []).map(roleOf).join(', ')
      text('AI DUYỆT', who)
      text('HẠN', timer)
      ports()
      const decisions = portsOf(node).filter((p) => ICON[p]).length
      if (decisions) facts.meta = `${decisions} quyết định`
      break
    }
    case 'screening': {
      const n = graph.screening?.criteria.length
      text('TIÊU CHÍ', n ? `${n} tiêu chí` : '')
      ports()
      if (timer) facts.meta = `Hạn ${timer}`
      break
    }
    case 'issue': case 'issueTask': {
      const code = graph.document?.template
      text('MẪU', code ? catalog.templates.find((x) => x.code === code)?.label ?? MISSING_TEMPLATE : '')
      ports()
      break
    }
    case 'revise':
      text('AI SỬA', t('nguoiGui'))
      ports()
      facts.meta = `Trả lại ${t('nguoiGui')}`
      break
    default:
      ports()
  }
  return facts
}
