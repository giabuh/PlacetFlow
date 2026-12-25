// SPDX-License-Identifier: Apache-2.0
// The routes of spec 2 (C8): the integration map for whoever answers for the organization's data, the registration of
// department sources for the system administrator (and the CSV links that become sources, nguon-ngoai.ts), and the proposal
// behind a confirmation task for whoever may handle it.
// Proposals and links are service-only: every read here uses the BFF's token after the caller's role is checked.
import type { FastifyInstance } from 'fastify'
import type { AiRateLimit, Ctx } from '../index.ts'
import type { AuthUser, gw as platformGw } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { screenUpload } from '../infra/scan.ts'
import { isSystemAdmin } from '../system/status.ts'
import { ADMIN_ROLE } from '../workflow/ownership.ts'
import { isSystemProcess, LIEN_THONG } from '../workflow/system.ts'
import { CONCEPTS, CONCEPT_LABEL, CONTACT, KIND_LABEL, parseConcept } from './concepts.ts'
import { columnsOf, shapesOf } from './mapping.ts'
import type { createMapper } from './mapping.ts'
import { kiemTep, motLoi } from './nguon-tep.ts'
import { LIMITS, parseCsv } from './nguon-ngoai.ts'
import type { createNguonNgoai } from './nguon-ngoai.ts'
import { viewerOf } from './ban-tin.ts'
import { ADMIN_UNIT } from './quality.ts'
import { maPhieu, mucOf, quaHan } from './phieu.ts'
import type { PhieuService } from './phieu.ts'
import type { LienThongService } from './lien-thong.ts'
import type { createSync } from './sync.ts'
import { latestDefinitions } from './hop-den-routes.ts'
import { processOf } from './sources.ts'
import { khaiNiemOf, soSanhNganSach } from './tu-dien.ts'
import type {
  AdminLienThongNguonResponse,
  BffTokenFn,
  CatalogColumn,
  CatalogColumnDef,
  CatalogSourceRow,
  ConceptKind,
  CsvAddResponse,
  CsvRefreshResponse,
  DeleteNguonResponse,
  FlowableTask,
  LienThongBanDoResponse,
  LienThongCuaToiResponse,
  LienThongPhieuResponse,
  LienThongQuyenResponse,
  MappingGoiYResponse,
  PatchNguonGocResponse,
  ProcessDef,
  RegisterNguonResponse,
  TepGoiYResponse,
  RegistryEntry,
  SetApNgayResponse,
  SetDichResponse,
  SetPhuTrachResponse,
  SourceWay,
  TaskLienThongResponse,
  TepDuLieuResponse,
  TepPreviewResponse,
  TepUploadResponse,
  UnitRow,
} from './types.ts'

const enc = encodeURIComponent
// A department view of the catalog: also the path of /data/<view>, so nothing else gets through.
const VIEW = /^[a-z][a-z0-9_]*$/
const NOT_ADMIN = 'Chỉ quản trị hệ thống được dùng chức năng này'
// Every head opens the map, so an open item there shows no record value (a vendor name another department typed).
const MAP_TITLE: Record<string, string> = { gop: 'Xác nhận nhà cung cấp', 'xung-dot': 'Dữ liệu lệch' }

export const canViewMap = (roles: string[], units: UnitRow[]): boolean => isSystemAdmin(roles) || roles.includes(ADMIN_ROLE) || roles.includes('ban-giam-doc')
  || units.some((u) => u.nhom_truong && roles.includes(u.nhom_truong))

export type CheckEntryBody = {
  thuc_the?: unknown
  khoa?: unknown
  khai_niem?: Record<string, unknown> | null
  goc?: unknown
  don_vi?: unknown
}

// A registration as the administrator sent it, against the view's catalog row and the units (spec 2, C3).
export function checkEntry(body: CheckEntryBody | null | undefined, { source, units }: { source: Pick<CatalogSourceRow, 'cot'>; units: UnitRow[] }): {
  thuc_the: ConceptKind
  khoa: string
  khai_niem: Record<string, string>
  goc: string[]
  unit: UnitRow
} {
  const kind = body?.thuc_the as ConceptKind
  if (!Object.hasOwn(CONCEPTS, kind)) throw new HttpError(400, 'Hãy chọn mỗi dòng của dữ liệu là gì')
  const columns = columnsOf(source.cot).map((c) => c.name)
  if (!columns.includes(body!.khoa as string)) throw new HttpError(400, 'Cột để nhận ra từng dòng phải là một cột của dữ liệu')
  const khai_niem: Record<string, string> = {}
  for (const [column, value] of Object.entries(body!.khai_niem ?? {})) {
    if (!value) continue
    if (typeof value !== 'string') throw new HttpError(400, `Nghĩa của cột "${column}" không hợp lệ`)
    if (!columns.includes(column)) throw new HttpError(400, `Nguồn không có cột "${column}"`)
    const c = parseConcept(value)
    if (c?.kind !== kind) throw new HttpError(400, `Nghĩa của cột "${column}" không thuộc loại ${(KIND_LABEL as Record<string, string>)[kind]}`)
    if (Object.values(khai_niem).includes(value)) throw new HttpError(400, `"${(CONCEPT_LABEL as Record<string, string>)[c.concept]}" được gán cho hai cột`)
    khai_niem[column] = value
  }
  // The key's value is the record's label, shown whole on the graph and to the LLM; a contact value may only show its last 3 characters.
  if (CONTACT.includes(parseConcept(khai_niem[body!.khoa as string])?.concept!)) throw new HttpError(400, 'Cột để nhận ra từng dòng không được là số điện thoại, email hay số tài khoản')
  const goc = [...new Set(Array.isArray(body!.goc) ? body!.goc as string[] : [])]
  if (!goc.every((g) => Object.values(khai_niem).includes(g))) throw new HttpError(400, 'Giá trị gốc phải là nghĩa đã gán cho một cột')
  const unit = units.find((u) => u.ma_dv === body!.don_vi)
  if (!unit?.nhom_truong) throw new HttpError(400, 'Hãy chọn nơi sở hữu nguồn có trưởng để xác nhận')
  return { thuc_the: kind, khoa: body!.khoa as string, khai_niem, goc, unit }
}

