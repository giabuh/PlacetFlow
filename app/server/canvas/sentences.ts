// SPDX-License-Identifier: Apache-2.0
// A process in plain sentences: who sends, who decides, where every answer leads. The publish dialog, the process list and the list
// of steps read a process through this one function, on the server and in the browser, so it must load where there is no Node.
import { flowOf } from '../studio/app.ts'
import { groupsNamedBy, valueOfCell, type OutputLike } from './output-values.ts'
import { kindTitle, labelsOf, nodeLabel, roleLabel, sourceLabel, valueNamer } from './labels.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasCondition, CanvasField, CanvasGraph, CanvasNode, CanvasOp, CanvasTable, EndNode, NodeKind, StaffNode } from './types.ts'

// port: what the maintainer of an extension called one of its results.
export type SentenceCtx = Parameters<typeof labelsOf>[1] & { template?: (code: string) => string | undefined; port?: (node: CanvasNode, port: string) => string | undefined }
// when: the answer or the case it speaks of, without "thì". to: a node id, null while nothing is chosen.
export type Way = { port: string; when: string; to: string | null; then: string }
// One step. id: the node's. only: the cases it is for ("chỉ khi …"), '' when every case passes it. text: a whole sentence. detail: what is filled in there or what it is for, '' when there is nothing to add.
// rules: what is worked out or looked at there, one sentence each.
export type Sentence = { id: string; kind: NodeKind; name: string; only: string; text: string; detail: string; rules: string[]; ways: Way[] }

type Condition = Omit<CanvasCondition, 'op'> & { op?: CanvasOp; raw?: string }
type Result = string | { raw: string }
type Rule = { id: string; when: Condition[]; then: Record<string, Result> }

export const OP_WORDS: Record<CanvasOp, string> = { '==': 'bằng', '!=': 'khác', '>': 'lớn hơn', '<': 'nhỏ hơn', '>=': 'từ … trở lên', '<=': 'từ … trở xuống' }
const show = (v: unknown): unknown => (v === '' ? '…' : typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'đúng' : v === false ? 'sai' : v)

export function sentenceOf(c: Condition, labelOf: (name: string) => string, valueOf: (v: string, x: unknown) => string = (_, x) => x as string): string {
  const label = labelOf(c.var)
  // A lookup's found flag: its label is "<source>: có dữ liệu", so the sentence names the source and says whether data exists.
  if (c.var.endsWith('_found') && typeof c.value === 'boolean' && (c.op === '==' || c.op === '!=')) {
    return `${(c.op === '==') === c.value ? 'Có' : 'Không có'} dữ liệu ${label.replace(/: có dữ liệu$/, '')}`
  }
  const v = c.ref ? labelOf(c.ref) : show(typeof c.value === 'string' ? valueOf(c.var, c.value) : c.value)
  if (!c.ref && c.op === '==' && typeof c.value === 'boolean') return `${label} là ${v}`
  const [head, tail] = OP_WORDS[c.op!].split('…')
  return tail === undefined ? `${label} ${head} ${v}` : `${label} ${head!.trim()} ${v}${tail}`
}

const CELL = /^(==|!=|<=|>=|<|>)\s*(.+)$/
const LIT = /^(".*"|-?\d+(\.\d+)?|true|false)$/
const lit = (s: string): string | number | boolean => (s[0] === '"' ? s.slice(1, -1) : s === 'true' ? true : s === 'false' ? false : Number(s))
function condOf(variable: string, cell: string): Condition {
  const m = CELL.exec(cell.trim())
  if (!m) return { var: variable, raw: cell } // a cell outside the simple grammar stays as typed
  return LIT.test(m[2]!) ? { var: variable, op: m[1] as CanvasOp, value: lit(m[2]!) } : { var: variable, op: m[1] as CanvasOp, ref: m[2] }
}
const quoted = /^"(.+)"$/
export function rulesOf(table: CanvasTable): Rule[] {
  return table.rows.map((r) => ({
    id: r.id,
    when: r.cells.flatMap((c, i) => (c.trim() === '-' ? [] : [condOf(table.inputs[i]!.var, c)])),
    // An unquoted cell in a text column (a number or true/false literal) stays as typed, as { raw }, so a rewrite cannot quote it.
    then: Object.fromEntries(table.outputs.map((o, i): [string, Result] => {
      const cell = r.out[i]!
      return [o.name, quoted.exec(cell)?.[1] ?? (o.type === 'string' && cell !== '' && cell !== '""' ? { raw: cell } : cell)]
    })),
  }))
}

