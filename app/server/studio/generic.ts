// SPDX-License-Identifier: Apache-2.0
// The release rules of an application made from any workflow (D37). Pure: the caller brings what the organization and the
// platform know (Env), so the API and the mock agree. The earlier drafts keep their own rules in enrollment/.
import type { CanvasCheckCtx, CanvasFinding, CanvasGraph } from '../canvas/types.ts'
import { packageFiles } from '../builder/build.ts'
import { checkFiles, checkGraph, checkGraphShape } from '../canvas/check.ts'
import { prepareGraph } from '../canvas/model.ts'
import { groupsNamedBy } from '../canvas/output-values.ts'
import { perStep } from '../canvas/per-step.ts'
import { graphToPackage } from '../canvas/write.ts'
import { HttpError } from '../errors.ts'
import { checkRecordLink } from '../registers/link.ts'
import type { Book } from '../registers/model.ts'
import { availableTemplates } from '../workflow/templates.ts'
import { validatePackage } from '../workflow/validate.ts'
import { t, T, wordsFrom } from '../org/terms.ts'
import { changedSentences, type SentenceChange } from '../canvas/sentences.ts'
import { flowOf, reachOf, resolveApp, slot, type App, type FlowField, type ResolvedBlock, type ResolvedPage } from './app.ts'
import { effectsOf, type Effect, type Words } from './effects.ts'
import { rekey } from './rekey.ts'
import { defaultWorkspace, studioKey, type RecordLink, type Workspace } from './workspace.ts'

// What one publication changes. 'mobile' exists for the earlier drafts only (enrollment/).
export type Scope = 'all' | 'page' | 'mobile'
// Open tasks of an earlier release, by step, and why a step could not continue on the active one.
export type MigrationPreview = {
  total: number
  blocked: boolean
  rows: { name: string; target: string | undefined; count: number; reason: string | null; fields: string[] }[]
}
export type AppDraft = { kind: 'app'; graph: CanvasGraph; slug: string; version: string }
// roles: every group code of the organization. actor: the groups of the administrator. also: findings only the server can
// compute (the people holding a group, the other public services). book: the register the cases are kept in, absent when
// the administrator may not use it.
export type Env = Pick<CanvasCheckCtx, 'sources' | 'plugins' | 'roleList' | 'terms'> & {
  id: string
  roles: string[]
  actor: string[]
  also?: (graph: CanvasGraph) => CanvasFinding[]
  book?: Book
}
// A finding opens a page (block, field) or a workflow step (node, field). Without either it concerns the application settings.
export type Finding = {
  level: 'block' | 'warning' | 'automatic' | 'preserved'
  code: string
  message: string
  page?: string
  block?: string
  node?: string
  edge?: string
  field?: string
  column?: number // of the linked register
}
export type Impact = { findings: Finding[]; blocked: boolean }
export type Built = { key: string; groups: string[]; files: { name: string; xml: string }[] }

export function readApp(input: unknown): AppDraft {
  const draft = input as AppDraft | null
  if (draft?.kind !== 'app') throw new HttpError(400, 'Bản nháp không đúng loại ứng dụng.')
  const shape = checkGraphShape(draft.graph)
  if (!shape.ok) throw new HttpError(400, shape.findings[0]?.message ?? 'Các bước còn chỗ chưa đúng, hãy mở mục Các bước để sửa.')
  const { graph, slug, version } = draft
  if (typeof slug !== 'string' || slug.length > 40 || typeof version !== 'string' || version.length > 24) throw new HttpError(400, 'Kiểm tra mã và phiên bản gói.')
  return { kind: 'app', slug, version, graph: { ...graph, process: { ...graph.process, workspace: graph.process.workspace ?? defaultWorkspace() } } }
}

const HANDLED = ['approval', 'approvalTask', 'staff']
type Handler = { groups: string[] | null; groupFrom: string | null }
const handlers = (graph: CanvasGraph) => graph.nodes.filter((n) => HANDLED.includes(n.kind)).map((n) => ({ node: n.id, name: n.name, ...n.props as Handler }))

// Every group the release depends on. The database checks them again when it switches versions.
function groupsIn(graph: CanvasGraph): string[] {
  return [...new Set([...graph.process.managers, ...graph.process.starters ?? [],
    ...handlers(graph).flatMap((h) => h.groupFrom ? groupsNamedBy(graph.tables, h.groupFrom) : h.groups ?? []),
    ...graph.nodes.flatMap((n) => n.kind === 'end' ? n.props.tell ?? [] : []),
    ...(graph.process.workspace?.pages ?? []).flatMap((p) => p.audience)])].sort()
}