// What a column may mean, by kind, as the registration form lists it.
const conceptList = (): Record<string, { label: string; concepts: Array<{ value: string; label: string }> }> => Object.fromEntries(Object.entries(CONCEPTS).map(([kind, list]) => [kind,
  { label: (KIND_LABEL as Record<string, string>)[kind], concepts: list.map((c) => ({ value: `${kind}.${c}`, label: (CONCEPT_LABEL as Record<string, string>)[c] })) }]))

export function lienThongRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, allowedTask, lienThong, phieu, nguonNgoai, mapper, aiLimit, ekgSync }: {
  gw: typeof platformGw
  bffToken: BffTokenFn
  allowedTask: (svc: string, user: AuthUser, id: string) => Promise<unknown>
  lienThong: LienThongService
  phieu: PhieuService
  nguonNgoai: ReturnType<typeof createNguonNgoai>
  mapper: ReturnType<typeof createMapper>
  aiLimit: AiRateLimit
  ekgSync: ReturnType<typeof createSync>
} = ctx

const unitsOf = (svc: string): Promise<UnitRow[]> => gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
const requireSystemAdmin = (user: AuthUser): void => { if (!isSystemAdmin(user.roles)) throw new HttpError(403, NOT_ADMIN) }
async function catalogRow(svc: string, view: unknown): Promise<CatalogSourceRow> {
  if (!VIEW.test(String(view ?? '')) || (view as string).startsWith('ekg_')) throw new HttpError(400, 'Tên nguồn không hợp lệ')
  const [row] = await gw<CatalogSourceRow[]>(svc, `/data/nguon_du_lieu?view=eq.${enc(view as string)}&select=view,nhan,phong_ban,cot,ca_nhan`)
  if (!row) throw new HttpError(404, 'Nguồn này không có trong danh mục dữ liệu')
  return row
}
const sample = (svc: string, view: string): Promise<Array<Record<string, unknown>>> => gw<Array<Record<string, unknown>>>(svc, `/data/${view}?limit=50`)
// A file source's owning unit (null for any other view): its head registers it as the administrator does.
async function fileUnit(svc: string, view: unknown): Promise<string | null> {
  if (!/^ngoai_[a-z][a-z0-9_]{0,39}$/.test(String(view ?? ''))) return null
  const [f] = await gw<Array<{ don_vi?: string | null }>>(svc, `/data/nguon_ngoai?slug=eq.${enc((view as string).slice('ngoai_'.length))}&kieu=eq.tep&select=don_vi`)
  return f?.don_vi ?? null
}
// null for the administrator; the owning unit for its head; anyone else is refused.
async function requireRegistrar(user: AuthUser, svc: string, view: unknown): Promise<string | null> {
  if (isSystemAdmin(user.roles)) return null
  const unit = await fileUnit(svc, view)
  const head = unit && (await unitsOf(svc)).find((u) => u.ma_dv === unit)?.nhom_truong
  if (!head || !user.roles.includes(head)) throw new HttpError(403, 'Chỉ quản trị hệ thống, hoặc trưởng phòng với nguồn tệp của phòng mình, được đăng ký nguồn')
  return unit
}
// Only words on the page hang on it, so a read that fails leaves them out instead of closing the step.
async function waysOf(svc: string, views: string[], log: { warn: (o: object, m: string) => void }): Promise<Map<string, SourceWay>> {
  const known = [...new Set(views)].filter((v) => VIEW.test(v)), slugs = known.filter((v) => v.startsWith('ngoai_')).map((v) => v.slice('ngoai_'.length))
  try {
    const [files, dich, state] = await Promise.all([
      slugs.length ? gw<Array<{ slug: string; kieu?: string; doc_luc?: string | null }>>(svc, `/data/nguon_ngoai?slug=in.(${slugs.join(',')})&select=slug,kieu,doc_luc`) : [],
      known.length ? gw<Array<{ view: string; dia_chi?: string | null }>>(svc, `/data/nguon_ghi?view=in.(${known.join(',')})&select=view,dia_chi`) : [],
      gw<{ syncedAt?: string | null } | null>(svc, '/data/rpc/ekg_state', { method: 'POST', body: {} }),
    ])
    return new Map(known.map((view) => {
      const file = files.find((f) => `ngoai_${f.slug}` === view)
      return [view, { muc: mucOf(file?.kieu === 'tep', dich.find((d) => d.view === view)?.dia_chi), docLuc: (file ? file.doc_luc : state?.syncedAt) ?? null }]
    }))
  } catch (err) {
    log.warn({ err }, 'how the sources of a confirmation are corrected could not be read')
    return new Map()
  }
}
const SLUG = /^[a-z][a-z0-9_]{0,39}$/
const slugParam = (slug: unknown): string => { if (!SLUG.test(String(slug ?? ''))) throw new HttpError(400, 'Tên nguồn không hợp lệ'); return slug as string }
const FILE_BODY = { bodyLimit: 3 * 1024 * 1024 }

