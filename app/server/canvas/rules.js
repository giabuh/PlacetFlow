// SPDX-License-Identifier: Apache-2.0
// The data and organization rules of the graph checks (spec §6.1): groups, lookups, text, document and ledger, tables, screening.
// Each message is the one spec.js gives the same mistake.
import { ENTRY, OUTPUT } from '../workflow/validate.js'
import { MEANING_LABEL } from '../workflow/meanings.js'
import { UNSAFE_LITERAL, KEY, isLedgerUnit } from '../builder/spec.js'
import { ADMIN_ROLE } from '../workflow/ownership.js'
import { ISSUE, deriveKey } from './model.js'
import { keyColumn, fieldFitsKey, columnFitsKey } from './lookup-key.js'
import { labelCtx, tableLabel } from './structure.js'
import { labelsOf, nodeLabel, kindTitle, sourceLabel, rowWord, UNNAMED_FIELD } from './labels.js'

const GROUPED = new Set(['approval', 'approvalTask', 'staff'])
const finding = (code, message, extra = {}) => ({ severity: 'error', code, message, ...extra })

export function ruleFindings(graph, ctx) {
  const { process: proc, lookups, tables, nodes } = graph
  const sources = ctx.sources ?? {}
  const lc = labelCtx(ctx)
  const label = labelsOf(graph, lc)
  const word = (key) => lc.words.t(key)
  const nameOf = (n) => nodeLabel(graph, lc, n.id)
  const fieldName = (f) => (f.name?.trim() ? f.name : UNNAMED_FIELD)
  const unresolved = graph.imports?.unresolved ?? []
  const isUnresolved = (kind, value) => unresolved.some((u) => u.kind === kind && u.value === value)
  const sourceOf = (view) => (Object.hasOwn(sources, view) ? sources[view] : null)
  const fields = nodes.find((n) => n.kind === 'start')?.props.fields ?? []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const issues = nodes.filter((n) => ISSUE.has(n.kind))
  const doc = graph.document
  const ledger = doc?.ledger ?? null
  const unknownGroup = (g) => ctx.roles !== null && !ctx.roles.includes(g) && !isUnresolved('group', g)
  const grouped = nodes.filter((n) => GROUPED.has(n.kind))

  // `<l>_<col>` of a lookup, resolved against its source. A lookup's own name prefix decides which one.
  const columnOf = (name, among) => among.find((l) => name.startsWith(`${l.name}_`) && Object.hasOwn(sourceOf(l.view)?.cot ?? {}, name.slice(l.name.length + 1)))
  const earlier = (l) => lookups.filter((o) => o.order < l.order)
  // Orders strictly fall along the recursion, so it ends.
  const fromSender = (l) => {
    if (l.from === 'initiator') return true
    const src = columnOf(l.from, earlier(l))
    return !!src && fromSender(src)
  }
  const fromOk = (l) => l.from === 'initiator' || fields.some((f) => f.id === l.from && f.required && f.type !== 'file') || !!columnOf(l.from, earlier(l))

  // A chain from a lookup whose source is unresolved cannot be checked until it is mapped.
  const viaUnresolved = (l, seen = new Set()) => {
    if (seen.has(l)) return false
    seen.add(l)
    // The longest declared name wins, as in columnOf, so `cb_x_y` belongs to `cb_x` before `cb`.
    const parent = earlier(l).filter((o) => l.from.startsWith(`${o.name}_`)).sort((x, y) => y.name.length - x.name.length)[0]
    if (!parent) return false
    return (!sourceOf(parent.view) && isUnresolved('source', parent.view)) || viaUnresolved(parent, seen)
  }

  const found = []
  const add = (...a) => found.push(finding(...a))
  const rules = []
  const rule = (fn) => rules.push(fn)

  rule(() => { if (!proc.managers.length) add('managers-empty', 'Hãy chọn nhóm quản lý') })
  rule(() => { if (proc.managers.includes(ADMIN_ROLE)) add('managers-admin', `Nhóm quản lý phải là một ${word('donVi')}, không phải vai trò quản trị ${word('quyTrinh')}`) })
  rule(() => { for (const g of proc.managers) if (ctx.roles !== null && !ctx.roles.includes(g)) add('managers-unknown', `Có nhóm quản lý không còn trong ${word('donVi')} này: hãy chọn lại`) })
  rule(() => { if (ctx.isNewKey && !proc.managers.some((g) => ctx.callerGroups.includes(g))) add('managers-not-mine', 'Nhóm quản lý phải có ít nhất một nhóm của bạn') })
  rule(() => {
    for (const g of proc.starters ?? []) if (unknownGroup(g)) add('group-unknown', `Có nhóm được gửi không còn trong ${word('donVi')} này: hãy chọn lại`)
    for (const n of grouped) for (const g of n.props.groups ?? []) if (unknownGroup(g)) add('group-unknown', `Nhóm duyệt của "${nameOf(n)}" không còn trong ${word('donVi')} này: hãy chọn lại`, { node: n.id })
  })
  rule(() => { if (proc.keySource === 'name' && !KEY.test(deriveKey(graph))) add('process-name', 'Hãy đặt tên quy trình') })
  rule(() => { if (proc.starters?.length === 0) add('starters-empty', 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi') })
  rule(() => { for (const l of lookups) if (!sourceOf(l.view) && !isUnresolved('source', l.view)) add('lookup-source', `Một nguồn dữ liệu của bước tra cứu không còn trong hệ thống: hãy chọn lại nguồn`, { var: l.name }) })
  rule(() => {
    for (const l of lookups) {
      const col = sourceOf(l.view)?.cot?.[l.column]
      if (col && col.thu_tu !== 1) add('lookup-key-column', `Chỉ tra được theo cột đầu tiên của nguồn "${sourceLabel(lc, l.view)}"`, { var: l.name })
    }
  })
  rule(() => { for (const l of lookups) if (sourceOf(l.view) && !fromOk(l) && !viaUnresolved(l)) add('lookup-from', `Nguồn "${sourceLabel(lc, l.view)}" chỉ tra được theo ${word('nguoiGui')}, một mục bắt buộc hoặc cột của nguồn tra trước đó`, { var: l.name }) })
  rule(() => {
    for (const l of lookups) {
      const s = sourceOf(l.view)
      if (s && fromOk(l) && !viaUnresolved(l) && s.ca_nhan !== false && !fromSender(l)) {
        add('lookup-privacy', `Nguồn "${sourceLabel(lc, l.view)}" chứa dữ liệu cá nhân nên chỉ tra theo ${word('nguoiGui')} hoặc cột của nguồn đã tra từ ${word('nguoiGui')}`, { var: l.name })
      }
    }
  })
  // A value that can be read but never equals the source's key column finds nothing. Skipped where lookup-from or lookup-privacy already fires.
  rule(() => {
    for (const l of lookups) {
      const s = sourceOf(l.view)
      if (!s || !fromOk(l) || viaUnresolved(l) || (s.ca_nhan !== false && !fromSender(l)) || l.from === 'initiator') continue
      const key = keyColumn(s.cot)
      if (!key) continue // an empty source cannot be keyed; not this rule's job
      const field = fields.find((f) => f.id === l.from)
      const src = field ? null : columnOf(l.from, earlier(l))
      const colId = src && l.from.slice(src.name.length + 1)
      const fits = field ? fieldFitsKey(field, key) : columnFitsKey({ id: colId, ...sourceOf(src.view).cot[colId] }, key)
      if (!fits) add('lookup-key-match', `Nguồn "${sourceLabel(lc, l.view)}" dò theo cột "${s.cot[key.id]?.nhan || key.id}" nhưng giá trị "${label(l.from)}" khác loại nên không bao giờ tìm thấy`, { var: l.name })
    }
  })
  rule(() => {
    for (const l of lookups) {
      // Same source by the same value, or by its own key column read back from an earlier lookup of that source (an identity lookup).
      const via = columnOf(l.from, earlier(l))
      if (earlier(l).some((o) => o.view === l.view && o.from === l.from) || (via && via.view === l.view)) add('lookup-duplicate', `Nguồn "${sourceLabel(lc, l.view)}" đã được tra theo cùng giá trị ở trên: bỏ bớt một lần tra`, { var: l.name, severity: 'warning' })
    }
  })
  rule(() => {
    for (const n of grouped) {
      if (typeof n.props.groupFrom !== 'string') continue
      const l = columnOf(n.props.groupFrom, lookups)
      const col = l && n.props.groupFrom.slice(l.name.length + 1)
      if (!l || !(sourceOf(l.view).cot_nhom_duyet ?? []).includes(col)) add('group-column', `Cột "${label(n.props.groupFrom)}" không được đánh dấu là nhóm duyệt`, { node: n.id })
    }
  })
  rule(() => {
    const bad = (text) => !text.trim() || UNSAFE_LITERAL.test(text) || text.includes('; ')
    const flag = (text, extra) => { if (bad(text)) add('text-unsafe', `Nội dung "${text}" không được để trống hay chứa " \\ $ # { } hoặc "; "`, extra) }
    for (const t of tables.filter((x) => x.role === 'reasons')) for (const r of t.rows) for (const o of r.out) flag(o.replace(/^"|"$/g, ''), { row: r.id })
    for (const n of nodes.filter((x) => x.kind === 'branch')) {
      for (const r of n.props.rows) {
        for (const c of r.when) if (typeof c.value === 'string') flag(c.value, { node: n.id, row: r.id })
        if (r.reason !== '') flag(r.reason, { node: n.id, row: r.id })
      }
    }
  })
  const at = issues.length ? { node: issues[0].id } : {}
  rule(() => { if ((issues.length || doc) && !doc?.template) add('template-missing', `Hãy chọn mẫu ${word('vanBan')}`, at) })
  rule(() => {
    const t = doc?.template
    if (t && !ctx.templates.includes(t) && !isUnresolved('template', t)) add('template-unknown', `Mẫu ${word('vanBan')} không có trong hệ thống này`, at)
  })
  rule(() => { if (ledger && doc.template !== 'phieu-phe-duyet') add('ledger-template', 'Sổ định mức chỉ dùng với mẫu phiếu phê duyệt') })
  rule(() => { if (ledger && !lookups.some((l) => l.view === 'dinh_muc_con_lai')) add('ledger-lookup', `Sổ định mức cần một bước tra dữ liệu từ nguồn "${sources.dinh_muc_con_lai?.nhan || 'Định mức còn lại'}"`) })
  rule(() => { if (ledger && !fields.some((f) => f.id === ledger.amount && f.required && f.type === 'long')) add('ledger-amount', 'Số tiền phải là một mục kiểu số và bắt buộc') })
  rule(() => { if (ledger && !isLedgerUnit(ledger.unit, lookups, sources)) add('ledger-unit', 'Đơn vị phải là cột mà nguồn định mức dùng để tra') })
  rule(() => {
    if (!ledger) return
    const reaches = (from) => {
      const seen = new Set()
      const queue = [from]
      while (queue.length) {
        const id = queue.shift()
        if (seen.has(id)) continue
        seen.add(id)
        if (ISSUE.has(byId.get(id)?.kind)) return true
        for (const e of graph.edges) if (e.source === id) queue.push(e.target)
      }
      return false
    }
    const ok = grouped.some((n) => n.kind !== 'staff' && (n.props.groups ?? []).includes('ban-giam-doc') && reaches(n.id))
    if (!ok) add('ledger-bgd', `Cần một bước duyệt của nhóm "${lc.roles?.find((r) => r.ma === 'ban-giam-doc')?.ten || 'Ban Giám đốc'}" trước bước "${kindTitle(lc, 'issue')}": phiếu vượt định mức do nhóm này duyệt`)
  })
  // What start fields mean to the knowledge graph (spec B9): one field per meaning, a type that holds it, amount with unit.
  const meant = fields.filter((f) => f.meaning)
  const atStart = { node: nodes.find((n) => n.kind === 'start')?.id ?? null }
  rule(() => {
    const seen = new Set()
    for (const f of meant) {
      if (seen.has(f.meaning)) add('field-meaning-duplicate', `Ý nghĩa "${MEANING_LABEL[f.meaning]}" đã gắn cho một mục khác`, atStart)
      seen.add(f.meaning)
    }
  })
  rule(() => { if (meant.some((f) => f.meaning === 'amount' && !(f.type === 'long' && f.required))) add('field-meaning-amount', 'Số tiền phải là một mục kiểu số và bắt buộc', atStart) })
  rule(() => {
    for (const f of meant) {
      if (f.meaning !== 'amount' && !['string', 'enum'].includes(f.type)) add('field-meaning-type', `Mục "${fieldName(f)}" phải là chữ hoặc chọn một để mang ý nghĩa "${MEANING_LABEL[f.meaning]}"`, atStart)
    }
  })
  rule(() => {
    if (!meant.length) return
    const amount = meant.some((f) => f.meaning === 'amount') || Boolean(ledger?.amount)
    const unit = meant.some((f) => f.meaning === 'unit') || Boolean(ledger?.unit)
    if (!amount || !unit) add('field-meaning-pair', 'Cần cả mục Số tiền và mục Đơn vị chịu chi để tính tác động khi duyệt', atStart)
  })
  rule(() => { if (tables.filter((t) => t.role === 'reasons').length > 1) add('reasons-count', `Chỉ có một bảng lý do cho mỗi ${word('quyTrinh')}`) })
  rule(() => {
    for (const t of tables.filter((x) => x.role === 'reasons')) {
      const shaped = t.outputs.length === 1 && t.outputs[0].name === 'reason' && t.outputs[0].type === 'string'
      if (t.hit !== 'COLLECT' || !shaped) add('reasons-shape', `Bảng "${tableLabel(t)}" phải liệt kê mọi dòng khớp và chỉ có đúng một cột kết quả là lý do`)
    }
  })
  rule(() => { for (const t of tables) if (t.role === 'value' && t.hit === 'COLLECT') add('value-hit', `Bảng "${tableLabel(t)}" tính ra một giá trị nên khi nhiều quy tắc cùng đúng phải dùng quy tắc đầu tiên, hoặc chỉ được một quy tắc đúng`) })
  // A branch table is derived from its node on every write, so only the tables a person edits are checked.
  const edited = tables.filter((t) => t.role !== 'branch')
  rule(() => {
    for (const t of edited) t.rows.forEach((r, i) => {
      if (r.cells.length !== t.inputs.length || r.out.length !== t.outputs.length) add('table-row-size', `${rowWord(i)} của bảng "${tableLabel(t)}" có số ô không khớp số cột`, { row: r.id })
    })
  })
  rule(() => {
    for (const t of edited) t.rows.forEach((r, i) => {
      for (const c of r.cells) if (c !== '-' && !ENTRY.test(c)) add('table-cell', `Ô "${c}" ở ${rowWord(i).toLowerCase()} của bảng "${tableLabel(t)}" không đúng cú pháp`, { row: r.id })
      for (const o of r.out) if (!OUTPUT.test(o)) add('table-cell', `Ô "${o}" ở ${rowWord(i).toLowerCase()} của bảng "${tableLabel(t)}" không đúng cú pháp`, { row: r.id })
    })
  })
  rule(() => {
    const s = graph.screening
    if (!s) return
    for (const id of s.fields) if (!fields.some((f) => f.id === id)) add('screening-config', `Thiết lập sàng lọc dùng một mục của biểu mẫu nộp ${word('hoSo')} đã bị xoá`)
    for (const name of s.context) if (!lookups.some((l) => l.name === name)) add('screening-config', 'Thiết lập sàng lọc dùng một bước tra cứu dữ liệu đã bị xoá', { var: name })
  })

  for (const r of rules) r()
  return found
}
