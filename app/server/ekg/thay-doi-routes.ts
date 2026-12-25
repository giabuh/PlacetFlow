// SPDX-License-Identifier: Apache-2.0
// Process change impact and actual paths (spec 6, C3): reads Flowable, PostgREST and the canvas pure modules, and joins them
// with the diff (thay-doi.ts) and the path counter (duong-di.ts). Nothing is stored. Every read runs as the service after
// the caller's role has been checked.
import type { FastifyInstance } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser, gw as platformGw } from '../infra/platform.ts'
import type { TermKey } from '../org/types.ts'
import type { CanvasGraph, CanvasSources } from '../canvas/types.ts'
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { requireAdmin, BODY_LIMIT } from '../builder/routes.ts'
import { manages, ADMIN_ROLE } from '../workflow/ownership.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { managersOf } from '../workflow/definitions.ts'
import { UNDONE } from '../requests/access.ts'
import { processName } from '../workflow/forms.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import { parseXml } from '../workflow/bpmn.ts'
import { checkGraphShape } from '../canvas/check.ts'
import { prepareGraph } from '../canvas/model.ts'
import { graphToPackage, meaningOf, packageToGraph } from '../canvas/codec.ts'
import { changedSentences, ruleSentences, whoOf, type SentenceCtx } from '../canvas/sentences.ts'
import { sentenceWords } from '../canvas/words.ts'
import { availableTemplates } from '../workflow/templates.ts'
import type { GwCall } from '../workflow/types.ts'
import { loadSources } from '../sources/lookup.ts'
import { processOf } from './sources.ts'
import { dmnXml } from './dmn-cache.ts'
import { expenseConfig, requestFacts } from './expense.ts'
import { shapeOf, stepEdges, diffShapes, clauseEffects } from './thay-doi.ts'
import { pathsOf, type PathCase } from './duong-di.ts'
import { isLimited, latestDefinitions } from './hop-den-routes.ts'
import type {
  FlowableHistoricInstance,
  FlowableTask,
  PathsResult,
  ProcessDef,
  ProcessInfo,
  ProcessShape,
  QuyCheLienKetRow,
  QuyCheRow,
  RuleRowView,
  StepDiffItem,
  StepPick,
  ThayDoiDuongDiResponse,
  ThayDoiImpactResponse,
  ThayDoiListResponse,
  ThayDoiSideView,
  ThayDoiVersionLabel,
  UnitRow,
  UsuallySlow,
} from './types.ts'

const enc = encodeURIComponent
const ROLE = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
const BAD = 'Thiếu hoặc sai thông tin'
const NO_VERSION = 'Không tìm thấy phiên bản này'
const ONE_VERSION = 'Chỉ có một phiên bản, chưa có gì để so'
const UNREADABLE = 'Bản nháp không đọc được'
const INCOMPLETE = 'Bản nháp chưa hoàn chỉnh, hãy mở bản nháp để sửa các điểm được báo'
const DOWN = 'Chưa đọc được dữ liệu thay đổi, hãy thử lại sau'
const PAGE = 1000
const MAX_PAGES = 10
const VERSION = /^[1-9]\d{0,5}$/
const toVersion = (v: unknown): number | null => (VERSION.test(String(v)) ? Number(v) : null)

type SidePackage = {
  bpmn: string
  dmns: Array<{ xml: string }>
  name: string
  graph?: CanvasGraph // the draft itself, when that is what is compared
}

export function thayDoiRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, rawXml, w: word, W: Word }: {
  gw: typeof platformGw
  bffToken: () => Promise<string>
  rawXml: (svc: string, id: string) => Promise<string>
  w: (key: TermKey) => Promise<string>
  W: (key: TermKey) => Promise<string>
} = ctx
const isLeader = (u: AuthUser): boolean => u.roles.includes('ban-giam-doc')
const gate = (u: AuthUser): void => { if (!u.roles.includes(ADMIN_ROLE) && !isLeader(u)) throw new HttpError(403, ROLE) }