// Whether the map and the registration are this user's (the sidebar item).
// The person a head named to upload a unit's file opens the page for that file only, not the map.
app.get('/api/lien-thong/quyen', async (req): Promise<LienThongQuyenResponse> => {
  const svc = await bffToken()
  const units = await unitsOf(svc)
  const banDo = canViewMap(req.user.roles, units)
  const phuTrach = !banDo && (await gw<unknown[]>(svc, `/data/nguon_ngoai?kieu=eq.tep&phu_trach=eq.${encodeURIComponent(req.user.username)}&select=slug&limit=1`)).length > 0
  return { xem: banDo || phuTrach, banDo, quanTri: isSystemAdmin(req.user.roles),
    taoSo: req.user.roles.includes(ADMIN_ROLE) || units.some((u) => u.nhom_truong && req.user.roles.includes(u.nhom_truong)) }
})

// The steps of the liên thông process that open from a map item and from a ticket, as the task page's allowedTask rule sees them.
const MAP_TASKS = new Set(['confirmSource', 'confirmMatch', 'resolveConflict'])
const TICKET_TASKS = new Set(['confirmTicket', 'applyFile', 'applyOwn'])

// The open task of each process instance the user may act on (group member, assignee or stand-in), by instance id.
// Three queries per request, never one per item; a failure leaves the map without links, never without the map.
async function actionableTasks(svc: string, user: AuthUser, pids: Set<string>, log: { warn: (o: object, m: string) => void }, steps = MAP_TASKS): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  if (!pids.size) return found
  try {
    const query = async (who: Record<string, unknown>) => {
      for (let start = 0; start < 2000; start += 100) {
        const page = await gw<{ data: Array<{ id: string; processInstanceId?: string; taskDefinitionKey?: string }> }>(svc, '/workflow/query/tasks',
          { method: 'POST', body: { processDefinitionKey: LIEN_THONG, ...who, withoutCategory: true, start, size: 100 } })
        for (const t of page.data) if (t.processInstanceId && pids.has(t.processInstanceId) && t.taskDefinitionKey && steps.has(t.taskDefinitionKey) && !found.has(t.processInstanceId)) found.set(t.processInstanceId, t.id)
        if (page.data.length < 100) break
      }
    }
    await Promise.all([...user.roles.length ? [query({ candidateGroupIn: user.roles })] : [], query({ assignee: user.username }), query({ candidateUser: user.username })])
  } catch (err) {
    log.warn({ err }, 'the tasks behind the map could not be read')
    return new Map()
  }
  return found
}

app.get('/api/lien-thong/ban-do', async (req): Promise<LienThongBanDoResponse> => {
  const svc = await bffToken()
  const units = await unitsOf(svc)
  if (!canViewMap(req.user.roles, units)) throw new HttpError(403, 'Bạn không có quyền xem cấu hình nguồn dữ liệu')
  const [map, files, tickets] = await Promise.all([
    gw<{ sources?: Array<Record<string, unknown> & { view: string }>; open?: Array<Record<string, unknown> & { id: number; loai: string; state: string; unit: string; title: string; pid?: string | null }>; [key: string]: unknown }>(svc, '/data/rpc/ekg_ban_do', { method: 'POST', body: {} }),
    gw<Array<{ slug: string }>>(svc, '/data/nguon_ngoai?kieu=eq.tep&select=slug'),
    gw<Array<{ id: number; de_xuat_id: number; trang_thai: string; tao_luc: string }>>(svc, '/data/phieu_du_lieu?de_xuat_id=not.is.null&select=id,de_xuat_id,trang_thai,tao_luc&order=id.desc')])
  const name = new Map(units.map((u) => [u.ma_dv, u.ten]))
  // The connection level of each source, as the page's three cards name them: a file a unit uploads (tep) or read by PlacetFlow.
  const tep = new Set(files.map((f) => `ngoai_${f.slug}`))
  // A conflict's newest ticket: each round of handling it makes a new one.
  const ticketOf = new Map<number, { id: number; ma: string; trangThai: string; quaHan: boolean }>()
  for (const p of tickets) if (!ticketOf.has(p.de_xuat_id)) ticketOf.set(p.de_xuat_id, { id: p.id, ma: maPhieu(p.id), trangThai: p.trang_thai, quaHan: quaHan(p) })
  const open = map.open ?? []
  const tasks = await actionableTasks(svc, req.user, new Set(open.filter((o) => o.state === 'mo' && o.pid).map((o) => o.pid as string)), req.log)
  return { ...map, sources: (map.sources ?? []).map((s) => ({ ...s, tep: tep.has(s.view) })),
    // A conflict no master settles waits for the administrator; on the map it stays without a unit.
    // pid (the process instance) stays here: only the task id of one the viewer may open goes out.
    open: open.map(({ pid, ...o }) => {
      const viecId = o.unit === '' ? undefined : tasks.get(pid as string)
      const unitName = name.get(o.unit) ?? null
      const nguoiXuLy = o.unit === ADMIN_UNIT ? 'Quản trị hệ thống' : o.unit === '' ? 'Chưa giao' : `Trưởng ${unitName ?? o.unit}`
      return { ...o, unit: o.unit === ADMIN_UNIT ? '' : o.unit, title: MAP_TITLE[o.loai] ?? o.title, taoLuc: o.taoLuc as string,
        unitName, nguoiXuLy, phieu: ticketOf.get(o.id) ?? null, ...(viecId ? { viecId } : {}) }
    }) }
})

