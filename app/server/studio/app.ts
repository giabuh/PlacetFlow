// SPDX-License-Identifier: Apache-2.0
// Turns a workflow into an application: the pages it needs, with the administrator's changes applied by stable ID.
// Pure and shared by the API, the Canvas, the Page Builder and the Hub, so all four agree on what a page contains.
import type { CanvasGraph } from '../canvas/types.ts'
import { groupsNamedBy, isChoiceOutput } from '../canvas/output-values.ts'
import { defaultWorkspace, type Action, type Block, type FieldRule, type Page, type Workspace } from './workspace.ts'

// readOnly: this form only shows the value (an uploaded file can say so, the canvas never does).
// insteadOf: filled in only where that other field was not (the name of a supplier who is not in the list).
export type FlowField = { id: string; name: string; type: string; required: boolean; readOnly?: true; insteadOf?: string }
// reads: the fields this step may see; null leaves every earlier field visible.
// before: the human steps a case can have passed on its way here, and none that may also come after it.
export type FlowStep = { id: string; name: string; kind: 'staff' | 'review' | 'revise'; fields: FlowField[]; reads: string[] | null; before: string[] }
export type AppFlow = { key: string; name: string; start: { name: string; fields: FlowField[] }; steps: FlowStep[] }
export type ResolvedBlock = Omit<Block, 'fields' | 'children'> & { fields?: FlowField[]; children?: ResolvedBlock[] }
export type ResolvedPage = Omit<Page, 'blocks'> & { blocks: ResolvedBlock[]; generated: boolean }
export type AppFinding = { level: 'block' | 'warning'; code: string; message: string; page: string; block?: string; field?: string }
export type App = { key: string; name: string; subject: string; create: string; steps: FlowStep[]; pages: ResolvedPage[]; findings: AppFinding[] }

// A start step may have no name of its own. The page still needs one a person can read.
// "Người gửi nộp hồ sơ", as the editor calls it by itself, says who acts: on the button of that very person it is no name either.
export function createLabel(flow: Pick<AppFlow, 'name' | 'start'>, w: Workspace): string {
  const what = w.subject || flow.name || 'hồ sơ'
  return w.create || (/\snộp\s/.test(flow.start.name) ? '' : flow.start.name) || 'Tạo ' + what[0]!.toLowerCase() + what.slice(1)
}
const HUMAN = { staff: 'staff', approval: 'review', approvalTask: 'review', revise: 'revise' } as const

// Human steps so that each comes after every step that precedes it. The Canvas graph and the deployed definition both use
// this, because "earlier" decides what a past handler may still read: neither position in the drawing nor the order of the
// edges may decide it. Two kinds of edge lead back: the answer to a request for more information, when it goes to a step a
// case reaches without one, and an edge to a node every case has passed by then. Steps that still lead to each other have
// no order, so neither is earlier.
export function orderSteps(start: string | undefined, next: (id: string) => string[], kind: (id: string) => FlowStep['kind'] | undefined): Pick<FlowStep, 'id' | 'kind' | 'before'>[] {
  if (start === undefined) return []
  type Links = Map<string, string[]>
  const links: Links = new Map([[start, next(start)]])
  for (const targets of links.values()) for (const t of targets) if (!links.has(t)) links.set(t, next(t))
  const reach = (from: string, edges: Links, avoid: (id: string) => boolean = () => false) => {
    const seen = new Set<string>(), queue = [from]
    for (const id of queue) for (const t of edges.get(id)!) if (!seen.has(t) && !avoid(t)) { seen.add(t); queue.push(t) }
    return seen
  }
  const without = (edges: Links, back: (from: string, to: string) => boolean): Links => {
    const later = new Map([...edges.keys()].map((id) => [id, reach(id, edges)]))
    return new Map([...edges].map(([id, targets]) => [id, targets.filter((t) => t !== id && !(later.get(t)!.has(id) && back(id, t)))]))
  }
  const direct = reach(start, links, (id) => kind(id) === 'revise')
  const answered = without(links, (from, to) => kind(from) === 'revise' && (to === start || direct.has(to)))
  const forward = without(answered, (from, to) => to === start || !reach(start, answered, (id) => id === to).has(from))
  const order: string[] = [], seen = new Set<string>()
  const visit = (id: string) => {
    seen.add(id)
    for (const t of [...forward.get(id)!].reverse()) if (!seen.has(t)) visit(t)
    order.unshift(id)
  }
  visit(start)
  const steps = order.filter((id) => kind(id))
  const later = new Map(steps.map((id) => [id, reach(id, forward)]))
  return steps.map((id) => ({ id, kind: kind(id)!, before: steps.filter((s) => later.get(s)!.has(id) && !later.get(id)!.has(s)) }))
}