// "A, B và 2 nhóm khác": a long list must not hide who else is in it.
const listed = (names: string[], or: string, max = 3): string => (names.length > max ? `${names.slice(0, max).join(', ')} và ${names.length - max} nhóm khác`
  : names.length > 1 ? `${names.slice(0, -1).join(', ')} ${or} ${names.at(-1)}` : names[0] ?? '')

// The column of a source that names the head of the sender's unit. Shared with the approval settings (web).
export const HEAD = /(^|_)truong_don_vi$/
// Who does a step, '' while nobody is chosen.
export function whoOf(node: ApprovalNode | ApprovalTaskNode | StaffNode, graph: CanvasGraph, ctx: SentenceCtx): string {
  const { groups, groupFrom } = node.props
  const named = (codes: string[]) => listed(codes.map((g) => roleLabel(ctx, g)), 'hoặc')
  if (!groupFrom) return named(groups ?? [])
  const l = [...graph.lookups].sort((a, b) => b.name.length - a.name.length).find((x) => groupFrom.startsWith(x.name + '_'))
  if (l) return l.from === 'initiator' && HEAD.test(groupFrom.slice(l.name.length + 1)) ? `Trưởng ${ctx.words.t('donVi')} của ${ctx.words.t('nguoiGui')}` : `Người theo “${labelsOf(graph, ctx)(groupFrom)}”`
  const table = graph.tables.find((x) => x.role === 'value' && x.outputs.some((o) => o.name === groupFrom))
  const fromTable = named(groupsNamedBy(graph.tables, groupFrom))
  return fromTable && table ? `${fromTable} (theo quy tắc “${table.name}”)` : `Người theo “${labelsOf(graph, ctx)(groupFrom)}”`
}
// Who learns of a result (D62), and what they then read. Said to whoever sets it and again before the process is put into use.
export const TOLD_READS = (ctx: SentenceCtx): string => `Người trong nhóm đọc được những gì ${ctx.words.t('nguoiGui')} đã điền và kết quả, trong 30 ngày. Họ không phải làm gì. Mục đã giới hạn người xem ở một bước thì họ không thấy`
const tellText = (n: EndNode, graph: CanvasGraph, ctx: SentenceCtx): string =>
  `Khi kết quả là “${nodeLabel(graph, ctx, n.id)}”: ${n.props.tell?.length ? `báo cho ${listed(n.props.tell.map((g) => roleLabel(ctx, g)), 'và', 20)}` : 'không báo cho nhóm nào'}.`
export const sendersOf = ({ process: { starters, congKhai } }: CanvasGraph, ctx: SentenceCtx): string => (congKhai ? 'Người dân (không cần tài khoản)'
  : starters === null ? 'Mọi người' : listed(starters.map((g) => roleLabel(ctx, g)), 'và'))

const TIME = /^P(?:(\d+)D|T(\d+)([HM]))$/
const timeOf = (d: string): string => { const m = TIME.exec(d); return m ? `${m[1] ?? m[2]} ${m[1] ? 'ngày' : m[3] === 'H' ? 'giờ' : 'phút'}` : 'thời hạn đã đặt' }
const ANSWER: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }

function portsOf(n: CanvasNode): string[] {
  const own = n.kind === 'end' ? [] : n.kind === 'branch' ? [...n.props.rows.map((r) => r.id), ...(n.props.otherwise ? ['otherwise'] : [])]
    : n.kind === 'approval' ? Object.keys(ANSWER).filter((d) => (n.props.decisions as string[]).includes(d)) : n.kind === 'issue' ? ['issued', 'failed'] : n.kind === 'plugin' ? n.parts.ports ?? [] : ['out']
  return n.timer ? [...own, 'timer'] : own
}