const viewParam = (view: unknown): string => { if (!VIEW.test(String(view ?? ''))) throw new HttpError(400, 'Tên nguồn không hợp lệ'); return view as string }

// Data change tickets (Liên thông, luồng ghi): per source the viewer answers for, with how it takes changes.
app.get('/api/lien-thong/phieu', async (req): Promise<LienThongPhieuResponse> => {
  const svc = await bffToken()
  const units = await unitsOf(svc)
  if (!canViewMap(req.user.roles, units)) throw new HttpError(403, 'Bạn không có quyền xem yêu cầu sửa dữ liệu')
  const nguon = await phieu.list(viewerOf(req.user.roles, units))
  // As on the map: only the task id of a step the viewer may do goes out, never the process instance.
  const waiting = (p: { trangThai: string; pid?: string | null }): boolean => Boolean(p.pid) && ['cho-xac-nhan', 'dang-ap-dung'].includes(p.trangThai)
  const tasks = await actionableTasks(svc, req.user, new Set(nguon.flatMap((s) => s.phieu).filter(waiting).map((p) => p.pid!)), req.log, TICKET_TASKS)
  return { nguon: nguon.map((s) => ({ ...s, phieu: s.phieu.map(({ pid, ...p }) => {
    const viecId = waiting({ ...p, pid }) ? tasks.get(pid!) : undefined
    return { ...p, ...(viecId ? { viecId } : {}) }
  }) })) }
})

app.put('/api/lien-thong/nguon/:view/ap-ngay', async (req): Promise<SetApNgayResponse> => {
  const out = await phieu.setApNgay(viewParam((req.params as { view: string }).view), (req.body as { apNgay?: unknown } | null | undefined)?.apNgay === true, req.user, await unitsOf(await bffToken()))
  req.log.info({ view: out.view, apNgay: out.apNgay, by: req.user.username }, 'source takes tickets at once or asks')
  return out
})

app.put('/api/admin/lien-thong/nguon/:view/dich', async (req): Promise<SetDichResponse> => {
  requireSystemAdmin(req.user)
  const out = await phieu.setDich(viewParam((req.params as { view: string }).view), (req.body as { diaChi?: unknown; khoaBiMat?: unknown } | null | undefined) ?? {}, req.user)
  req.log.info({ view: out.view, on: out.coDiaChi, by: req.user.username }, 'source receive address set')
  return out
})

app.get('/api/admin/lien-thong/nguon', async (req): Promise<AdminLienThongNguonResponse> => {
  requireSystemAdmin(req.user)
  const svc = await bffToken()
  const [registry, catalog, decided, units, links] = await Promise.all([
    gw<RegistryEntry[]>(svc, '/data/ekg_nguon?select=view,nhan,phong_ban,thuc_the,khoa,khai_niem,don_vi,ca_nhan,trang_thai,goc&order=view'),
    gw<CatalogSourceRow[]>(svc, '/data/nguon_du_lieu?select=view,nhan,phong_ban,cot,ca_nhan&order=view'),
    gw<Array<{ khoa_van_tay: string; ket_qua?: { decision?: string; by?: string; note?: string; at?: string } | null }>>(svc, '/data/ekg_de_xuat?loai=eq.nguon&select=khoa_van_tay,ket_qua'),
    unitsOf(svc),
    nguonNgoai.list(svc),
  ])
  const last = new Map(decided.map((d) => [d.khoa_van_tay.slice('nguon:'.length), d.ket_qua]))
  // A pending or returned registration stays a candidate: the administrator edits it and sends it again.
  const active = new Set(registry.filter((r) => r.trang_thai === 'hoat-dong').map((r) => r.view))
  let tuDien: AdminLienThongNguonResponse['tuDien'] = null
  try {
    // ctx.rawXml is assigned after the routes are registered, so it is read here, at request time.
    const processes = await Promise.all((await latestDefinitions(gw, svc) as ProcessDef[]).map(async (d) => processOf(d, await ctx.rawXml(svc, d.id))))
    const [nganSach, dongBoLuc] = await Promise.all([
      Promise.all([gw<Array<{ don_vi: string; da_duyet: number | string }>>(svc, '/data/dinh_muc_con_lai?select=don_vi,da_duyet'), gw<Array<{ don_vi: string; da_duyet: number | string }>>(svc, '/data/ekg_ngan_sach?select=don_vi,da_duyet')])
        .then(([soGhi, doThi]) => soSanhNganSach(soGhi, doThi, units), () => null),
      gw<{ syncedAt?: string | null } | null>(svc, '/data/rpc/ekg_state', { method: 'POST', body: {} }).then((state) => state?.syncedAt ?? null, () => null),
    ])
    tuDien = { khaiNiem: khaiNiemOf({ registry, catalog, links, processes }), nganSach, dongBoLuc }
  } catch (err) {
    app.log.warn({ err }, 'data dictionary could not be built')
  }
  return {
    tuDien,
    sources: registry.map((r) => {
      const k = last.get(r.view)
      return { ...r, returned: k?.decision === 'tra-lai' ? { by: k.by!, note: k.note!, at: k.at! } : null }
    }),
    candidates: catalog.filter((c) => !active.has(c.view) && !c.view.startsWith('ekg_'))
      .map((c) => ({ view: c.view, nhan: c.nhan, phong_ban: c.phong_ban, ca_nhan: c.ca_nhan, columns: columnsOf(c.cot) })),
    units: units.map((u) => ({ code: u.ma_dv, name: u.ten, coTruong: Boolean(u.nhom_truong) })),
    links,
    concepts: conceptList(),
  }
})