// Everything that can stop a release, found with the checks an ordinary Canvas deployment runs.
function inspect(draft: AppDraft, env: Env): { findings: Finding[]; graph: CanvasGraph; app: App; built?: Built } {
  const { id, roles, actor, also, book, ...known } = env
  const sources = known.sources ?? {}
  const templates = availableTemplates()
  const key = studioKey(id)
  const graph = prepareGraph(rekey(draft.graph, key, 'deployed'), { sources })
  const findings: Finding[] = []
  const add = (level: Finding['level'], code: string, message: string, at: Partial<Finding> = {}) => findings.push({ level, code, message, ...at })
  const canvas = (list: CanvasFinding[]) => {
    for (const { severity, code, message, node, edge, field } of list)
      add(severity === 'error' ? 'block' : 'warning', code, message, { ...(node && { node }), ...(edge && { edge }), ...(field && { field }) })
  }
  if (!graph.process.name.trim()) add('block', 'process-name', 'Hãy đặt tên ứng dụng.')
  if (!/^[a-z][a-z0-9-]{2,39}$/.test(draft.slug)) add('block', 'slug', 'Kiểm tra mã gói.')
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(draft.version)) add('block', 'version', 'Kiểm tra phiên bản gói.')
  canvas(perStep(graph, [...checkGraph(graph, { ...known, sources, templates, roles, callerGroups: actor, isNewKey: true }).findings, ...(also?.(graph) ?? [])]))
  const app = resolveApp(flowOf(graph), graph.process.workspace, reachOf(graph))
  findings.push(...app.findings)
  const start = graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? []
  const create = app.pages.find((p) => p.kind === 'create')!.id
  const reported = new Set(app.findings.filter((f) => !f.block && f.page === 'create').map((f) => f.field ?? f.code))
  for (const { message, code, ...at } of checkRecordLink(graph.process.workspace!, start, book, start.filter((f) => f.personal).map((f) => f.id)))
    if (!reported.has(at.field ?? code)) add('block', code, message, { page: create, ...at })
  for (const page of app.pages) if (page.audience.some((g) => !roles.includes(g)))
    add('block', 'audience-unknown', 'Trang “' + page.title + '” dành cho một nhóm không còn trong tổ chức.', { page: page.id })
  const blocked = () => findings.some((f) => f.level === 'block')
  if (blocked()) return { findings, graph, app }
  const out = graphToPackage(graph, { sources })
  const files = packageFiles(key, out)
  canvas(checkFiles(files))
  if (blocked()) return { findings, graph, app }
  try {
    validatePackage({ bpmn: out.bpmn, dmns: Object.values(out.dmns) }, sources, templates, known.plugins)
  } catch (err) {
    if (!(err instanceof HttpError)) throw err
    add('block', 'package', err.message)
    return { findings, graph, app }
  }
  return { findings, graph, app, built: { key, groups: groupsIn(graph), files } }
}

export function buildApp(draft: AppDraft, env: Env): Built {
  const { findings, built } = inspect(draft, env)
  if (!built) throw new HttpError(400, findings.find((f) => f.level === 'block')!.message)
  return built
}

export const same = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b)
// A stored draft comes back with its keys in another order.
const canonical = (v: unknown): string => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x) ?? ''

// One may hold a stand-in for the key where the other holds the released one. That is no change.
export const sameGraph = (draft: CanvasGraph, released: CanvasGraph): boolean =>
  same(rekey(draft, released.process.key, released.process.keySource), released)

// What a graph does outside its cases and the released one did not, or did to a lesser reach.
function newEffects(graph: CanvasGraph, released: CanvasGraph | null, words?: Words): Effect[] {
  // A key holds settings, and a stored graph lists those in another order.
  const id = (e: Effect) => canonical(JSON.parse(e.key))
  const known = new Set(released ? effectsOf(released).map(id) : [])
  return effectsOf(graph, words).filter((e) => !known.has(id(e)))
}