const versionsOf = async (svc: string, key: string): Promise<ProcessDef[]> => (await gw<{ data: ProcessDef[] }>(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100&sort=version&order=desc`)).data
  .sort((a, b) => b.version - a.version)

// The process the viewer may use: its versions (newest first) and the one in use read, which for a released application may be older.
async function open(svc: string, user: AuthUser, key: string, always = false): Promise<{
  versions: ProcessDef[]
  latest: ProcessInfo
  head: { def: ProcessDef; bpmn: string }
}> {
  const versions = isSystemProcess(key) ? [] : await versionsOf(svc, key)
  const [current] = await definitionsInUse(gw, svc, versions.slice(0, 1), ctx.log)
  if (!current) throw new HttpError(404, `Không tìm thấy ${await word('quyTrinh')} này`)
  const xml = await rawXml(svc, current.id)
  if ((always || !isLeader(user)) && !manages(user.roles, managersOf(parseXml(current.managedBy ? await rawXml(svc, current.managedBy) : xml)))) throw new HttpError(403, `${await Word('quyTrinh')} này do nhóm khác quản lý`)
  return { versions, latest: processOf(current, xml), head: { def: current, bpmn: xml } }
}

// One deployed version as bpmn + decision tables; a table that is not deployed any more is left out.
async function readVersion(svc: string, key: string, v: number, { head, noDmn = false }: { head: { def: ProcessDef; bpmn: string }; noDmn?: boolean }): Promise<SidePackage & { def: ProcessDef }> {
  let { def, bpmn } = head.def.version === v ? head : {} as { def?: ProcessDef; bpmn?: string }
  if (!def) {
    def = (await gw<{ data?: ProcessDef[] }>(svc, `/workflow/repository/process-definitions?key=${enc(key)}&version=${v}`)).data?.[0]
    if (!def) throw new HttpError(404, NO_VERSION)
    bpmn = await rawXml(svc, def.id)
  }
  const dmns = noDmn ? [] : ((await Promise.all(processOf(def, bpmn!).rules.map((k) => dmnXml(gw, svc, k) as Promise<string | null>))).filter(Boolean) as string[]).map((xml) => ({ xml }))
  return { def, bpmn, dmns, name: def.name || key } as SidePackage & { def: ProcessDef }
}

const shapeFrom = (key: string, side: SidePackage): ProcessShape => shapeOf({ key, name: side.name, bpmn: side.bpmn, dmns: side.dmns })
const meaning = (side: SidePackage): string | null => { try { return JSON.stringify(meaningOf({ bpmn: side.bpmn, dmns: side.dmns.map((d) => d.xml) })) } catch { return null } }

// The two sides in sentences, and the changed rows of the rule tables by the names people gave them. A side that is no drawing gives none.
function inWords(before: SidePackage, after: SidePackage, sources: CanvasSources, words: SentenceCtx) {
  try {
    const read = (s: SidePackage) => s.graph ?? packageToGraph({ bpmn: s.bpmn, dmns: s.dmns.map(({ xml }, i) => ({ name: `bang-${i}.dmn`, xml })) }, { sources, templates: availableTemplates() }).graph
    const [b, a] = [read(before), read(after)]
    if (b.viewOnly || a.viewOnly) return null
    const rows = (g: CanvasGraph) => new Map(g.tables.flatMap((x) => [...ruleSentences(g, x, words)].map(([id, text]) => [`${x.key}#${id}`, text] as const)))
    // Who a step waits for when the group comes from the data, by the variable its definition names.
    const who = new Map([b, a].flatMap((g) => g.nodes.flatMap((n) => ((n.kind === 'approval' || n.kind === 'staff') && n.props.groupFrom ? [[n.props.groupFrom, whoOf(n, g, words)] as const] : []))))
    return { cau: changedSentences(b, a, words), truoc: rows(b), sau: rows(a), who }
  } catch { return null }
}