// Nothing is saved: the administrator edits the proposal and sends it with POST .../nguon.
app.post('/api/admin/lien-thong/goi-y', aiLimit, async (req): Promise<MappingGoiYResponse> => {
  const svc = await bffToken()
  await requireRegistrar(req.user, svc, (req.body as { view?: unknown } | null | undefined)?.view)
  const source = await catalogRow(svc, (req.body as { view?: unknown } | null | undefined)?.view)
  const [rows, units] = await Promise.all([sample(svc, source.view), unitsOf(svc)])
  const shapes = shapesOf(rows, columnsOf(source.cot).map((c) => c.name))
  return { ...(await mapper({ source, shapes, units })), shapes }
})

app.post('/api/admin/lien-thong/nguon', async (req): Promise<RegisterNguonResponse> => {
  const svc = await bffToken()
  const owned = await requireRegistrar(req.user, svc, (req.body as { view?: unknown } | null | undefined)?.view)
  const source = await catalogRow(svc, (req.body as { view?: unknown } | null | undefined)?.view)
  const [units, [current]] = await Promise.all([unitsOf(svc), gw<Array<{ trang_thai?: string }>>(svc, `/data/ekg_nguon?view=eq.${enc(source.view)}&select=trang_thai`)])
  if (current?.trang_thai === 'hoat-dong') throw new HttpError(409, 'Nguồn này đang hoạt động; hãy bỏ đăng ký trước khi đăng ký lại')
  // A head registers a file of their own unit: the owner is that unit, whatever the form says.
  const entry = checkEntry(owned ? { ...(req.body as CheckEntryBody), don_vi: owned } : req.body as CheckEntryBody, { source, units })
  const columns = columnsOf(source.cot)
  const rows = await gw<Array<Record<string, unknown>>>(svc, `/data/${source.view}?limit=${LIMITS.rows}`)
  const saved = await save(svc, source, columns, rows, entry, req.body as MeaningNote, req.user)
  req.log.info({ view: source.view, by: req.user.username, confirmed: saved.confirmed }, 'ekg source registered')
  return { id: saved.id, view: source.view, state: saved.confirmed ? 'hoat-dong' : 'cho-xac-nhan' }
})

// Every row, read as the sync will read it under this mapping: a value it would drop is refused now, not lost later.
function refuse(columns: CatalogColumn[], rows: Array<Record<string, unknown>>, entry: ReturnType<typeof checkEntry>): void {
  const problems = kiemTep({ columns, rows: rows.map((r) => columns.map((c) => r[c.name] ?? '')) }, entry)
  if (problems.length) throw new HttpError(400, `Dữ liệu chưa dùng được: ${motLoi(problems)}`)
}

type MeaningNote = { nguon?: unknown; ly_do?: unknown }
// A checked registration goes to the owning unit's head; one that head sends themself is confirmed by it.
async function save(svc: string, source: Pick<CatalogSourceRow, 'view' | 'nhan' | 'phong_ban' | 'ca_nhan'>, columns: CatalogColumn[], rows: Array<Record<string, unknown>>,
  entry: ReturnType<typeof checkEntry>, note: MeaningNote, user: AuthUser): Promise<{ id: number; confirmed: boolean }> {
  refuse(columns, rows, entry)
  const shapes = shapesOf(rows, columns.map((c) => c.name))
  // What the head reads before approving (GET /api/tasks/:id/lien-thong): labels and shapes, never a value.
  const noi_dung = {
    title: `Xác nhận nguồn dữ liệu: ${source.nhan} (${source.phong_ban})`,
    view: source.view, nhan: source.nhan, phong_ban: source.phong_ban, unitName: entry.unit.ten,
    thuc_the: entry.thuc_the, kindLabel: (KIND_LABEL as Record<string, string>)[entry.thuc_the], khoa: entry.khoa, goc: entry.goc,
    nguon: note.nguon === 'ai' ? 'ai' : 'quy-tac', ly_do: String(note.ly_do ?? '').slice(0, 500), by: user.username,
    mapping: columns.map((c) => {
      const value = entry.khai_niem[c.name] ?? null
      return { column: c.name, label: c.label, kieu: c.kieu, concept: value, conceptLabel: value ? (CONCEPT_LABEL as Record<string, string>)[parseConcept(value)!.concept] : null,
        key: c.name === entry.khoa, master: Boolean(value && entry.goc.includes(value)), shape: shapes[c.name] }
    }),
  }
  const group = entry.unit.nhom_truong!
  return lienThong.register(svc, { view: source.view, khoa: entry.khoa, thuc_the: entry.thuc_the, khai_niem: entry.khai_niem,
    goc: entry.goc, nhan: source.nhan, phong_ban: source.phong_ban, don_vi: entry.unit.ma_dv, ca_nhan: source.ca_nhan, noi_dung }, group, user.roles.includes(group) ? user.username : undefined)
}