// What the looked-up data is for: without it nobody dares to take the step out, or to leave it in.
function lookedUpFor(graph: CanvasGraph, ctx: SentenceCtx): string {
  const from = (v: string | null | undefined, l: { name: string }): boolean => !!v?.startsWith(l.name + '_')
  const whos = graph.nodes.flatMap((n) => (n.kind === 'approval' || n.kind === 'approvalTask' || n.kind === 'staff' ? [n.props.groupFrom] : []))
  const head = graph.lookups.some((l) => l.from === 'initiator' && whos.some((w) => from(w, l) && HEAD.test(w!.slice(l.name.length + 1))))
  const used = graph.nodes.filter((n) => graph.lookups.some((l) => (n.kind === 'branch' ? n.props.rows.some((r) => r.when.some((c) => from(c.var, l) || from(c.ref, l)))
    : n.kind === 'rule' && graph.tables.some((x) => x.key === n.props.table && x.inputs.some((i) => from(i.var, l)))))).map((n) => `“${nodeLabel(graph, ctx, n.id)}”`)
  if (head) return `Để biết ai là trưởng ${ctx.words.t('donVi')} của ${ctx.words.t('nguoiGui')}`
  return used.length ? `Để dùng ở bước ${used.length > 3 ? `${used.slice(0, 3).join(', ')} và ${used.length - 3} bước khác` : used.join(', ')}` : ''
}

// Each row of a rule table as "Nếu … thì …", by row id. For the impact tables and the regulation links, which show single rows.
export function ruleSentences(graph: CanvasGraph, table: CanvasTable, ctx: SentenceCtx): Map<string, string> {
  const label = labelsOf(graph, ctx), value = valueNamer(graph, ctx)
  const result = (name: string, v: Result): string => {
    if (typeof v === 'string') return value(name, v)
    const d = valueOfCell((table.outputs.find((o) => o.name === name) ?? {}) as OutputLike, v.raw)
    return d?.from === 'data' ? label(d.var) : v.raw
  }
  return new Map(rulesOf(table).map((r) => [r.id, `${r.when.length ? `Nếu ${whenText(r.when, label, value)}` : 'Còn lại'} thì ${Object.entries(r.then).filter(([, v]) => v !== '' && v !== '""').map(([k, v]) => `${label(k)} là ${result(k, v)}`).join(', ')}`]))
}
const whenText = (list: Condition[], label: (name: string) => string, value: (v: string, x: unknown) => string): string =>
  list.map((c) => (c.raw === undefined ? sentenceOf(c, label, value).replace(/^(Có|Không có) dữ liệu/, (x) => x.toLowerCase()) : `${label(c.var)} ${c.raw}`)).join(' và ')

// The flags that say whether the sender's own row was found.
const unitFlags = (graph: CanvasGraph, ctx: SentenceCtx): Set<string> =>
  new Set(graph.lookups.filter((l) => l.from === 'initiator' && Object.keys(ctx.sources?.[l.view]?.cot ?? {}).some((c) => HEAD.test(c))).map((l) => l.name + '_found'))
// The conditions of a branch in this process. That the sender's own row was not found means one thing: they are in no unit.
export function casesOf(graph: CanvasGraph, ctx: SentenceCtx): (list: Condition[]) => string {
  const label = labelsOf(graph, ctx), value = valueNamer(graph, ctx), { t } = ctx.words
  const ofUnit = unitFlags(graph, ctx)
  return (list) => list.map((c) => (ofUnit.has(c.var) && typeof c.value === 'boolean' && (c.op === '==' || c.op === '!=')
    ? `${t('nguoiGui')} ${(c.op === '==') === c.value ? 'đã' : 'chưa'} thuộc ${t('donVi')}${(c.op === '==') === c.value ? '' : ' nào'}` : whenText([c], label, value))).join(' và ')
}

// A split is called after what it looks at ("Chia theo Số ngày nghỉ"), '' while it has no condition.
export function splitName(rows: { when: { var: string; ref?: string }[] }[], graph: CanvasGraph, ctx: SentenceCtx): string {
  const label = labelsOf(graph, ctx), vars = [...new Set(rows.flatMap((r) => r.when.map((c) => c.var)))], { t, T } = ctx.words
  if (!vars.length) return ''
  if (vars.length === 1 && vars[0]!.endsWith('_found')) {
    return unitFlags(graph, ctx).has(vars[0]!) ? `${T('nguoiGui')} đã thuộc ${t('donVi')} nào chưa?` : `Có dữ liệu ${label(vars[0]!).replace(/: có dữ liệu$/, '')} không?`
  }
  return `Chia theo ${vars.length > 2 ? `${label(vars[0]!)} và ${vars.length - 1} mục khác` : vars.map(label).join(' và ')}`
}

