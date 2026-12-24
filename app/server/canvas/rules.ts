// SPDX-License-Identifier: Apache-2.0
// The data and organization rules of the graph checks (spec §6.1): groups, lookups, text, document and ledger, tables, screening.
// Each message is the one spec.ts gives the same mistake.
import { ENTRY, OUTPUT } from '../workflow/validate.ts'
import { GRAPH_MEANINGS, MEANING_LABEL } from '../workflow/meanings.ts'
import { UNSAFE_LITERAL, KEY, isLedgerUnit } from '../builder/spec.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import { ISSUE, deriveKey } from './model.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'
import { keyColumn, fieldFitsKey, columnFitsKey, mayStayEmpty } from './lookup-key.ts'
import { labelCtx, tableLabel } from './structure.ts'
import { isChoiceOutput, valueOfCell, valueLabel, approverEligible, hasCatchAll } from './output-values.ts'
import { labelsOf, nodeLabel, kindTitle, sourceLabel, rowWord, UNNAMED_FIELD } from './labels.ts'
import type { SourceRegistry as BuilderSourceRegistry } from '../builder/types.ts'
import type { TermKey } from '../org/types.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasCheckCtx,
  CanvasField,
  CanvasFinding,
  CanvasGraph,
  CanvasLookup,
  CanvasNode,
  CanvasOutputValue,
  CanvasSource,
  CanvasTable,
  CanvasTableOutput,
  DeviceKind,
  ReviseNode,
  StaffNode,
  StartNode,
  WriteNode,
} from './types.ts'