// --- Files a department uploads (mức 1 "Tải tệp"): its head or the person in charge, never only a role on the map ---
// The files a person answers for, with what the registration form needs (columns, meanings), and the units they may add to.
app.get('/api/lien-thong/cua-toi', async (req): Promise<LienThongCuaToiResponse> => {
  const svc = await bffToken()
  const units = await unitsOf(svc)
  const nguon = await nguonNgoai.mine(req.user, units)
  const admin = isSystemAdmin(req.user.roles)
  const catalog = nguon.length ? await gw<Array<{ view: string; cot?: Record<string, CatalogColumnDef> | null }>>(svc, `/data/nguon_du_lieu?view=in.(${nguon.map((n) => n.view).join(',')})&select=view,cot`) : []
  const columns = new Map(catalog.map((c) => [c.view, columnsOf(c.cot)]))
  const donVi = units.filter((u) => u.nhom_truong && (admin || req.user.roles.includes(u.nhom_truong))).map((u) => ({ code: u.ma_dv, name: u.ten }))
  // Who a head may name to upload: the staff of the units they head.
  const nhanSu = donVi.length ? await gw<Array<{ ma_cb: string; ho_ten: string; don_vi: string }>>(svc, `/data/ns_can_bo?don_vi=in.(${donVi.map((u) => encodeURIComponent(u.code)).join(',')})&select=ma_cb,ho_ten,don_vi&order=ho_ten`) : []
  return {
    nguon: nguon.map((n) => ({ ...n, columns: columns.get(n.view) ?? [] })),
    donVi,
    nhanSu: nhanSu.map((s) => ({ ma: s.ma_cb, ten: s.ho_ten, donVi: s.don_vi })),
    concepts: conceptList(),
  }
})

app.post('/api/lien-thong/tep/xem-truoc', FILE_BODY, async (req): Promise<TepPreviewResponse> => {
  const units = await unitsOf(await bffToken())
  const body = (req.body as { slug?: unknown; csv?: unknown } | null | undefined) ?? {}
  const file = body.slug ? (await nguonNgoai.mine(req.user, units)).find((f) => f.slug === body.slug) : undefined
  const allowed = body.slug ? file
    : isSystemAdmin(req.user.roles) || units.some((u) => u.nhom_truong && req.user.roles.includes(u.nhom_truong))
  if (!allowed) throw new HttpError(403, 'Bạn không phụ trách dữ liệu này')
  return nguonNgoai.preview({ ...body, slug: body.slug ? slugParam(body.slug) : null }, file?.xemDuoc)
})

// A file on its way in, as the source it will be: catalog columns, and rows by column name.
function draftOf(csv: unknown): { cot: Record<string, CatalogColumnDef>; columns: CatalogColumn[]; rows: Array<Record<string, unknown>>; parsed: ReturnType<typeof parseCsv> } {
  const parsed = parseCsv(String(csv ?? ''))
  const cot = Object.fromEntries(parsed.columns.map((c, i) => [c.name, { nhan: c.label, kieu: 'text', thu_tu: i }]))
  return { parsed, cot, columns: columnsOf(cot), rows: parsed.rows.map((r) => Object.fromEntries(parsed.columns.map((c, i) => [c.name, r[i] ?? '']))) }
}
// The unit a new file is for, which only its head or the administrator may add to.
function unitFor(user: AuthUser, units: UnitRow[], code: unknown): UnitRow {
  const unit = units.find((u) => u.ma_dv === code)
  if (!unit) throw new HttpError(400, 'Hãy chọn phòng sở hữu dữ liệu')
  if (!isSystemAdmin(user.roles) && !(unit.nhom_truong && user.roles.includes(unit.nhom_truong))) throw new HttpError(403, 'Bạn không phụ trách dữ liệu này')
  return unit
}

// What the columns of a file mean, before it is stored: the page shows the proposal filled in, with the rows it would refuse.
app.post('/api/lien-thong/tep/goi-y', { ...FILE_BODY, ...aiLimit }, async (req): Promise<TepGoiYResponse> => {
  const body = (req.body as { ten?: unknown; don_vi?: unknown; csv?: unknown } | null | undefined) ?? {}
  const units = await unitsOf(await bffToken())
  const unit = unitFor(req.user, units, body.don_vi)
  const { parsed, cot, columns, rows } = draftOf(body.csv)
  const shapes = shapesOf(rows, columns.map((c) => c.name))
  const proposal = await mapper({ source: { view: 'tep_moi', nhan: String(body.ten ?? '').slice(0, 100), phong_ban: unit.ten, cot }, shapes, units })
  return { ...proposal, don_vi: unit.ma_dv, shapes, problems: kiemTep(parsed, proposal) }
})