const labels = (roles: Array<{ ma: string; ten: string }>, who?: Map<string, string>) => {
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return (code: string): { ma: string; ten: string } => {
    const m = /^\$\{(.+)\}$/.exec(code)
    return { ma: code, ten: m ? (m[1] === 'initiator' ? 'Người gửi' : who?.get(m[1]) ?? `Theo dữ liệu: ${m[1]}`) : names.get(code) ?? code }
  }
}

const sideView = (shape: ProcessShape, label: (code: string) => { ma: string; ten: string }) => {
  const names = new Map<string, string>([['bat-dau', 'Bắt đầu'], ['ket-thuc', 'Kết thúc'], ...shape.steps.map((s) => [s.id, s.ten] as [string, string])])
  return (s: StepPick | null): ThayDoiSideView | null => s && { ten: s.ten, nhom: s.nhom.map(label), tiepTheo: s.tiepTheo.map((id) => ({ id, ten: names.get(id) ?? id })) }
}

async function clausesOf(svc: string, links: QuyCheLienKetRow[]): Promise<Record<string, { ten: string; tieuDe: string; bam: string }>> {
  if (!links.length) return {}
  const policies = new Map((await gw<QuyCheRow[]>(svc, '/data/quy_che?select=ma,ten,phien_ban')).map((r) => [r.ma, r]))
  const out: Record<string, { ten: string; tieuDe: string; bam: string }> = {}
  await Promise.all([...new Set(links.map((l) => l.ma))].filter((ma) => policies.has(ma)).map(async (ma) => {
    const p = policies.get(ma)!
    for (const d of await gw<Array<{ ref: string; tieu_de: string; bam: string }>>(svc, `/data/quy_che_dieu?select=ref,tieu_de,bam&ma=eq.${enc(ma)}&phien_ban=eq.${p.phien_ban}`)) out[`${ma}#${d.ref}`] = { ten: p.ten, tieuDe: d.tieu_de, bam: d.bam }
  }))
  return out
}