// Automatic steps need no page.
export function flowOf(graph: CanvasGraph): AppFlow {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const start = graph.nodes.find((n) => n.kind === 'start')
  const fields = (n: unknown): FlowField[] => ((n as { props?: { fields?: (FlowField & { meaning?: string })[] } } | undefined)?.props?.fields ?? [])
    .map(({ id, name, type, required, meaning }, _, all) => { const vendor = all.find((f) => f.meaning === 'vendor'); return { id, name, type, required, ...(vendor && meaning === 'vendorName' && { insteadOf: vendor.id }) } })
  const next = (id: string) => graph.edges.filter((e) => e.source === id && nodes.has(e.target)).map((e) => e.target)
  const steps = orderSteps(start?.id, next, (id) => HUMAN[nodes.get(id)!.kind as keyof typeof HUMAN]).map(({ id, kind, before }): FlowStep => {
    const n = nodes.get(id)!
    return { id, name: n.name, kind, fields: fields(n), reads: (n.props as { reads?: string[] }).reads ?? null, before }
  })
  return { key: graph.process.key, name: graph.process.name, start: { name: start?.name ?? '', fields: fields(start) }, steps }
}

// Who does the work of the pages. more: people of groups the graph does not name.
type People = { groups: string[]; more: boolean }
type Reach = { starters: People; steps: Map<string, People> }
// The groups stay out of AppFlow, which goes to every viewer.
export function reachOf(graph: CanvasGraph): Reach {
  const { starters: named } = graph.process
  const starters = { groups: named ?? [], more: named === null }
  return { starters, steps: new Map(graph.nodes.flatMap((n): [string, People][] => {
    // Whoever sent the case answers a request for more information.
    if (n.kind === 'revise') return [[n.id, starters]]
    if (n.kind !== 'staff' && n.kind !== 'approval' && n.kind !== 'approvalTask') return []
    const { groups, groupFrom } = n.props
    if (!groupFrom) return [[n.id, { groups: groups ?? [], more: false }]]
    const values = graph.tables.filter((t) => t.role === 'value').flatMap((t) => t.outputs).filter((o) => o.name === groupFrom && isChoiceOutput(o)).flatMap((o) => o.values ?? [])
    return [[n.id, { groups: groupsNamedBy(graph.tables, groupFrom), more: !values.length || values.some((v) => v.from !== 'group') }]]
  })) }
}

// What a step can show: everything entered before it, narrowed by its own read list.
export function contextOf(flow: AppFlow, step?: string): FlowField[] {
  const at = flow.steps.find((s) => s.id === step)
  const earlier = flow.steps.filter((s) => s.kind !== 'revise' && (step === undefined || at?.before.includes(s.id)))
  const all = new Map([...flow.start.fields, ...earlier.flatMap((s) => s.fields)].map((f) => [f.id, f]))
  const reads = at?.reads
  return [...all.values()].filter((f) => !reads || reads.includes(f.id))
}

export function generatedPages(flow: AppFlow, w: Workspace = defaultWorkspace()): Page[] {
  const page = (id: string, kind: Page['kind'], title: string, blocks: Block[], step?: string): Page =>
    ({ id, kind, ...(step !== undefined && { step }), title: title.slice(0, 60).trim() || flow.key, audience: [], nav: kind === 'home', blocks })
  return [
    // One list: its chips are the figures, and hold what waits for the reader.
    page('home', 'home', flow.name, [{ id: 'records', type: 'records', view: w.view, scope: 'all' }]),
    page('create', 'create', createLabel(flow, w), [{ id: 'form', type: 'form' }]),
    page('record', 'record', w.subject || flow.name, [{ id: 'summary', type: 'summary' }, { id: 'history', type: 'history' }]),
    ...flow.steps.map((s) => page('step-' + s.id, 'step', s.name, [{ id: 'summary', type: 'summary' }, { id: 'form', type: 'form' }], s.id)),
  ]
}

export const slot = (p: Pick<Page, 'id' | 'kind' | 'step'>) => p.kind === 'custom' ? 'custom:' + p.id : p.kind + ':' + (p.step ?? '')