const AGAINST: Partial<Record<CanvasOp, CanvasOp>> = { '>': '<=', '<=': '>', '<': '>=', '>=': '<', '==': '!=', '!=': '==' }
// The same thing denied, where one comparison can say it.
const denied = ([c, ...more]: Condition[]): Condition | null => (!c || more.length || c.raw !== undefined || !c.op || c.value === '' ? null
  : typeof c.value === 'boolean' && !c.ref ? { ...c, value: !c.value } : { ...c, op: AGAINST[c.op]! })

// Which steps only some cases pass, and which cases those are: "chỉ khi Số ngày nghỉ lớn hơn 3". Said wherever a step is named away from
// its place in the drawing, so nobody takes a step of one case for a step of all.
export function onlyWhen(graph: CanvasGraph, ctx: SentenceCtx): Map<string, string> {
  const start = graph.nodes.find((n) => n.kind === 'start')
  if (!start) return new Map()
  const out = new Map<string, { port: string; target: string }[]>(graph.nodes.map((n) => [n.id, []]))
  for (const e of graph.edges) out.get(e.source)?.push(e)
  const NOT_ON = new Set(['tu-choi', 'bo-sung', 'failed', 'timer'])
  const reach = (from: string[], avoid: string, ports: (port: string) => boolean = () => true): Set<string> => {
    const seen = new Set(from.filter((id) => id !== avoid && out.has(id))), queue = [...seen]
    for (const id of queue) for (const e of out.get(id)!) if (e.target !== avoid && out.has(e.target) && !seen.has(e.target) && ports(e.port)) { seen.add(e.target); queue.push(e.target) }
    return seen
  }
  const cases = casesOf(graph, ctx), found = new Map<string, string[]>()
  for (const n of inOrder(graph)) {
    const ports = portsOf(n)
    if (n.kind === 'start' || ports.length < 2) continue
    const around = reach([start.id], n.id)
    const by = new Map(ports.map((p) => [p, reach(out.get(n.id)!.filter((e) => e.port === p).map((e) => e.target), n.id)]))
    const several = n.kind === 'branch' || n.kind === 'plugin'
    for (const { id, kind } of graph.nodes) {
      if (id === n.id || kind === 'end' || around.has(id)) continue
      const into = ports.filter((p) => by.get(p)!.has(id)), rest = ports.filter((p) => p !== 'timer' && !into.includes(p))
      // After an approval the way that goes on needs no word.
      if (!into.length || !rest.length || (!several && into.some((p) => !NOT_ON.has(p)))) continue
      const say = (p: string): string => (p === 'timer' ? `quá ${timeOf(n.timer!.duration)} chưa xong bước “${nodeLabel(graph, ctx, n.id)}”`
        : n.kind === 'plugin' ? `“${nodeLabel(graph, ctx, n.id)}” cho kết quả “${ctx.port?.(n, p) ?? p}”`
        : n.kind === 'branch' ? cases(n.props.rows.find((r) => r.id === p)!.when) || 'chưa đặt điều kiện'
        : p === 'tu-choi' ? `“${nodeLabel(graph, ctx, n.id)}” bị từ chối` : p === 'bo-sung' ? `“${nodeLabel(graph, ctx, n.id)}” yêu cầu bổ sung` : `cấp ${ctx.words.t('vanBan')} bị lỗi`)
      const rows = n.kind === 'branch' && into.includes('otherwise') ? n.props.rows.filter((r) => rest.includes(r.id)) : null
      const not = rows?.length === 1 ? denied(rows[0]!.when) : null
      const text = !rows ? into.map(say).join(' hoặc ') : not ? cases([not]) : `không phải trường hợp ${rows.map((r) => say(r.id)).join(' hoặc ')}`
      found.set(id, [...(found.get(id) ?? []), text])
    }
  }
  const words = new Map([...found].map(([id, list]) => [id, `chỉ khi ${list.join(' và ')}`]))
  // Conditions that no single place decides: that much is still said.
  const onward = (p: string): boolean => !NOT_ON.has(p), good = graph.nodes.filter((n) => n.kind === 'end' && n.props.outcome === 'approved').map((n) => n.id)
  const passed = reach([start.id], '', onward)
  for (const n of graph.nodes) {
    if (words.has(n.id) || n.kind === 'start' || n.kind === 'end' || !passed.has(n.id)) continue
    const without = reach([start.id], n.id, onward)
    if (good.some((id) => without.has(id))) words.set(n.id, 'chỉ trong một số trường hợp')
  }
  return words
}