// Open work of the process: counts only, never titles or requesters.
async function openWork(svc: string, key: string, latest: ProcessInfo, buoc: StepDiffItem[]): Promise<{
  dangChay: ThayDoiImpactResponse['dangChay']
  donVi: ThayDoiImpactResponse['donVi']
  waiting: Map<string, number>
  limited: boolean
}> {
  const [hist, tasks] = await Promise.all([
    gw<{ data: FlowableHistoricInstance[]; total?: number }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processDefinitionKey: key, finished: false, includeProcessVariables: true, size: PAGE } }),
    gw<{ data: FlowableTask[]; total?: number }>(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, size: PAGE } }),
  ])
  const limited: boolean = isLimited(hist, PAGE) || isLimited(tasks, PAGE)
  const changed = new Set(buoc.filter((b) => b.trangThai === 'bo' || b.trangThai === 'doi').map((b) => b.id))
  const atChanged = new Set(tasks.data.filter((x) => changed.has(x.taskDefinitionKey)).map((x) => x.processInstanceId))
  const waiting = new Map<string, number>()
  for (const x of tasks.data) waiting.set(x.taskDefinitionKey, (waiting.get(x.taskDefinitionKey) ?? 0) + 1)
  const byVersion = new Map<number, number>()
  for (const h of hist.data.filter((x) => String(x.processDefinitionId).includes(':'))) { const v = Number(String(h.processDefinitionId).split(':')[1]); byVersion.set(v, (byVersion.get(v) ?? 0) + 1) }
  const dangChay = { tong: hist.data.length, theoPhienBan: [...byVersion].map(([phienBan, so]) => ({ phienBan, so })).sort((a, b) => b.phienBan - a.phienBan),
    taiBuocDoi: hist.data.filter((h) => atChanged.has(h.id)).length }
  let donVi: ThayDoiImpactResponse['donVi'] = null
  if (expenseConfig(latest.objects)) {
    const names = new Map((await gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten')).map((u) => [u.ma_dv, u.ten]))
    const units = new Map<string, { ma: string; ten: string; so: number; taiBuocDoi: number }>()
    for (const h of hist.data) {
      const vars = Object.fromEntries((h.variables ?? []).map((v) => [v.name, v.value]))
      const unit = (requestFacts({ pid: h.id, processKey: key, vars, startedAt: h.startTime }) as { unit?: string } | null)?.unit
      if (!unit) continue
      const u = units.get(unit) ?? { ma: unit, ten: names.get(unit) ?? unit, so: 0, taiBuocDoi: 0 }
      u.so++
      if (atChanged.has(h.id)) u.taiBuocDoi++
      units.set(unit, u)
    }
    donVi = [...units.values()].sort((a, b) => b.so - a.so || (a.ma < b.ma ? -1 : 1))
  }
  return { dangChay, donVi, waiting, limited }
}

// before / after: { bpmn, dmns, name }. truoc / sau: the labels the answer carries.
async function impact(svc: string, key: string, latest: ProcessInfo, before: SidePackage, after: SidePackage, truoc: ThayDoiVersionLabel, sau: ThayDoiVersionLabel): Promise<ThayDoiImpactResponse> {
  const [shapeB, shapeA] = [shapeFrom(key, before), shapeFrom(key, after)]
  const diff = diffShapes(shapeB, shapeA)
  const [roles, links] = await Promise.all([gw<Array<{ ma: string; ten: string }>>(svc, '/data/vai_tro?select=ma,ten'),
    gw<QuyCheLienKetRow[]>(svc, `/data/quy_che_lien_ket?select=*&trang_thai=eq.dong-y&quy_trinh=eq.${enc(key)}`)])
  const [clauses, work] = await Promise.all([clausesOf(svc, links), openWork(svc, key, latest, diff.buoc)])
  const words = await sentenceWords(gw as unknown as GwCall, svc, ctx.log)
  const said = words && inWords(before, after, words.sources as unknown as CanvasSources, words)
  const label = labels(roles, said?.who), [viewB, viewA] = [sideView(shapeB, label), sideView(shapeA, label)]
  const buoc = diff.buoc.map((b) => ({ id: b.id, trangThai: b.trangThai, doi: b.doi, ten: b.sau?.ten ?? b.truoc!.ten,
    truoc: b.truoc && viewB(b.truoc), sau: b.sau && viewA(b.sau), dangCho: work.waiting.get(b.id) ?? 0 }))
  const named = (rows: Map<string, string> | undefined, table: string, r: RuleRowView | null) => r && { ...r, text: rows?.get(`${table}#${r.id.slice(r.id.lastIndexOf('#') + 1)}`) ?? r.text }
  const luat = diff.luat.map((x) => ({ ...x, dong: x.dong.map((d) => ({ ...d, truoc: named(said?.truoc, x.key, d.truoc), sau: named(said?.sau, x.key, d.sau) })) }))
  const [mB, mA] = [meaning(before), meaning(after)]
  const noChange = diff.buoc.every((b) => b.trangThai === 'giu') && !diff.luat.length
  return { key, name: after.name, truoc, sau, buoc, luat, cau: said?.cau ?? null, thayDoiKhac: mB === null || mA === null ? null : noChange && mB !== mA,
    dangChay: work.dangChay, donVi: work.donVi,
    quyChe: clauseEffects({ links, clauses, before: shapeB.candidates, after: shapeA.candidates, diff }), limited: work.limited }
}

app.get('/api/thay-doi', async (req): Promise<ThayDoiListResponse> => orDown(DOWN, async () => {
  gate(req.user)
  const svc = await bffToken()
  const defs = await latestDefinitions(gw, svc) as ProcessDef[]
  const mine = (await Promise.all(defs.map(async (d) => isLeader(req.user) || manages(req.user.roles, managersOf(parseXml(await rawXml(svc, managersFrom(d))))) ? d : null))).filter(Boolean) as ProcessDef[]
  return { processes: await Promise.all(mine.map(async (d) => {
    const [versions, running] = await Promise.all([versionsOf(svc, d.key), gw<{ total?: number }>(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`)])
    return { key: d.key, name: d.name || d.key, phienBan: d.version, phienBanCu: versions.map((v) => v.version).filter((v) => v < d.version), dangChay: running.total ?? 0 }
  })) }
}) as Promise<ThayDoiListResponse>)

app.get('/api/thay-doi/:key', async (req): Promise<ThayDoiImpactResponse> => orDown(DOWN, async () => {
  gate(req.user)
  const { tu, den } = req.query as { tu?: unknown; den?: unknown }
  const [from, to] = [tu === undefined ? null : toVersion(tu), den === undefined ? null : toVersion(den)]
  if ((tu !== undefined && from === null) || (den !== undefined && to === null) || (from !== null && to !== null && from >= to)) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const { versions, latest, head } = await open(svc, req.user, (req.params as { key: string }).key)
  const after = to ?? head.def.version
  const before = from ?? versions.map((v) => v.version).find((v) => v < after)
  if (from !== null && from >= after) throw new HttpError(400, BAD)
  if (before === undefined) throw new HttpError(400, ONE_VERSION)
  const [b, a] = [await readVersion(svc, (req.params as { key: string }).key, before, { head }), await readVersion(svc, (req.params as { key: string }).key, after, { head })]
  return impact(svc, (req.params as { key: string }).key, latest, b, a, { loai: 'phien-ban', phienBan: before }, { loai: 'phien-ban', phienBan: after })
}) as Promise<ThayDoiImpactResponse>)

app.post('/api/thay-doi/:key/nhap', { bodyLimit: BODY_LIMIT }, async (req): Promise<ThayDoiImpactResponse> => orDown(DOWN, async () => {
  gate(req.user)
  requireAdmin(req.user)
  const { graph, baseVersion } = (req.body as { graph?: CanvasGraph; baseVersion?: unknown } | null | undefined) ?? {}
  if (!Number.isSafeInteger(baseVersion) || (baseVersion as number) < 1) throw new HttpError(400, BAD)
  if (!checkGraphShape(graph).ok) throw new HttpError(400, UNREADABLE)
  const svc = await bffToken()
  const key = (req.params as { key: string }).key
  const { versions, latest, head } = await open(svc, req.user, key, true)
  if (!versions.some((v) => v.version === baseVersion)) throw new HttpError(404, NO_VERSION)
  // The draft replaces the version in use when deployed, so it is compared with that one; baseVersion only tells it is stale.
  const base = await readVersion(svc, key, head.def.version, { head })
  const sources = await loadSources(gw, svc) as unknown as CanvasSources
  let prepared: CanvasGraph
  try { prepared = prepareGraph({ ...graph!, process: { ...graph!.process, keySource: 'deployed' } }, { sources }) as CanvasGraph } catch { throw new HttpError(400, INCOMPLETE) }
  if (prepared.process.key !== key) throw new HttpError(400, BAD)
  let pkg: { bpmn: string; dmns: Record<string, string> }
  try { pkg = graphToPackage(prepared, { sources }) as { bpmn: string; dmns: Record<string, string> } } catch { throw new HttpError(400, INCOMPLETE) }
  const draft = { bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns).map((xml) => ({ xml })), name: prepared.process.name || key, graph: prepared }
  return impact(svc, key, latest, base, draft, { loai: 'phien-ban', phienBan: head.def.version }, { loai: 'nhap', baseVersion, cu: (baseVersion as number) < head.def.version } as ThayDoiVersionLabel)
}) as Promise<ThayDoiImpactResponse>)

// How every case of one version stands, a page at a time.
async function casesOf(svc: string, def: ProcessDef): Promise<PathCase[]> {
  const found: PathCase[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await gw<{ data: PathCase[] }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processDefinitionId: def.id, sort: 'processInstanceId', order: 'asc', start: page * PAGE, size: PAGE } })
    found.push(...data)
    if (data.length < PAGE) break
  }
  return found
}
// The paths taken in one version and the time each step took. A case undone because sending it failed was never sent: it is in no figure.
async function takenIn(svc: string, { def, bpmn, name }: Pick<SidePackage, 'bpmn' | 'name'> & { def: ProcessDef }): Promise<{ paths: PathsResult; limited: boolean }> {
  const cases = await casesOf(svc, def)
  const activities: Array<{ id?: string; processInstanceId?: string | null; activityId?: string | null; activityType?: string | null; startTime?: string | null; endTime?: string | null }> = []
  const seen = new Set<string>()
  let limited = false
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = (await gw<{ data?: typeof activities }>(svc, `/workflow/history/historic-activity-instances?processDefinitionId=${enc(def.id)}&sort=activityInstanceId&order=asc&start=${page * PAGE}&size=${PAGE}`)).data ?? []
    // Sorted on the primary key so page edges are stable; a row inserted mid-read can still repeat, so dedupe by id.
    for (const r of rows) if (r.id === undefined || !seen.has(r.id)) { seen.add(r.id!); activities.push(r) }
    if (rows.length < PAGE) break
    limited = page === MAX_PAGES - 1
  }
  const steps = shapeOf({ key: def.key, name, bpmn }).steps.map((s) => ({ id: s.id, ten: s.ten }))
  const undone = new Set(cases.filter((c) => c.deleteReason === UNDONE).map((c) => c.id))
  return { paths: pathsOf({ activities: activities.filter((a) => !undone.has(a.processInstanceId!)), steps, designed: stepEdges(bpmn), cases }), limited }
}

// Where each process is usually slow: the step with the longest average in the version in use, the slowest process first. The
// same people, versions and averages as the page the line leads to (duong-di below).
app.get('/api/progress/thuong-cham', async (req): Promise<UsuallySlow[]> => orDown(DOWN, async () => {
  gate(req.user)
  const svc = await bffToken()
  const found = await Promise.all((await latestDefinitions(gw, svc) as ProcessDef[]).map(async (def): Promise<UsuallySlow[]> => {
    const bpmn = await rawXml(svc, def.id), name = processName(def)!
    if (!isLeader(req.user) && !manages(req.user.roles, managersOf(parseXml(def.managedBy ? await rawXml(svc, managersFrom(def)) : bpmn)))) return []
    const { paths } = await takenIn(svc, { def, bpmn, name })
    const [slow, next] = paths.thoiGian.filter((x) => x.gioTrungBinh !== null).sort((a, b) => b.gioTrungBinh! - a.gioTrungBinh!)
    return slow ? [{ key: def.key, process: name, step: slow.buoc, name: slow.ten, hours: slow.gioTrungBinh!, done: slow.so, next: next?.gioTrungBinh ?? null }] : []
  }))
  return found.flat().sort((a, b) => b.hours - a.hours)
}) as Promise<UsuallySlow[]>)

app.get('/api/thay-doi/:key/duong-di', async (req): Promise<ThayDoiDuongDiResponse> => orDown(DOWN, async () => {
  gate(req.user)
  const v = (req.query as { phienBan?: unknown }).phienBan === undefined ? null : toVersion((req.query as { phienBan?: unknown }).phienBan)
  if ((req.query as { phienBan?: unknown }).phienBan !== undefined && v === null) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const key = (req.params as { key: string }).key
  const { head } = await open(svc, req.user, key)
  const side = await readVersion(svc, key, v ?? head.def.version, { head, noDmn: true })
  const { paths, limited } = await takenIn(svc, side)
  return { key, name: side.name, phienBan: side.def.version, ...paths, limited }
}) as Promise<ThayDoiDuongDiResponse>)
}