// reach: also tell which pages are arranged for fewer people than work on them. Only the graph can tell who they are.
export function resolveApp(flow: AppFlow, workspace: Workspace = defaultWorkspace(), reach?: Reach): App {
  const findings: AppFinding[] = []
  const steps = new Map(flow.steps.map((s) => [s.id, s]))
  const custom = new Map(workspace.pages.map((p) => [slot(p), p]))
  const generated = generatedPages(flow, workspace)
  // A customized page whose step is gone stays in the list, so its finding has somewhere to open.
  const pages = [...generated.map((p) => custom.get(slot(p)) ?? p), ...workspace.pages.filter((p) => !generated.some((g) => slot(g) === slot(p)))]
  // A page of a step that no longer exists cannot be opened, so nothing may point at it.
  const ids = new Set(pages.filter((p) => p.kind !== 'step' || steps.has(p.step!)).map((p) => p.id))
  const everything = new Map([...contextOf(flow), ...flow.steps.flatMap((s) => s.fields)].map((f) => [f.id, f]))

  function resolve(page: Page): ResolvedPage {
    const note = (level: AppFinding['level'], code: string, message: string, block?: string, field?: string) =>
      findings.push({ level, code, message, page: page.id, ...(block && { block }), ...(field && { field }) })
    const step = page.step === undefined ? undefined : steps.get(page.step)
    if (page.kind === 'step' && !step) {
      // One finding explains the whole page. Its blocks all depend on the missing step.
      note('block', 'step-missing', 'Bước của trang “' + page.title + '” không còn trong quy trình.')
      return { ...page, blocks: [], generated: false }
    }
    const context = page.kind === 'create' ? flow.start.fields : contextOf(flow, step?.id)
    const inputs = page.kind === 'create' ? flow.start.fields : step?.fields ?? []
    let forms = 0
    const nameOf = (id: string) => everything.get(id)?.name ?? id

    function pick(b: Block, offered: FlowField[]): FlowField[] {
      const rule: FieldRule = b.fields ?? {}
      const byId = new Map(offered.map((f) => [f.id, f]))
      for (const id of new Set([...rule.order ?? [], ...rule.hide ?? [], ...Object.keys(rule.labels ?? {})])) if (!byId.has(id))
        note('block', 'field-missing', 'Mục “' + nameOf(id) + '” không dùng được ở trang “' + page.title + '”.', b.id, id)
      if (b.type === 'form') for (const f of offered) if (f.required && rule.hide?.includes(f.id))
        note('block', 'required-hidden', 'Mục bắt buộc “' + f.name + '” đang bị ẩn.', b.id, f.id)
      const order = (rule.order ?? []).filter((id) => byId.has(id))
      return [...order, ...offered.map((f) => f.id).filter((id) => !order.includes(id))].filter((id) => !rule.hide?.includes(id))
        .map((id) => ({ ...byId.get(id)!, name: rule.labels?.[id] ?? byId.get(id)!.name }))
    }
    function checkAction(b: Block, a: Action) {
      if (a.kind === 'page' && !ids.has(a.page)) note('block', 'page-missing', 'Nút mở một trang không còn tồn tại.', b.id)
      if (a.kind !== 'start') return
      if (!workspace.workflows.includes(a.workflow)) note('block', 'workflow-missing', 'Quy trình được gọi chưa liên kết với ứng dụng.', b.id)
      for (const from of Object.values(a.map)) if (!context.some((f) => f.id === from))
        note('block', 'field-missing', 'Nút lấy dữ liệu từ mục “' + nameOf(from) + '” không còn dùng được.', b.id, from)
    }
    function walk(b: Block): ResolvedBlock {
      const { fields: _, children, ...rest } = b
      if (b.type === 'form') {
        forms++
        if (page.kind !== 'create' && page.kind !== 'step') note('block', 'form-place', 'Biểu mẫu chỉ đặt được ở trang tạo mới hoặc trang của một bước.', b.id)
      }
      if (b.type === 'register' && (!b.register || !workspace.registers.includes(b.register))) note('block', 'register-missing', 'Chọn sổ dữ liệu cho khối này.', b.id)
      if (b.stages?.some((id) => !steps.has(id))) note('block', 'stage-missing', 'Bộ lọc dùng một bước không còn trong quy trình.', b.id)
      for (const id of new Set([b.measure?.sum, b.measure?.field, ...(b.when ?? []).map((c) => c.field)])) if (id !== undefined && !context.some((f) => f.id === id))
        note('block', 'field-missing', 'Khối dùng mục “' + nameOf(id) + '” không còn dùng được.', b.id, id)
      if (b.type === 'button' && !b.action) note('block', 'action-missing', 'Chọn thao tác cho nút.', b.id)
      if (b.action) checkAction(b, b.action)
      return { ...rest,
        ...(b.type === 'form' ? { fields: pick(b, inputs) } : b.type === 'summary' || b.type === 'records' ? { fields: pick(b, context) } : {}),
        ...(children && { children: children.map(walk) }) }
    }
    const blocks = page.blocks.map(walk)
    if ((page.kind === 'create' || page.kind === 'step') && forms !== 1)
      note('block', forms ? 'form-twice' : 'form-missing', forms ? 'Trang “' + page.title + '” chỉ dùng một biểu mẫu.' : 'Trang “' + page.title + '” cần một biểu mẫu để hoàn thành.')
    return { ...page, blocks, generated: !custom.has(slot(page)) }
  }

  const resolved = pages.map(resolve)
  if (reach) for (const page of pages) {
    const all = [reach.starters, ...reach.steps.values()], custom = page.kind === 'custom' || !page.audience.length
    const who = custom ? [] : page.kind === 'create' ? [reach.starters] : page.kind === 'step' ? [reach.steps.get(page.step!)] : all
    if (who.some((p) => p && (p.more || p.groups.some((g) => !page.audience.includes(g))))) findings.push({ level: 'warning', code: 'audience-outside', page: page.id,
      message: 'Có người ' + (page.kind === 'create' ? 'được tạo hồ sơ' : page.kind === 'step' ? 'xử lý bước này' : 'dùng ứng dụng') + ' nhưng không thuộc nhóm thấy trang “' + page.title + '”: họ sẽ thấy bản tự sinh.' })
  }
  const link = workspace.record
  if (link) {
    for (const id of new Set([link.code, ...Object.values(link.columns)])) if (!flow.start.fields.some((f) => f.id === id))
      findings.push({ level: 'block', code: 'field-missing', page: 'create', field: id, message: 'Liên kết với sổ dữ liệu dùng một mục không còn trong biểu mẫu tạo mới.' })
    if (!workspace.registers.includes(link.register))
      findings.push({ level: 'block', code: 'register-missing', page: 'create', message: 'Chọn lại sổ dữ liệu lưu hồ sơ.' })
  }
  return { key: flow.key, name: flow.name, subject: workspace.subject || flow.name, create: createLabel(flow, workspace), steps: flow.steps, pages: resolved, findings }
}