// A canvas branch value is written into a quoted flow expression, where a single quote ends the string.
const UNSAFE_VALUE = /["'\\$#{}]/
const GROUPED = new Set(['approval', 'approvalTask', 'staff'])
const finding = (code: string, message: string, extra: Partial<CanvasFinding> = {}): CanvasFinding => ({ severity: 'error', code, message, ...extra })

export function ruleFindings(graph: CanvasGraph, ctx: CanvasCheckCtx): CanvasFinding[] {
  const { process: proc, lookups, tables, nodes } = graph
  const sources = ctx.sources ?? {}
  const lc = labelCtx(ctx)
  const label = labelsOf(graph, lc)
  const word = (key: TermKey): string => lc.words.t(key)
  const nameOf = (n: CanvasNode): string => nodeLabel(graph, lc, n.id)
  const fieldName = (f: CanvasField): string => (f.name?.trim() ? f.name : UNNAMED_FIELD)
  const unresolved = graph.imports?.unresolved ?? []
  const isUnresolved = (kind: string, value: string): boolean => unresolved.some((u) => u.kind === kind && u.value === value)
  const sourceOf = (view: string): CanvasSource | null => (Object.hasOwn(sources, view) ? sources[view] : null)
  const fields = nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const issues = nodes.filter((n) => ISSUE.has(n.kind))
  const doc = graph.document
  const ledger = doc?.ledger ?? null
  const unknownGroup = (g: string): boolean => ctx.roles !== null && !ctx.roles!.includes(g) && !isUnresolved('group', g)
  const grouped = nodes.filter((n): n is ApprovalNode | ApprovalTaskNode | StaffNode => GROUPED.has(n.kind))

  // `<l>_<col>` of a lookup, resolved against its source. A lookup's own name prefix decides which one.
  const columnOf = (name: string, among: CanvasLookup[]): CanvasLookup | undefined => among.find((l) => name.startsWith(`${l.name}_`) && Object.hasOwn(sourceOf(l.view)?.cot ?? {}, name.slice(l.name.length + 1)))
  const earlier = (l: CanvasLookup): CanvasLookup[] => lookups.filter((o) => o.order < l.order)
  // Orders strictly fall along the recursion, so it ends.
  const fromSender = (l: CanvasLookup): boolean => {
    if (l.from === 'initiator') return true
    const src = columnOf(l.from, earlier(l))
    return !!src && fromSender(src)
  }
  const fromOk = (l: CanvasLookup): boolean => l.from === 'initiator' || fields.some((f) => f.id === l.from && (f.required || mayStayEmpty(l.column)) && f.type !== 'file') || !!columnOf(l.from, earlier(l))

  // A chain from a lookup whose source is unresolved cannot be checked until it is mapped.
  const viaUnresolved = (l: CanvasLookup, seen = new Set<CanvasLookup>()): boolean => {
    if (seen.has(l)) return false
    seen.add(l)
    // The longest declared name wins, as in columnOf, so `cb_x_y` belongs to `cb_x` before `cb`.
    const parent = earlier(l).filter((o) => l.from.startsWith(`${o.name}_`)).sort((x, y) => y.name.length - x.name.length)[0]
    if (!parent) return false
    return (!sourceOf(parent.view) && isUnresolved('source', parent.view)) || viaUnresolved(parent, seen)
  }

  const found: CanvasFinding[] = []
  const add = (...a: Parameters<typeof finding>): number => found.push(finding(...a))
  const rules: (() => void)[] = []
  const rule = (fn: () => void): number => rules.push(fn)

  rule(() => { if (!proc.managers.length) add('managers-empty', 'Hãy chọn nhóm quản lý') })
  rule(() => { if (proc.managers.includes(ADMIN_ROLE)) add('managers-admin', `Nhóm quản lý phải là một ${word('donVi')}, không phải vai trò quản trị ${word('quyTrinh')}`) })
  rule(() => { for (const g of proc.managers) if (ctx.roles !== null && !ctx.roles!.includes(g)) add('managers-unknown', `Có nhóm quản lý không còn trong ${word('donVi')} này: hãy chọn lại`) })
  rule(() => { if (ctx.isNewKey && !proc.managers.some((g) => ctx.callerGroups!.includes(g))) add('managers-not-mine', 'Nhóm quản lý phải có ít nhất một nhóm của bạn') })
  rule(() => {
    for (const g of proc.starters ?? []) if (unknownGroup(g)) add('group-unknown', `Có nhóm được gửi không còn trong ${word('donVi')} này: hãy chọn lại`)
    for (const n of grouped) for (const g of n.props.groups ?? []) if (unknownGroup(g)) add('group-unknown', `Nhóm duyệt của "${nameOf(n)}" không còn trong ${word('donVi')} này: hãy chọn lại`, { node: n.id })
    for (const n of nodes) if (n.kind === 'end') for (const g of n.props.tell ?? []) if (unknownGroup(g)) add('group-unknown', `Có nhóm được báo khi “${nameOf(n)}” không còn trong ${word('donVi')} này: hãy chọn lại`, { node: n.id })
  })
  rule(() => { if (proc.keySource === 'name' && !KEY.test(deriveKey(graph))) add('process-name', 'Hãy đặt tên quy trình') })
  rule(() => { if (proc.starters?.length === 0) add('starters-empty', 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi') })
  // A write block (Liên thông, luồng ghi): a source, a key column and the field holding its value, each other column once.
  const formIds = new Set(nodes.filter((x): x is StartNode | StaffNode | ReviseNode => x.kind === 'start' || x.kind === 'staff' || x.kind === 'revise').flatMap((x) => x.props.fields.map((f) => f.id)))
  const formOrLookup = (v: string): boolean => v === 'initiator' || formIds.has(v) || lookups.some((l) => v === `${l.name}_found` || v.startsWith(`${l.name}_`))
  rule(() => {
    for (const n of nodes.filter((x): x is WriteNode => x.kind === 'write')) {
      const p = n.props
      const at = { node: n.id }
      if (!p.view || !p.key.column || !p.key.from || !p.fields.length || p.fields.some((f) => !f.column || (!f.from && f.value === null))) {
        add('write-setup', `Bước "${nameOf(n)}" chưa chọn đủ: ghi vào sổ nào, nhận ra dòng theo cột nào, lấy giá trị từ đâu và ghi những cột nào`, at)
        continue
      }
      const from = [p.key.from, ...p.fields.filter((f) => f.from).map((f) => f.from!)].find((v) => !formOrLookup(v))
      if (from) { add('write-setup', `Bước "${nameOf(n)}" chỉ lấy giá trị từ một mục biểu mẫu hoặc dữ liệu tra cứu, không từ "${label(from)}"`, at); continue }
      const cot = sourceOf(p.view)?.cot
      if (!cot) { if (!isUnresolved('source', p.view)) add('write-setup', `Nguồn dữ liệu của bước "${nameOf(n)}" không còn trong hệ thống: hãy chọn lại nguồn`, at); continue }
      const columns = [p.key.column, ...p.fields.map((f) => f.column)]
      const missing = columns.find((c) => !Object.hasOwn(cot, c))
      if (missing) add('write-setup', `Nguồn "${sourceLabel(lc, p.view)}" không có cột "${missing}" mà bước "${nameOf(n)}" ghi vào`, at)
      else if (new Set(columns).size !== columns.length) add('write-setup', `Bước "${nameOf(n)}" ghi một cột hai lần: hãy bỏ bớt một lần`, at)
    }
  })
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
      const fits = field ? fieldFitsKey(field, key) : columnFitsKey({ id: colId!, ...sourceOf(src!.view)!.cot![colId!] }, key)
      if (!fits) add('lookup-key-match', `Nguồn "${sourceLabel(lc, l.view)}" dò theo cột "${s.cot![key.id]?.nhan || key.id}" nhưng giá trị "${label(l.from)}" khác loại nên không bao giờ tìm thấy`, { var: l.name })
    }
  })
  rule(() => {
    for (const l of lookups) {
      // Same source by the same value, or by its own key column read back from an earlier lookup of that source (an identity lookup).
      const via = columnOf(l.from, earlier(l))
      if (earlier(l).some((o) => o.view === l.view && o.from === l.from) || (via && via.view === l.view)) add('lookup-duplicate', `Nguồn "${sourceLabel(lc, l.view)}" đã được tra theo cùng giá trị ở trên: bỏ bớt một lần tra`, { var: l.name, severity: 'warning' })
    }
  })
  // Value tables: each choice output is [table, output]; a table's block is where the person goes to fix it.
  const valueOuts: [CanvasTable, CanvasTableOutput & { type: 'string'; values: CanvasOutputValue[] }][] = tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs.filter(isChoiceOutput).map((o): [CanvasTable, CanvasTableOutput & { type: 'string'; values: CanvasOutputValue[] }] => [t, o]))
  const tableAt = (t: CanvasTable): { node?: string; table: string } => {
    const n = nodes.find((x) => (x.kind === 'rule' && x.props.table === t.key) || (x.kind === 'branch' && x.parts?.dmn?.table === t.key))
    return { ...(n ? { node: n.id } : {}), table: t.key }
  }
  const outName = (o: CanvasTableOutput): string => o.label?.trim() || o.name
  rule(() => {
    for (const n of grouped) {
      if (typeof n.props.groupFrom !== 'string') continue
      const l = columnOf(n.props.groupFrom, lookups)
      const col = l && n.props.groupFrom.slice(l.name.length + 1)
      if (l && (sourceOf(l.view)!.cot_nhom_duyet ?? []).includes(col!)) continue
      const [t, o] = valueOuts.find(([, x]) => x.name === n.props.groupFrom) ?? []
      if (!o) { add('group-column', `Cột "${label(n.props.groupFrom)}" không được đánh dấu là nhóm duyệt: hãy chọn cột khác`, { node: n.id }); continue }
      if (approverEligible(t!, o)) continue
      const bad = o.values.find((v) => v.from !== 'group' && v.from !== 'data')
      add('approver-result-invalid', bad ? `Khối "${nameOf(n)}" lấy người duyệt từ "${outName(o)}", nhưng giá trị "${valueLabel(bad, lc.roles)}" không phải nhóm.`
        : hasCatchAll(t!) ? `Khối "${nameOf(n)}" lấy người duyệt từ "${outName(o)}", nhưng dòng Còn lại của bảng "${tableLabel(t!)}" chưa chọn giá trị.`
          : `Khối "${nameOf(n)}" lấy người duyệt từ "${outName(o)}", nhưng bảng "${tableLabel(t!)}" chưa có dòng Còn lại.`, { node: n.id, table: t!.key })
    }
  })
  // A number compared with nothing never matches, and the engine says nothing about it.
  rule(() => {
    for (const t of tables) t.rows.forEach((r, k) => t.inputs.forEach((x, i) => {
      if (x.type === 'number' && /^\S*\s*""$/.test(r.cells[i] ?? '')) add('cell-value', `Quy tắc ${k + 1} của bảng "${tableLabel(t)}" chưa có giá trị để so với "${label(x.var)}"`, { ...tableAt(t), row: r.id, var: x.var })
    }))
  })
  rule(() => {
    for (const t of tables.filter((x) => x.role === 'value')) t.outputs.forEach((o, i) => {
      if (!Array.isArray(o.values)) return
      t.rows.forEach((r, k) => { if (r.out[i] !== '' && r.out[i] !== '""' && valueOfCell(o, r.out[i]) === null) add('cell-value-gone', `Quy tắc ${k + 1} của bảng "${tableLabel(t)}" dùng một giá trị đã bị xoá khỏi "${outName(o)}".`, { ...tableAt(t), row: r.id, var: o.name }) })
    })
    for (const [t, o] of valueOuts) {
      for (const v of o.values) {
        if (v.from === 'group' && unknownGroup(v.code)) add('value-group-gone', `Nhóm "${valueLabel(v, lc.roles)}" không còn trong ${word('donVi')} này, nhưng "${outName(o)}" vẫn dùng.`, { ...tableAt(t), var: o.name })
        if (v.from === 'choice' && !fields.some((f) => f.id === v.field && f.type === 'enum' && f.values!.some((x) => x.id === v.code))) add('value-choice-gone', `"${outName(o)}" dùng lựa chọn "${valueLabel(v)}" không còn trong biểu mẫu.`, { ...tableAt(t), var: o.name })
        if (v.from !== 'data') continue
        const l = columnOf(v.var, lookups)
        const ok = l && (sourceOf(l.view)!.cot_nhom_duyet ?? []).includes(v.var.slice(l.name.length + 1))
        // A lookup whose source is unmapped cannot be judged yet.
        if ((!ok || !t.inputs.some((x) => x.var === v.var)) && !lookups.some((x) => v.var.startsWith(`${x.name}_`) && !sourceOf(x.view))) {
          add('value-data-gone', `"${outName(o)}" lấy theo "${valueLabel(v)}" nhưng ${word('quyTrinh')} không còn đọc được dữ liệu này.`, { ...tableAt(t), var: v.var })
        }
      }
    }
  })
  rule(() => {
    const seen = new Map<string, CanvasTable>()
    for (const t of tables.filter((x) => x.role === 'value' && nodes.some((n) => n.kind === 'rule' && n.props.table === x.key))) for (const o of t.outputs) {
      // uuTien is meant to be set again along the way (someone back from a test is called before a newcomer).
      if (o.name === 'uuTien') continue
      if (seen.has(o.name) && seen.get(o.name) !== t) add('output-twice', `Hai bảng cùng tính ra "${outName(o)}": khi chạy, bảng sau ghi đè bảng trước.`, { ...tableAt(t), var: o.name })
      else seen.set(o.name, t)
    }
  })
  rule(() => {
    const bad = (text: string, re: RegExp): boolean => !text.trim() || re.test(text) || text.includes('; ')
    const flag = (text: string, extra: Partial<CanvasFinding>, re = UNSAFE_LITERAL): void => { if (bad(text, re)) add('text-unsafe', `Nội dung "${text}" không được để trống hay chứa " ${re === UNSAFE_VALUE ? "' " : ''}\\ $ # { } hoặc "; "`, extra) }
    for (const t of tables.filter((x) => x.role === 'reasons')) for (const r of t.rows) for (const o of r.out) flag(o.replace(/^"|"$/g, ''), { ...tableAt(t), row: r.id })
    for (const n of nodes.filter((x): x is BranchNode => x.kind === 'branch')) {
      for (const r of n.props.rows) {
        for (const c of r.when) if (typeof c.value === 'string' && c.value !== '') flag(c.value, { node: n.id, row: r.id, var: c.var }, UNSAFE_VALUE)
        if (r.reason !== '') flag(r.reason, { node: n.id, row: r.id })
      }
    }
  })
  const at = issues.length ? { node: issues[0].id } : {}
  const startNode = nodes.find((n) => n.kind === 'start')
  const atStart = { node: startNode?.id ?? null }
  rule(() => { if ((issues.length || doc) && !doc?.template) add('template-missing', `Hãy chọn mẫu ${word('vanBan')}`, at) })
  rule(() => {
    const t = doc?.template
    if (t && !ctx.templates!.includes(t) && !isUnresolved('template', t)) add('template-unknown', `Mẫu ${word('vanBan')} không có trong hệ thống này`, at)
  })
  rule(() => { if (ledger && doc!.template !== 'phieu-phe-duyet') add('ledger-template', 'Sổ định mức chỉ dùng với mẫu phiếu phê duyệt', at) })
  rule(() => { if (ledger && !lookups.some((l) => l.view === 'dinh_muc_con_lai')) add('ledger-lookup', `Sổ định mức cần một bước tra dữ liệu từ nguồn "${sources.dinh_muc_con_lai?.nhan || 'Định mức còn lại'}"`, at) })
  rule(() => {
    if (ledger && !fields.some((f) => f.id === ledger.amount && f.required && f.type === 'long')) {
      const hasField = fields.some((f) => f.id === ledger.amount)
      const loc = hasField && startNode ? { node: startNode.id, field: ledger.amount } : { ...at, ...(ledger.amount ? { var: ledger.amount } : {}) }
      add('ledger-amount', 'Số tiền phải là một mục kiểu số và bắt buộc: hãy sửa mục này trong biểu mẫu', loc)
    }
  })
  rule(() => { if (ledger && !isLedgerUnit(ledger.unit, lookups, sources as BuilderSourceRegistry)) add('ledger-unit', 'Đơn vị phải là cột mà nguồn định mức dùng để tra', { ...at, ...(ledger.unit ? { var: ledger.unit } : {}) }) })
  rule(() => {
    if (!ledger) return
    const reaches = (from: string): boolean => {
      const seen = new Set<string>()
      const queue = [from]
      while (queue.length) {
        const id = queue.shift()!
        if (seen.has(id)) continue
        seen.add(id)
        if (ISSUE.has(byId.get(id)?.kind as string)) return true
        for (const e of graph.edges) if (e.source === id) queue.push(e.target)
      }
      return false
    }
    const ok = grouped.some((n) => n.kind !== 'staff' && (n.props.groups ?? []).includes('ban-giam-doc') && reaches(n.id))
    if (!ok) add('ledger-bgd', `Cần một bước duyệt của nhóm "${lc.roles?.find((r) => r.ma === 'ban-giam-doc')?.ten || 'Ban Giám đốc'}" trước bước "${kindTitle(lc, 'issue')}": phiếu vượt định mức do nhóm này duyệt`, at)
  })
  // What start fields mean to the knowledge graph (spec B9): one field per meaning, a type that holds it, amount with unit.
  const meant = fields.filter((f) => f.meaning && GRAPH_MEANINGS.includes(f.meaning))
  rule(() => {
    const seen = new Set<string>()
    for (const f of meant) {
      if (seen.has(f.meaning!)) add('field-meaning-duplicate', `Ý nghĩa "${(MEANING_LABEL as Record<string, string>)[f.meaning!]}" đã gắn cho một mục khác: hãy bỏ ở một trong hai mục`, { ...atStart, field: f.id })
      seen.add(f.meaning!)
    }
  })
  rule(() => {
    for (const f of meant) {
      if (f.meaning === 'amount' && !(f.type === 'long' && f.required)) add('field-meaning-amount', 'Số tiền phải là một mục kiểu số và bắt buộc: hãy sửa mục này trong biểu mẫu', { ...atStart, field: f.id })
    }
  })
  rule(() => {
    for (const f of meant) {
      if (f.meaning !== 'amount' && !['string', 'enum'].includes(f.type)) add('field-meaning-type', `Mục "${fieldName(f)}" phải là chữ hoặc chọn một để mang ý nghĩa "${(MEANING_LABEL as Record<string, string>)[f.meaning!]}"`, { ...atStart, field: f.id })
    }
  })
  rule(() => {
    for (const f of fields) {
      if (f.meaning === 'deadline' && f.type !== 'date') add('field-meaning-type', `Mục "${fieldName(f)}" phải là một ngày để mang ý nghĩa "${MEANING_LABEL.deadline}"`, { ...atStart, field: f.id })
      if ((f.meaning === 'wording' || f.meaning === 'vendorName') && f.type !== 'string') add('field-meaning-type', `Mục "${fieldName(f)}" phải là chữ để mang ý nghĩa "${MEANING_LABEL[f.meaning]}"`, { ...atStart, field: f.id })
    }
  })
  rule(() => {
    if (!meant.length) return
    const amount = meant.some((f) => f.meaning === 'amount') || Boolean(ledger?.amount)
    const unit = meant.some((f) => f.meaning === 'unit') || Boolean(ledger?.unit)
    if (!amount || !unit) add('field-meaning-pair', 'Cần cả mục Số tiền và mục Đơn vị chịu chi để tính tác động khi duyệt', atStart)
  })
  rule(() => {
    const reasonsTables = tables.filter((t) => t.role === 'reasons')
    if (reasonsTables.length > 1) add('reasons-count', `Chỉ có một bảng lý do cho mỗi ${word('quyTrinh')}`, tableAt(reasonsTables[1]))
  })
  rule(() => {
    for (const t of tables.filter((x) => x.role === 'reasons')) {
      const shaped = t.outputs.length === 1 && t.outputs[0].name === 'reason' && t.outputs[0].type === 'string'
      if (t.hit !== 'COLLECT' || !shaped) add('reasons-shape', `Bảng "${tableLabel(t)}" phải liệt kê mọi dòng khớp và chỉ có đúng một cột kết quả là lý do`, tableAt(t))
    }
  })
  rule(() => { for (const t of tables) if (t.role === 'value' && t.hit === 'COLLECT') add('value-hit', `Bảng "${tableLabel(t)}" tính ra một giá trị nên khi nhiều quy tắc cùng đúng phải dùng quy tắc đầu tiên, hoặc chỉ được một quy tắc đúng`, tableAt(t)) })
  // A branch table is derived from its node on every write, so only the tables a person edits are checked.
  const edited = tables.filter((t) => t.role !== 'branch')
  // A table with no rows deploys but the engine refuses to run it (executeDecision fails), leaving requests stuck.
  rule(() => { for (const t of edited) if (!t.rows.length) add('table-empty', `Bảng "${tableLabel(t)}" chưa có quy tắc nào: hãy thêm ít nhất một quy tắc hoặc bỏ bảng`, tableAt(t)) })
  rule(() => {
    for (const t of edited) t.rows.forEach((r, i) => {
      if (r.cells.length !== t.inputs.length || r.out.length !== t.outputs.length) add('table-row-size', `${rowWord(i)} của bảng "${tableLabel(t)}" có số ô không khớp số cột: hãy xoá dòng này rồi thêm lại`, { ...tableAt(t), row: r.id })
    })
  })
  rule(() => {
    for (const t of edited) t.rows.forEach((r, i) => {
      r.cells.forEach((c, ci) => { if (c !== '-' && !ENTRY.test(c)) add('table-cell', `Ô "${c}" ở ${rowWord(i).toLowerCase()} của bảng "${tableLabel(t)}" viết chưa đúng: hãy chọn lại`, { ...tableAt(t), row: r.id, ...(t.inputs[ci]?.var ? { var: t.inputs[ci].var } : {}) }) })
      r.out.forEach((o, oi) => { if (!OUTPUT.test(o)) add('table-cell', `Ô "${o}" ở ${rowWord(i).toLowerCase()} của bảng "${tableLabel(t)}" viết chưa đúng: hãy chọn lại`, { ...tableAt(t), row: r.id, ...(t.outputs[oi]?.name ? { var: t.outputs[oi].name } : {}) }) })
    })
  })
  rule(() => {
    const s = graph.screening
    if (!s) return
    const screenNode = nodes.find((n) => n.kind === 'screening')
    const atScreen = screenNode ? { node: screenNode.id } : {}
    for (const id of s.fields) if (!fields.some((f) => f.id === id)) add('screening-config', `Bước nhận xét đang đọc một mục đã bị xoá khỏi biểu mẫu nộp ${word('hoSo')}: hãy bỏ chọn mục đó`, { ...atScreen, field: id })
    // Device values never go to an AI (device spec 5.1).
    for (const id of s.fields) if (DEVICE_KINDS.includes(fields.find((f) => f.id === id)?.type as DeviceKind)) add('screening-device', 'Không gửi được ảnh, chữ ký, vị trí hay mã quét cho AI: hãy bỏ chọn mục này ở bước nhận xét', { ...atScreen, field: id })
    for (const name of s.context) if (!lookups.some((l) => l.name === name)) add('screening-config', 'Bước nhận xét đang đọc một nguồn dữ liệu đã bị xoá: hãy bỏ chọn nguồn đó', { ...atScreen, var: name })
  })

  for (const r of rules) r()
  return found
}