app.post('/api/lien-thong/tep', FILE_BODY, async (req): Promise<TepUploadResponse> => {
  const body = (req.body as { slug?: unknown; ten?: unknown; don_vi?: unknown; csv?: unknown; dang_ky?: (CheckEntryBody & MeaningNote) | null } | null | undefined) ?? {}
  await screenUpload(Buffer.from(String(body.csv ?? '')), { name: String(body.slug ?? body.ten ?? 'tep.csv'), user: req.user.username, log: req.log })
  const svc = await bffToken()
  const units = await unitsOf(svc)
  // A new file with its meaning is checked whole before anything is stored.
  const first = !body.slug && body.dang_ky ? draftOf(body.csv) : null
  const entry = first && checkEntry({ ...body.dang_ky, don_vi: unitFor(req.user, units, body.don_vi).ma_dv }, { source: first, units })
  if (first && entry) refuse(first.columns, first.rows, entry)
  const added = await nguonNgoai.upload({ ...body, slug: body.slug ? slugParam(body.slug) : null }, req.user, units)
  req.log.info({ view: added.view, rows: added.rows, so: added.so, by: req.user.username }, 'file source uploaded')
  if (body.slug) return added
  if (!first || !entry) return { ...added, dangKy: 'chua-dang-ky' }
  try {
    const source = { view: added.view, nhan: String(body.ten).trim(), phong_ban: entry.unit.ten, ca_nhan: true }
    const { confirmed } = await save(svc, source, first.columns, first.rows, entry, body.dang_ky!, req.user)
    return { ...added, dangKy: confirmed ? 'hoat-dong' : 'cho-xac-nhan' }
  } catch (err) {
    // The file is in and its row on the page offers the rest: failing here would have the person send it again under a name now taken.
    req.log.warn({ err, view: added.view }, 'file stored, not registered')
    return { ...added, dangKy: 'chua-dang-ky' }
  }
})

app.put('/api/lien-thong/tep/:slug/phu-trach', async (req): Promise<SetPhuTrachResponse> =>
  nguonNgoai.setOwner(slugParam((req.params as { slug: string }).slug), (req.body as { username?: unknown } | null | undefined)?.username, req.user, await unitsOf(await bffToken())))

// The rows a unit put in, read only (F09): its head finds them again, and whoever sent the version in use.
app.get('/api/lien-thong/tep/:slug/du-lieu', async (req): Promise<TepDuLieuResponse> => {
  const slug = slugParam((req.params as { slug: string }).slug)
  const svc = await bffToken()
  const { taiBoi, ...file } = await nguonNgoai.rowsOf(slug, req.user, await unitsOf(svc))
  return { ...file, cotNhanRa: file.entry?.khoa ?? null, quyTrinh: await readersOf(svc, `ngoai_${slug}`, req.log), nguoiTai: taiBoi && taiBoi !== req.user.username ? await ctx.recordName(taiBoi) : null }
})
// The processes that look a row up, whose approvers then see it; null when they could not be read.
async function readersOf(svc: string, view: string, log: { warn: (o: object, m: string) => void }): Promise<string[] | null> {
  try {
    const all = await Promise.all((await latestDefinitions(gw, svc) as ProcessDef[]).map(async (d) => processOf(d, await ctx.rawXml(svc, d.id))))
    return all.filter((p) => p.lookups.includes(view)).map((p) => p.name)
  } catch (err) {
    log.warn({ err, view }, 'the processes that read a source could not be listed')
    return null
  }
}

// The rows the software of a unit gave, read only (H40): for the head of the unit that owns them and nobody else, never people's data.
app.get('/api/lien-thong/nguon/:view/du-lieu', async (req): Promise<TepDuLieuResponse> => {
  const { view } = req.params as { view: string }
  if (!VIEW.test(view) || view.startsWith('ekg_')) throw new HttpError(400, 'Tên nguồn không hợp lệ')
  const svc = await bffToken()
  const [[reg], units, fileOf] = await Promise.all([
    gw<Array<{ nhan: string; phong_ban: string; don_vi: string; ca_nhan: boolean; khoa: string; thuc_the: string; khai_niem: Record<string, string> }>>(svc,
      `/data/ekg_nguon?view=eq.${enc(view)}&trang_thai=eq.hoat-dong&select=nhan,phong_ban,don_vi,ca_nhan,khoa,thuc_the,khai_niem`),
    unitsOf(svc), fileUnit(svc, view)])
  const head = units.find((u) => u.ma_dv === reg?.don_vi)?.nhom_truong
  if (!reg || fileOf || !head || !req.user.roles.includes(head)) throw new HttpError(403, 'Chỉ trưởng phòng giữ dữ liệu này xem được các dòng.')
  if (reg.ca_nhan !== false) throw new HttpError(403, 'Dữ liệu này có thông tin cá nhân nên chỉ xem được trong phần mềm của phòng.')
  const [cat, rows, ways, quyTrinh] = await Promise.all([catalogRow(svc, view),
    gw<Array<Record<string, unknown>>>(svc, `/data/${view}?limit=${LIMITS.rows}`), waysOf(svc, [view], req.log), readersOf(svc, view, req.log)])
  const columns = columnsOf(cat.cot), way = ways.get(view)
  return { muc: way?.muc ?? 'tu-doc', ten: reg.nhan, phongBan: reg.phong_ban, docLuc: way?.docLuc ?? null, dangKy: 'hoat-dong', columns, rows: rows.map((r) => columns.map((c) => String(r[c.name] ?? ''))),
    entry: { thuc_the: reg.thuc_the, khoa: reg.khoa, khai_niem: reg.khai_niem }, cotNhanRa: reg.khoa, laTruong: true, nguoiTai: null, quyTrinh }
})