// Drops references to steps, fields, pages and stages that no longer exist. Everything else the administrator set stays.
export function repair(flow: AppFlow, workspace: Workspace): Workspace {
  const stepIds = new Set(flow.steps.map((s) => s.id))
  const kept = workspace.pages.filter((p) => p.kind !== 'step' || stepIds.has(p.step!))
  const ids = new Set([...generatedPages(flow, workspace), ...kept].map((p) => p.id))
  const start = new Set(flow.start.fields.map((f) => f.id))
  const pages = kept.map((page) => {
    const step = flow.steps.find((s) => s.id === page.step)
    const context = new Set((page.kind === 'create' ? flow.start.fields : contextOf(flow, step?.id)).map((f) => f.id))
    const inputs = new Set((page.kind === 'create' ? flow.start.fields : step?.fields ?? []).map((f) => f.id))
    const fix = (b: Block): Block[] => {
      if (b.action?.kind === 'page' && !ids.has(b.action.page)) return []
      const { fields, stages, measure, when, children, ...next } = b
      const ok = (id: string) => (b.type === 'form' ? inputs : context).has(id)
      const liveStages = stages?.filter((id) => stepIds.has(id))
      const liveWhen = when?.filter((c) => context.has(c.field))
      return [{ ...next,
        ...(fields && { fields: {
          ...(fields.order && { order: fields.order.filter(ok) }), ...(fields.hide && { hide: fields.hide.filter(ok) }),
          ...(fields.labels && { labels: Object.fromEntries(Object.entries(fields.labels).filter(([id]) => ok(id))) }) } }),
        ...(liveStages?.length && { stages: liveStages }),
        ...(measure && [measure.sum, measure.field].every((id) => id === undefined || context.has(id)) && { measure }),
        ...(liveWhen?.length && { when: liveWhen }),
        ...(b.action?.kind === 'start' && { action: { ...b.action, map: Object.fromEntries(Object.entries(b.action.map).filter(([, from]) => context.has(from))) } }),
        ...(children && { children: children.flatMap(fix) }) }]
    }
    return { ...page, blocks: page.blocks.flatMap(fix) }
  })
  const { record, ...rest } = workspace
  return { ...rest, pages, ...(record && start.has(record.code) && { record: { ...record,
    columns: Object.fromEntries(Object.entries(record.columns).filter(([, id]) => start.has(id))) } }) }
}