// From the start, each step after every step that leads to it; a way back does not count. What nothing leads to comes last.
// otherwiseFirst: of the cases of a split, the one that is no exception comes before the others.
function inOrder(graph: CanvasGraph, otherwiseFirst = false): CanvasNode[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n])), out: CanvasNode[] = [], seen = new Set<string>()
  const ports = (n: CanvasNode) => (otherwiseFirst ? portsOf(n).sort((a, b) => Number(b === 'otherwise') - Number(a === 'otherwise')) : portsOf(n))
  const targets = (n: CanvasNode) => ports(n).flatMap((p) => graph.edges.filter((e) => e.source === n.id && e.port === p).map((e) => e.target))
  // Its own stack: an uploaded process may be a chain of hundreds of steps.
  const visit = (first: CanvasNode): void => {
    const found: CanvasNode[] = [], stack = [{ n: first, next: targets(first).reverse() }]
    seen.add(first.id)
    while (stack.length) {
      const top = stack.at(-1)!, id = top.next.shift()
      if (id === undefined) { found.unshift(stack.pop()!.n); continue }
      const n = byId.get(id)
      if (n && !seen.has(id)) { seen.add(id); stack.push({ n, next: targets(n).reverse() }) }
    }
    out.push(...found)
  }
  for (const n of [...graph.nodes.filter((x) => x.kind === 'start'), ...graph.nodes]) if (!seen.has(n.id)) visit(n)
  return out
}