app.get('/api/lien-thong/tep/:slug/mau', async (req, reply): Promise<string> => {
  const slug = slugParam((req.params as { slug: string }).slug)
  if (!(await nguonNgoai.mine(req.user, await unitsOf(await bffToken()))).some((f) => f.slug === slug)) throw new HttpError(403, 'Bạn không phụ trách nguồn này')
  reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${slug}-mau.csv"`)
  // The BOM tells Excel the file is UTF-8.
  return `\uFEFF${await nguonNgoai.template(slug)}`
})

// A CSV link becomes the catalog view ngoai_<slug>, read once now: a link that cannot be read is not kept.
app.post('/api/admin/lien-thong/csv', async (req): Promise<CsvAddResponse> => {
  requireSystemAdmin(req.user)
  const added = await nguonNgoai.add({ ten: (req.body as Record<string, unknown> | undefined)?.ten, phong_ban: (req.body as Record<string, unknown> | undefined)?.phong_ban, url: (req.body as Record<string, unknown> | undefined)?.url, token: (req.body as Record<string, unknown> | undefined)?.token }, req.user)
  req.log.info({ view: added.view, rows: added.rows, by: req.user.username }, 'csv source added')
  return added
})

app.post('/api/admin/lien-thong/csv/:slug/lam-moi', async (req): Promise<CsvRefreshResponse> => {
  requireSystemAdmin(req.user)
  return nguonNgoai.refresh((req.params as { slug: string }).slug)
})

// Who is asked to fix a conflict, not what the graph holds: no confirmation (spec 2, C3).
app.patch('/api/admin/lien-thong/nguon/:view', async (req): Promise<PatchNguonGocResponse> => {
  requireSystemAdmin(req.user)
  const goc = (req.body as { goc?: unknown } | null | undefined)?.goc
  if (!Array.isArray(goc) || !goc.every((g) => parseConcept(g))) throw new HttpError(400, 'Giá trị gốc phải là danh sách nghĩa của cột')
  const svc = await bffToken()
  if (!(await gw(svc, '/data/rpc/ekg_nguon_goc', { method: 'POST', body: { p: { view: (req.params as { view: string }).view, goc } } }))) {
    throw new HttpError(409, 'Chỉ đổi giá trị gốc của nguồn đang hoạt động, trong các nghĩa nguồn đã gán')
  }
  ekgSync.touch()
  return { view: (req.params as { view: string }).view, goc } as PatchNguonGocResponse
})

app.delete('/api/admin/lien-thong/nguon/:view', async (req): Promise<DeleteNguonResponse> => {
  requireSystemAdmin(req.user)
  if (!(await lienThong.unregister(await bffToken(), (req.params as { view: string }).view))) throw new HttpError(404, 'Nguồn này chưa được đăng ký')
  req.log.info({ view: (req.params as { view: string }).view, by: req.user.username }, 'ekg source unregistered')
  return { view: (req.params as { view: string }).view, removed: true }
})

app.get('/api/tasks/:id/lien-thong', async (req): Promise<TaskLienThongResponse> => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id) as FlowableTask
  if (!isSystemProcess(task.processDefinitionId)) throw new HttpError(404, 'Việc này không phải xác nhận dữ liệu của phòng')
  const d = await lienThong.proposalOf(svc, task)
  if (d.loai === 'xung-dot') {
    const members = (d.noi_dung.members ?? []) as Array<{ view: string }>, ways = await waysOf(svc, members.map((m) => m.view), req.log)
    return { ...d.noi_dung, members: members.map((m) => ({ ...m, ...ways.get(m.view) })), id: d.id, loai: d.loai, state: d.trang_thai }
  }
  const view = d.loai === 'phieu' ? d.noi_dung.phieu?.view : null
  if (!VIEW.test(String(view ?? ''))) return { ...d.noi_dung, id: d.id, loai: d.loai, state: d.trang_thai }
  // Same ownership rule as PUT .../ap-ngay, so the panel only offers the switch to the head who may flip it.
  const [[reg], [dich], [cat], units, ways] = await Promise.all([
    gw<Array<{ don_vi?: string | null }>>(svc, `/data/ekg_nguon?view=eq.${enc(view!)}&select=don_vi`),
    gw<Array<{ ap_ngay?: boolean }>>(svc, `/data/nguon_ghi?view=eq.${enc(view!)}&select=ap_ngay`),
    gw<Array<{ cot?: Record<string, CatalogColumnDef> | null }>>(svc, `/data/nguon_du_lieu?view=eq.${enc(view!)}&select=cot`),
    unitsOf(svc),
    waysOf(svc, [view!], req.log),
  ])
  const head = units.find((u) => u.ma_dv === reg?.don_vi)?.nhom_truong
  const key = d.noi_dung.phieu?.khoa
  // A ticket nobody agreed to yet has no way of its own: the page says what agreeing will ask for.
  const muc = d.noi_dung.phieu?.muc ?? ways.get(view!)?.muc
  const phieuView = key ? { ...d.noi_dung.phieu, muc, khoa: { ...key, nhan: cat?.cot?.[key.cot]?.nhan ?? key.nhan ?? key.cot } } : d.noi_dung.phieu
  return { ...d.noi_dung, phieu: phieuView, laChu: Boolean(head && req.user.roles.includes(head)), apNgay: dich?.ap_ngay === true, id: d.id, loai: d.loai, state: d.trang_thai }
})
}