export function reviewApp(draft: AppDraft, base: AppDraft | null, env: Env): Impact {
  const { findings: all, graph, app } = inspect(draft, env)
  // Advice the active release already lives with is not an effect of this one.
  const prior = base && inspect(base, env)
  const known = new Set(prior?.findings.filter((f) => f.level === 'warning').map(canonical))
  const findings = all.filter((f) => !known.has(canonical(f)))
  const { book, sources, terms } = env
  const words: Words = { record: t(terms, 'hoSo'), source: (view) => sources?.[view]?.nhan ?? view, ...(book && { register: () => book.name }) }
  for (const e of newEffects(graph, prior && prior.graph, words)) {
    // changes() names a new register link and new starters itself.
    if (base && (e.code === 'record' || e.code === 'open-start')) continue
    findings.push({ level: 'warning', code: e.code, message: e.text, ...(e.node !== undefined && { node: e.node }) })
  }
  if (base) {
    const broken = new Set(findings.filter((f) => f.level === 'block').map((f) => f.page))
    findings.push(...changes({ ...base, graph: rekey(base.graph, graph.process.key, 'deployed') }, graph, app, env).filter((f) => f.code !== 'page-kept' || !broken.has(f.page)))
  }
  return { findings, blocked: findings.some((f) => f.level === 'block') }
}