export function sentencesOf(graph: CanvasGraph, ctx: SentenceCtx): Sentence[] {
  const label = labelsOf(graph, ctx), { t, T } = ctx.words
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const when = casesOf(graph, ctx), only = onlyWhen(graph, ctx)
  // Where nobody approves, nothing was approved.
  const good = graph.nodes.some((n) => n.kind === 'approval' || n.kind === 'approvalTask') ? 'kết thúc, được duyệt' : 'kết thúc, hoàn tất'
  const fields = (list: CanvasField[]): string => (list.length ? `Điền: ${list.map((f) => (label(f.id)) + (f.count ? ` (tự tính từ “${label(f.count.from)}” và “${label(f.count.to)}”)` : f.required ? '' : ' (không bắt buộc)')).join(', ')}` : '')
  const then = (id: string | null): string => {
    const n = id === null ? undefined : byId.get(id)
    if (!n) return 'chưa chọn bước tiếp theo'
    if (n.kind === 'end') return n.props.outcome === 'approved' ? good : 'kết thúc, bị từ chối'
    if (n.kind === 'revise') return `trả lại ${t('nguoiGui')} sửa`
    return `sang bước “${nodeLabel(graph, ctx, n.id)}”`
  }
  const portText = (n: CanvasNode, port: string): string => {
    if (port === 'timer') return `Quá ${timeOf(n.timer!.duration)} chưa xong`
    if (n.kind === 'branch') {
      const row = n.props.rows.find((r) => r.id === port)
      return row ? (row.when.length ? `Nếu ${when(row.when)}` : 'Nếu (chưa đặt điều kiện)') : 'Các trường hợp còn lại'
    }
    if (n.kind === 'approval') return ANSWER[port]!
    if (n.kind === 'issue') return port === 'issued' ? 'Cấp xong' : 'Cấp bị lỗi'
    return n.kind === 'plugin' ? `Kết quả “${ctx.port?.(n, port) ?? port}”` : 'Xong'
  }
  const said = (n: CanvasNode): [text: string, detail: string, rules?: string[]] => {
    switch (n.kind) {
      case 'start': { const who = sendersOf(graph, ctx); return [who ? `${who} gửi được.` : 'Chưa chọn ai được gửi.', fields(n.props.fields)] }
      case 'approval': case 'approvalTask': { const who = whoOf(n, graph, ctx)
        return [who ? `${who} duyệt.` : 'Chưa chọn ai duyệt.', n.props.confirm === 'passkey' ? 'Xác nhận bằng vân tay hoặc khuôn mặt' : ''] }
      case 'staff': { const who = whoOf(n, graph, ctx); return [who ? `${who} điền thêm thông tin.` : 'Chưa chọn ai điền thông tin.', fields(n.props.fields)] }
      case 'revise': return [`${T('nguoiGui')} sửa rồi gửi lại.`, fields(n.props.fields)]
      case 'lookup': return [graph.lookups.length ? `Hệ thống tra ${graph.lookups.map((l) => `${sourceLabel(ctx, l.view)} theo ${l.from === 'initiator' ? t('nguoiGui') : label(l.from)}`).join(', ')}.` : 'Chưa chọn dữ liệu cần tra.', lookedUpFor(graph, ctx)]
      case 'rule': {
        const table = graph.tables.find((x) => x.key === n.props.table)
        if (!table?.rows.length) return ['Chưa có quy tắc nào.', '']
        return [`Hệ thống tính theo quy tắc “${table.name || nodeLabel(graph, ctx, n.id)}”.`, '', [...ruleSentences(graph, table, ctx).values()]]
      }
      case 'branch': return ['Chia trường hợp.', '']
      case 'screening': return [graph.screening?.criteria.length ? `AI đọc ${t('hoSo')} trước và ghi nhận xét, không quyết định thay ai.` : `Hệ thống kiểm tra ${t('hoSo')} theo quy tắc.`, '', graph.screening?.criteria ?? []]
      case 'issue': case 'issueTask': { const code = graph.document?.template; return [`Hệ thống cấp ${t('vanBan')}${code ? ` theo mẫu “${ctx.template?.(code) ?? code}”` : ', chưa chọn mẫu'}.`, ''] }
      case 'write': return [n.props.view ? `Hệ thống ${n.props.op === 'sua' ? 'sửa một dòng trong' : 'thêm một dòng vào'} ${sourceLabel(ctx, n.props.view)}.` : 'Chưa chọn nơi ghi dữ liệu.', '']
      case 'plugin': return [`Hệ thống gọi tiện ích “${n.name.trim() || n.props.plugin}”.`, '']
      case 'end': if (n.props.tell?.length) return [tellText(n, graph, ctx), TOLD_READS(ctx)]
        return [then(n.id).replace(/^k/, 'K') + '.', '']
    }
  }
  return inOrder(graph).map((n) => {
    const [text, detail, rules = []] = said(n)
    return { id: n.id, kind: n.kind, name: n.name.trim() || kindTitle(ctx, n.kind), only: only.get(n.id) ?? '', text, detail, rules,
      ways: portsOf(n).map((port) => { const to = graph.edges.find((e) => e.source === n.id && e.port === port)?.target ?? null; return { port, when: portText(n, port), to, then: then(to) } }) }
  })
}

// "Chỉ khi Số ngày nghỉ lớn hơn 3: Ban Giám đốc duyệt."
export const withOnly = ({ only, text }: Pick<Sentence, 'only' | 'text'>): string => (only ? `${only.charAt(0).toUpperCase()}${only.slice(1)}: ${text}` : text)

// One way out needs no "Xong thì": the next line says it.
export const waysText = ({ kind, ways }: Pick<Sentence, 'kind' | 'ways'>): string => (kind === 'start' || (ways.length === 1 && ways[0]!.port === 'out') ? ''
  : ways.map((w) => `${w.when} thì ${w.then}`).join('; '))

// What differs between two versions, in the order of the new one; a step that is gone comes last. Moving a block or renaming the
// process says nothing here. before null: a new step; after null: one taken out.
export type SentenceChange = { id: string; name: string; before: string | null; after: string | null }
export function changedSentences(before: CanvasGraph, after: CanvasGraph, ctx: SentenceCtx): SentenceChange[] {
  // The one way out of a step counts too: two steps in another order read the same one by one.
  // What a lookup is for changes with the steps that use it, and they say so themselves.
  const whole = (s: Sentence) => [withOnly(s), s.kind !== 'lookup' && s.detail && s.detail + '.', s.rules.length > 0 && s.rules.join('; ') + '.', (waysText(s) || s.ways.map((w) => `Sau đó ${w.then}`).join('')) + (s.ways.length ? '.' : '')].filter(Boolean).join(' ')
  // An end is a line of its own once somebody is told of it, before or after.
  const told = new Set([before, after].flatMap((g) => g.nodes).flatMap((n) => (n.kind === 'end' && n.props.tell?.length ? [n.id] : [])))
  const lines = (g: CanvasGraph) => { const ends = new Map(g.nodes.flatMap((n) => (n.kind === 'end' ? [[n.id, n] as const] : [])))
    return new Map(sentencesOf(g, ctx).filter((s) => s.kind !== 'end' || told.has(s.id)).map((s) => [s.id, { name: s.name, text: s.kind === 'end' ? tellText(ends.get(s.id)!, g, ctx) : whole(s) }])) }
  // A new name is a change of that step alone, not of every step that leads to it: the old version is read with the new names.
  const names = new Map(after.nodes.map((n) => [n.id, n.name])), was = new Map(before.nodes.map((n) => [n.id, n.name]))
  const old = lines({ ...before, nodes: before.nodes.map((n) => ({ ...n, name: names.get(n.id) ?? n.name })) }), now = lines(after)
  for (const [id, s] of now) {
    const prior = old.get(id)
    if (!prior || was.get(id) === names.get(id)) continue
    prior.text = `Tên bước: “${was.get(id)}”. ${prior.text}`
    s.text = `Tên bước: “${s.name}”. ${s.text}`
  }
  return [...[...now].filter(([id, s]) => old.get(id)?.text !== s.text).map(([id, s]) => ({ id, name: s.name, before: old.get(id)?.text ?? null, after: s.text })),
    ...[...old].filter(([id]) => !now.has(id)).map(([id, s]) => ({ id, name: s.name, before: s.text, after: null }))]
}

// "Mọi người gửi → Trưởng đơn vị của người gửi duyệt → Ban Giám đốc duyệt (chỉ khi Số ngày nghỉ lớn hơn 3)": the people a case passes, on
// one line of a list. The usual way comes first, a step of an exception after the step it stands in for.
export function wayOf(graph: CanvasGraph, ctx: SentenceCtx, max = 4): string {
  const byId = new Map(graph.nodes.map((n) => [n.id, n])), only = onlyWhen(graph, ctx)
  const at = new Map(inOrder(graph, true).map((n, i) => [n.id, i])), say = casesOf(graph, ctx)
  // That the sender belongs to a unit is the usual case: only the exception is worth a word here.
  const usual = [...unitFlags(graph, ctx)].map((v) => say([{ var: v, op: '==', value: true }]))
  const caseFor = (id: string): string => (only.get(id) ?? '').replace(/^chỉ khi /, '').split(' và ').filter((x) => !usual.includes(x)).join(' và ')
  const steps = flowOf(graph).steps.filter((s) => s.kind !== 'revise').sort((a, b) => at.get(a.id)! - at.get(b.id)!).map((s) => {
    const n = byId.get(s.id) as ApprovalNode | StaffNode
    return `${whoOf(n, graph, ctx) || 'Chưa chọn ai'} ${s.kind === 'review' ? 'duyệt' : 'điền thông tin'}${caseFor(n.id) ? ` (${only.get(n.id)!.startsWith('chỉ khi ') ? 'chỉ khi ' : ''}${caseFor(n.id)})` : ''}`
  })
  // Two steps of one group in a row are one stop for the reader.
  const all = [`${sendersOf(graph, ctx) || 'Chưa chọn ai'} gửi`, ...steps].filter((s, i, a) => s !== a[i - 1])
  return [...all.slice(0, max), ...(all.length > max ? [`${all.length - max} bước nữa`] : [])].join(' → ')
}