function changes(base: AppDraft, graph: CanvasGraph, app: App, env: Env): Finding[] {
  const out: Finding[] = []
  const note = (level: Finding['level'], code: string, message: string, at: Partial<Finding> = {}) => out.push({ level, code, message, ...at })
  const [old, now] = [flowOf(base.graph), flowOf(graph)]
  const record = t(env.terms, 'hoSo')
  if (old.name !== now.name) note('automatic', 'renamed', 'Tên hiển thị đổi từ “' + old.name + '” sang “' + now.name + '”.')

  const startId = graph.nodes.find((n) => n.kind === 'start')?.id
  const pageOf = (step?: string) => app.pages.find((p) => step === undefined ? p.kind === 'create' : p.step === step)
  const labelOf = (page: ResolvedPage | undefined, field: string) => {
    const find = (blocks: ResolvedBlock[]): string | undefined => {
      for (const b of blocks) {
        const name = b.type === 'form' ? b.fields?.find((f) => f.id === field)?.name : find(b.children ?? [])
        if (name !== undefined) return name
      }
    }
    return find(page?.blocks ?? [])
  }
  function fields(before: FlowField[], after: FlowField[], node?: string, step?: string) {
    const page = pageOf(step)
    const at = (field: string) => ({ ...(page && { page: page.id }), ...(node && { node }), field })
    const place = ' ở “' + (page?.title ?? '') + '”.'
    const known = new Map(before.map((f) => [f.id, f]))
    for (const f of after) {
      const prior = known.get(f.id)
      known.delete(f.id)
      const shown = labelOf(page, f.id) ?? f.name
      if (!prior) note('automatic', 'field-new', 'Thêm mục “' + f.name + '”' + place, at(f.id))
      else {
        if (prior.name !== f.name) shown === f.name ? note('automatic', 'field-renamed', 'Mục “' + prior.name + '” đổi thành “' + f.name + '”' + place, at(f.id))
          : note('preserved', 'label-kept', 'Giữ nhãn riêng “' + shown + '” cho mục “' + f.name + '”' + place, at(f.id))
        if (prior.type !== f.type || prior.required !== f.required) note('automatic', 'field-changed', 'Mục “' + f.name + '” đổi kiểu dữ liệu hoặc yêu cầu bắt buộc' + place, at(f.id))
      }
    }
    for (const f of known.values()) note('automatic', 'field-removed', 'Bỏ mục “' + f.name + '”' + place, at(f.id))
  }
  fields(old.start.fields, now.start.fields, startId)
  const steps = new Map(old.steps.map((s) => [s.id, s]))
  for (const s of now.steps) {
    const prior = steps.get(s.id)
    steps.delete(s.id)
    const at = { page: pageOf(s.id)?.id, node: s.id }
    if (!prior) { note('automatic', 'step-new', 'Thêm bước “' + s.name + '” cùng trang của bước.', at); continue }
    if (prior.name !== s.name) note('automatic', 'step-renamed', 'Bước “' + prior.name + '” đổi thành “' + s.name + '”.', at)
    if (!same(prior.reads, s.reads)) note('warning', 'reads-changed', 'Bước “' + s.name + '” thay đổi dữ liệu được xem.', at)
    fields(prior.fields, s.fields, s.id, s.id)
  }
  for (const s of steps.values()) note('warning', 'step-removed', 'Bỏ bước “' + s.name + '” với ' + record + ' mới. ' + T(env.terms, 'hoSo') + ' đang xử lý vẫn theo bản cũ.', { node: s.id })

  const [link, next] = [base.graph.process.workspace?.record, graph.process.workspace?.record]
  if (!same(link, next)) note('warning', 'record-changed', T(env.terms, 'hoSo') + (!next ? ' mới không còn được ghi vào sổ dữ liệu.'
    : !link ? ' mới sẽ được ghi vào sổ dữ liệu' + (env.book ? ' “' + env.book.name + '”' : '') + '.' : ' mới đổi cách ghi vào sổ dữ liệu.'), { page: pageOf()?.id })

  // A changed page is worth a line. A customized page the workflow did not touch is not.
  const before = new Map(resolveApp(old, base.graph.process.workspace).pages.map((p) => [p.id, p]))
  for (const p of app.pages) {
    const prior = before.get(p.id)
    if (p.generated && prior && !prior.generated) note('automatic', 'page-reset', 'Trang “' + p.title + '” trở lại nội dung theo quy trình.', { page: p.id })
    else if (!p.generated && !same(prior, p)) note('preserved', 'page-kept', 'Trang “' + p.title + '” dùng cách trình bày đã chỉnh.', { page: p.id })
  }

  const names = new Map((env.roleList ?? []).map((r) => [r.ma, r.ten]))
  // By what a page is for: it may take an id of its own the first time it is changed.
  const seen = new Map([...before.values()].map((p) => [slot(p), p.audience]))
  const viewers = (groups: string[]) => (groups.length ? groups.map((g) => names.get(g) || g).join(', ') : 'mọi người mở được ứng dụng')
  for (const p of app.pages) {
    const was = seen.get(slot(p))
    if (was && !same([...was].sort(), [...p.audience].sort()))
      note('warning', 'audience-changed', 'Nhóm thấy trang “' + p.title + '” đổi từ “' + viewers(was) + '” sang “' + viewers(p.audience) + '”.', { page: p.id })
  }
  const list = (h: Handler | undefined) => h?.groupFrom ? 'nhóm lấy theo dữ liệu' : h?.groups ? h.groups.map((g) => names.get(g) || g).join(', ') : 'mọi người'
  const moved = (code: string, what: string, a: Handler, b: Handler, node?: string) => {
    const key = (h: Handler) => h.groupFrom ? { from: h.groupFrom } : h.groups && [...h.groups].sort()
    if (!same(key(a), key(b))) note('warning', code, what + ' đổi từ “' + list(a) + '” sang “' + list(b) + '” với ' + record + ' mới.', { ...(node && { node }) })
  }
  const fixed = (groups: string[] | null) => ({ groups, groupFrom: null })
  moved('group-managers', 'Nhóm quản lý', fixed(base.graph.process.managers), fixed(graph.process.managers))
  moved('group-starters', 'Nhóm được tạo ' + record, fixed(base.graph.process.starters), fixed(graph.process.starters))
  const was = new Map(handlers(base.graph).map((h) => [h.node, h]))
  for (const h of handlers(graph)) if (was.has(h.node)) moved('group-step', 'Nhóm xử lý “' + h.name + '”', was.get(h.node)!, h, h.node)
  // Whoever is told of a result reads what was sent (D62).
  const toldBy = (g: CanvasGraph) => new Map(g.nodes.flatMap((n) => n.kind === 'end' ? [[n.id, n.props.tell ?? []] as const] : []))
  const [priorTold, told] = [toldBy(base.graph), toldBy(graph)]
  const groupList = (groups: string[]) => (groups.length ? 'báo cho ' + groups.map((g) => names.get(g) || g).join(', ') : 'không báo cho nhóm nào')
  for (const n of graph.nodes) if (n.kind === 'end') {
    const [a, b] = [priorTold.get(n.id) ?? [], told.get(n.id)!]
    if (!same([...a].sort(), [...b].sort())) note('warning', 'group-told', 'Khi kết quả là “' + n.name + '”: ' + groupList(b) + (a.length ? ', trước đây ' + groupList(a) : '') + '.', { node: n.id })
  }
  return out
}

// The pages of a draft with the register link of the active release: where cases are written is not presentation.
function presentation(workspace: Workspace | undefined, record: RecordLink | undefined): Workspace | undefined {
  if (!workspace) return workspace
  const { record: _, ...pages } = workspace
  if (!record) return pages
  return { ...pages, record, registers: pages.registers.includes(record.register) ? pages.registers : [...pages.registers, record.register] }
}

export function selectApp(input: unknown, active: AppDraft | null, scope: unknown = 'all'): { source: AppDraft; scope: Scope } {
  const draft = input as AppDraft
  const graph = active ? rekey(draft.graph, active.graph.process.key, active.graph.process.keySource) : draft.graph
  const pages = active && { ...active, graph: { ...active.graph, process: { ...active.graph.process, workspace: presentation(graph.process.workspace, active.graph.process.workspace?.record) } } }
  // The administrator still confirms the explicit scope returned by impact.
  if (scope === 'auto') scope = pages && !sameGraph(draft.graph, active.graph) && same(graph, pages.graph) ? 'page' : 'all'
  if (scope === 'all') return { source: draft, scope }
  if (scope !== 'page') throw new HttpError(400, 'Chọn lại phạm vi.')
  if (!pages) throw new HttpError(400, 'Cần đưa ứng dụng vào sử dụng trước khi cập nhật riêng trang.')
  return { source: pages, scope }
}

export function appGroups(graph: CanvasGraph) {
  return { managers: graph.process.managers, starters: graph.process.starters,
    steps: handlers(graph).map(({ node, name, groups, groupFrom }) => ({ node, name, groups, groupFrom })) }
}
export const describeApp = ({ revision, scope, source }: { revision: number; scope: string; source: AppDraft }) => ({
  revision, scope, name: source.graph.process.name, version: source.version,
  steps: flowOf(source.graph).steps.map((s) => s.name),
  pages: (source.graph.process.workspace?.pages ?? []).map((p) => p.title),
  groups: appGroups(source.graph),
})

export const changesOf = (before: AppDraft, after: AppDraft, { sources, roleList, terms }: Env): SentenceChange[] =>
  changedSentences(before.graph, after.graph, { sources: sources ?? {}, roles: roleList ?? null, words: wordsFrom(terms) })

// Beside each release: what it changed, without the words of the organization (names of steps are enough here).
export function differsOf(before: AppDraft | null, after: AppDraft): string[] | null {
  if (!before) return null
  const steps = changedSentences(before.graph, after.graph, { sources: {}, roles: null, words: wordsFrom() })
    .map((c) => `${c.before === null ? 'thêm' : c.after === null ? 'bỏ' : 'đổi'} “${c.name}”`)
  const { name: was, workspace: old, managers: held } = before.graph.process, { name, workspace, managers } = after.graph.process
  const out = [...(was !== name ? ['đổi tên'] : []), ...steps, ...(same(old, workspace) ? [] : ['đổi giao diện']), ...(same(held, managers) ? [] : ['đổi nhóm quản lý'])]
  return out.length || same(before.graph, after.graph) ? out : ['đổi thiết lập']
}

// Steps are matched by ID. Never guess a replacement by name.
export function compareApp(before: AppDraft, after: AppDraft, tasks: string[]): MigrationPreview {
  const counts = new Map<string, number>()
  for (const step of tasks) counts.set(step, (counts.get(step) ?? 0) + 1)
  const contracts = (graph: CanvasGraph) => {
    const groups = new Map(handlers(graph).map((h) => [h.node, h.groupFrom ? { from: h.groupFrom } : [...h.groups ?? []].sort()]))
    return new Map(flowOf(graph).steps.map((s) => [s.id, { ...s, group: groups.get(s.id) ?? null,
      inputs: s.fields.map(({ id, type, required }) => ({ id, type, required })).sort((a, b) => (a.id < b.id ? -1 : 1)) }]))
  }
  const [old, now] = [contracts(before.graph), contracts(after.graph)]
  const rows = [...counts].map(([step, count]) => {
    const [from, to] = [old.get(step), now.get(step)]
    const reason = !from || !to || from.kind !== to.kind ? 'Không có bước tương ứng'
      : !same(from.group, to.group) ? 'Thay đổi nhóm xử lý'
      : !same(from.inputs, to.inputs) ? 'Thay đổi dữ liệu cần nhập'
      : !same(from.reads, to.reads) ? 'Thay đổi dữ liệu được xem'
      : null
    return { name: from?.name ?? 'Bước không xác định', target: to?.name, count, reason, fields: from?.fields.map((f) => f.id) ?? [] }
  })
  return { total: tasks.length, blocked: rows.some((r) => r.reason), rows }
}
