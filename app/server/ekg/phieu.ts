// SPDX-License-Identifier: Apache-2.0
// Liên thông, luồng ghi: the data change ticket (phiếu thay đổi dữ liệu). A ticket asks the department that owns a source to add
// or change one row: an approved request reached a write block, or a head chose to fix a value that differs from the master.
// PlacetFlow never writes the row. The owner agrees (or switched on "áp ngay" for tickets from requests), the change goes the way the
// source takes data (mức 1 a task to fix the file and upload it again, mức 2 a task to fix it in the unit's own software, mức 3 a
// signed send to the address IT set, phieu-gui.ts), and every sync reads the source again: the new values there close it.
import { HttpError } from '../errors.ts'
import { parseWrite } from '../workflow/bpmn.ts'
import { LIEN_THONG, isSystemProcess } from '../workflow/system.ts'
import type { ShownReader } from '../workspaces/shown.ts'
import { keyOf } from '../requests/instances.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import { loadConfig } from '../org/config.ts'
import { normalize, parseConcept } from './concepts.ts'
import { T } from './thresholds.ts'
import { vnDateTime } from './dates.ts'
import type { gw as platformGw } from '../infra/platform.ts'
import type {
  BffTokenFn,
  CatalogColumnDef,
  EkgLog,
  ErrorWithDetail,
  FlowableJob,
  GwFn,
  PhieuDraft,
  PhieuField,
  PhieuHistoryRow,
  PhieuRow,
  PhieuSourceGroup,
  PhieuView,
  SetApNgayResponse,
  SetDichResponse,
  UnitRow,
} from './types.ts'

const clean = (v: unknown): string => String(v ?? '').trim()
const DAY = 86_400_000
const OPEN = new Set(['cho-xac-nhan', 'dang-ap-dung', 'da-gui'])

export const maPhieu = (id: number | string): string => `PT-${String(id).padStart(6, '0')}`
export const mucOf = (isFile: boolean, diaChi: unknown): 'tep' | 'ghi' | 'tu-doc' => (isFile ? 'tep' : diaChi ? 'ghi' : 'tu-doc')

// HTTPS, or HTTP when the organization allowed it for an internal demo (WEBHOOK_ALLOW_HTTP, as the webhook).
export function receiveUrlOk(url: string, env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || (env.WEBHOOK_ALLOW_HTTP === 'true' && u.protocol === 'http:')
  } catch {
    return false
  }
}

// A new value the concept cannot normalize (normalize gives '') is compared as text, so two unusable values never match.
const same = (f: Pick<PhieuField, 'khaiNiem' | 'moi'>, value: unknown): boolean => {
  const want = f.khaiNiem ? normalize(f.khaiNiem, f.moi) : ''
  return want ? normalize(f.khaiNiem!, value) === want : clean(value) === clean(f.moi)
}
// A ticket is done when the source's row with its key holds every new value; a new row only has to be there.
export const khop = (p: { thao_tac: 'them' | 'sua'; truong: Array<{ cot: string; moi: string; khaiNiem: string | null }> }, row: Record<string, unknown> | null | undefined): boolean => Boolean(row) && (p.thao_tac === 'them' || p.truong.every((f) => same(f, row![f.cot])))

export type WriteBlockConfig = {
  view: string
  op: 'them' | 'sua'
  key: { column: string; from: string }
  fields: Array<{ column: string; from?: string; value?: string }>
}

// The ticket a write block makes for one request. concepts: column -> concept of the registered source; old: the row the key
// finds now (only for a change). null when the form left the key empty.
export function tuKhoi(cfg: WriteBlockConfig, vars: Record<string, unknown>, { pid, task, processKey, source, unit, concepts, old, title }: {
  title: unknown // as the readers of the ticket may see it; the columns below take the values of the form
  pid: string
  task: string
  processKey: string
  source: { nhan: string; phong_ban: string; cot?: Record<string, CatalogColumnDef> | null }
  unit: string
  concepts: Record<string, string>
  old: Record<string, unknown> | null
}): PhieuDraft | null {
  const key = clean(vars[cfg.key.from])
  if (!key) return null
  return {
    khoa_van_tay: `ho-so:${pid}:${task}`, view: cfg.view, nguon_nhan: source.nhan, phong_ban: source.phong_ban, don_vi: unit,
    thao_tac: cfg.op, khoa_cot: cfg.key.column, khoa_gia_tri: key,
    truong: cfg.fields.map((f) => ({ cot: f.column, nhan: source.cot?.[f.column]?.nhan ?? f.column,
      cu: cfg.op === 'sua' && old ? clean(old[f.column]) : null, moi: f.from ? clean(vars[f.from]) : f.value!, khaiNiem: concepts[f.column] ?? null })),
    ly_do: { loai: 'ho-so', tieuDe: clean(title), quyTrinh: processKey, nguoiGui: clean(vars.initiator), nguoiDuyet: clean(vars.lastApprover) },
    ho_so: pid,
  }
}

export type ConflictProposalRow = {
  id: number
  loai?: string
  noi_dung: {
    title: string
    concept: string
    conceptLabel: string
    values?: string[]
    members: Array<{ view: string; department?: string; unit?: string; id: string; value: string; master: boolean }>
    master: { view?: string; department: string; unit: string } | null
    deviating: { view: string; department?: string; unit?: string } | null
  }
  tao_luc?: string
}

export type ConflictSourceColumn = {
  khoa: string
  cot: string
  nhan: string
  phong_ban: string
  don_vi: string
}

// The tickets a conflict decision makes (d: an ekg_de_xuat row; columns: view -> { khoa, cot of the concept, nhan, phong_ban,
// don_vi }). With a master: one for the deviating source. Without: one per record whose value is not the chosen one.
export function tuXungDot(d: ConflictProposalRow, { pid, giaTri = null, columns }: {
  pid: string
  giaTri?: string | null
  columns: Map<string, ConflictSourceColumn>
}): PhieuDraft[] {
  const c = d.noi_dung
  const want = c.master ? c.members.find((m) => m.master)?.value : giaTri
  if (want == null) return []
  const wrong = c.master ? c.members.filter((m) => m.view === c.deviating!.view) : c.members.filter((m) => m.value !== want)
  return wrong.flatMap((m) => {
    const s = columns.get(m.view)
    if (!s) return []
    return [{
      khoa_van_tay: `xung-dot:${d.id}:${m.view}:${m.id}:${pid}`, view: m.view, nguon_nhan: s.nhan, phong_ban: s.phong_ban, don_vi: s.don_vi,
      thao_tac: 'sua' as const, khoa_cot: s.khoa, khoa_gia_tri: m.id,
      truong: [{ cot: s.cot, nhan: c.conceptLabel, cu: m.value, moi: want, khaiNiem: c.concept }],
      ly_do: { loai: 'xung-dot' as const, tieuDe: c.title, deXuat: d.id, goc: c.master ? { donVi: c.master.unit, phongBan: c.master.department } : null },
      de_xuat_id: d.id, luc: d.tao_luc,
    }]
  })
}

// The exact body signed for mức 3: kept on the ticket, so a retry sends the same bytes.
export const thanGui = (r: Pick<PhieuRow, 'id' | 'view' | 'thao_tac' | 'khoa_cot' | 'khoa_gia_tri' | 'truong' | 'ly_do' | 'ho_so'>, { org, url, at }: { org: string; url: string; at: string }): string => JSON.stringify({ id: maPhieu(r.id), event: 'phieu.thay-doi', at, org, data: {
  nguon: r.view, thaoTac: r.thao_tac, khoa: { cot: r.khoa_cot, giaTri: r.khoa_gia_tri },
  truong: r.truong.map((f) => ({ cot: f.cot, cu: f.cu, moi: f.moi })),
  lyDo: { loai: r.ly_do.loai, tieuDe: r.ly_do.tieuDe ?? '',
    link: r.ho_so ? `${url}/#/de-nghi/${encodeURIComponent(r.ho_so)}` : `${url}/#/lien-thong?phieu=${r.id}` } } })

// Late is derived, never stored: a ticket still open T.phieuQuaHanDays after it was made.
export const quaHan = (r: Pick<PhieuRow, 'trang_thai' | 'tao_luc'>, now = Date.now()): boolean => OPEN.has(r.trang_thai) && now - Date.parse(r.tao_luc) >= T.phieuQuaHanDays * DAY

export const viewOf = (r: PhieuRow, now = Date.now(), nhatKy: PhieuHistoryRow[] = [], cot: Record<string, CatalogColumnDef> | null | undefined = null): PhieuView => ({
  id: r.id, ma: maPhieu(r.id), view: r.view, nguon: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi, thaoTac: r.thao_tac,
  khoa: { cot: r.khoa_cot, nhan: cot?.[r.khoa_cot]?.nhan ?? r.khoa_cot, giaTri: r.khoa_gia_tri }, truong: r.truong, lyDo: r.ly_do, hoSo: r.ho_so, trangThai: r.trang_thai, muc: r.muc,
  taoLuc: r.tao_luc, doiLuc: r.doi_luc, khopLuc: r.khop_luc, khopBan: r.khop_ban, loiNhan: r.loi_nhan, guiLoi: r.gui_loi,
  quaHan: quaHan(r, now),
  nhatKy: nhatKy.map((h) => ({ trangThai: h.trang_thai, boi: h.boi, luc: h.luc, ghiChu: h.ghi_chu })),
})

// The request's history (GET /api/requests/:pid/timeline): when its change reached, or was refused by, the owner's data.
export const phieuEvents = (rows: Array<Pick<PhieuRow, 'trang_thai' | 'khop_luc' | 'doi_luc' | 'tao_luc' | 'phong_ban'>>): Array<{ at: string | null; text: string }> => rows.map((p) => (p.trang_thai === 'da-khop' ? { at: p.khop_luc, text: `Đã cập nhật vào dữ liệu ${p.phong_ban}` }
  : p.trang_thai === 'tu-choi' ? { at: p.doi_luc, text: `${p.phong_ban} không áp dụng thay đổi vào dữ liệu của mình` }
    : { at: p.tao_luc, text: `Đã gửi thay đổi tới dữ liệu ${p.phong_ban}` }))

const enc = encodeURIComponent
const VIEW = /^[a-z][a-z0-9_]*$/
const PUBLIC_URL = String(process.env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')

export type PhieuRoute = {
  muc: 'tep' | 'ghi' | 'tu-doc'
  apNgay: boolean
  donVi: string
  nhom: string
  nguoi: string
  khaiNiem: Record<string, string>
}

export type PhieuViewer = {
  leader: boolean
  admin: boolean
  heads: string[]
}

// pid: the process instance a ticket waits in, for the route that looks up its open step; it never leaves the server.
export type PhieuListed = Omit<PhieuSourceGroup, 'phieu'> & { phieu: Array<PhieuView & { pid?: string | null }> }

export interface PhieuService {
  fromRequest(job: unknown, vars: unknown): Promise<Array<{ name: string; type: string; value: unknown }>>
  decide(svc: string, input: { id: number; pid: string; decision: string; by: string; note: string }): Promise<PhieuRoute | null>
  fromConflict(svc: string, input: { deXuatId: number; pid: string; decision: string; by: string; note: string; giaTri: string | null }): Promise<PhieuRoute | null>
  verify(svc: string): Promise<number>
  list(viewer: PhieuViewer): Promise<PhieuListed[]>
  setApNgay(view: string, on: boolean, user: { username: string; roles: string[] }, units: Array<Pick<UnitRow, 'ma_dv' | 'nhom_truong'>>): Promise<SetApNgayResponse>
  setDich(view: string, body: { diaChi?: unknown; khoaBiMat?: unknown } | null | undefined, user: { username: string }): Promise<SetDichResponse>
}

export function createPhieu({ gw, bffToken, shown, log = console, now = Date.now, publicUrl = PUBLIC_URL, env = process.env, orgName = null }: {
  gw: GwFn
  bffToken: BffTokenFn
  shown: ShownReader
  log?: EkgLog
  now?: () => number
  publicUrl?: string
  env?: NodeJS.ProcessEnv
  orgName?: ((svc: string) => Promise<string> | string) | null
}): PhieuService {
  const rpc = <T = unknown>(svc: string, fn: string, p: Record<string, unknown>): Promise<T> => gw(svc, `/data/rpc/${fn}`, { method: 'POST', body: { p } }) as Promise<T>
  const iso = (): string => new Date(now()).toISOString()
  const one = async (svc: string, id: number): Promise<PhieuRow | null> => (await gw(svc, `/data/phieu_du_lieu?id=eq.${Number(id)}&select=*`) as PhieuRow[])[0] ?? null
  const org = async (svc: string): Promise<string> => (orgName ? orgName(svc) : (await loadConfig(gw as unknown as typeof platformGw, svc, log)).orgName)

  // An instance already gone (finished, or removed before) is not an error.
  async function close(svc: string, pid: string | null | undefined): Promise<void> {
    if (!pid) return
    await gw(svc, `/workflow/runtime/process-instances/${enc(pid)}`, { method: 'DELETE' }).catch((err: ErrorWithDetail) => {
      if (err.status !== 404) log.warn({ err, detail: err.detail, pid }, 'phieu: instance not closed')
    })
  }

  // How a source takes a change and who is asked: the owning unit's head group (the administrators when there is none), and for
  // a file the person in charge of it.
  async function routeOf(svc: string, view: string): Promise<PhieuRoute> {
    const slug = view.startsWith('ngoai_') ? view.slice('ngoai_'.length) : null
    const [[file], [dich], units, [reg]] = await Promise.all([
      slug ? gw(svc, `/data/nguon_ngoai?slug=eq.${enc(slug)}&select=kieu,don_vi,phu_trach`) as Promise<Array<{ kieu?: string; don_vi?: string; phu_trach?: string | null }>> : [] as Array<{ kieu?: string; don_vi?: string; phu_trach?: string | null }>,
      gw(svc, `/data/nguon_ghi?view=eq.${enc(view)}&select=ap_ngay,dia_chi`) as Promise<Array<{ ap_ngay?: boolean; dia_chi?: string | null }>>,
      gw(svc, '/data/ns_don_vi?select=ma_dv,nhom_truong') as Promise<UnitRow[]>,
      gw(svc, `/data/ekg_nguon?view=eq.${enc(view)}&select=don_vi,khai_niem`) as Promise<Array<{ don_vi?: string | null; khai_niem?: Record<string, string> | null }>>,
    ])
    const isFile = file?.kieu === 'tep'
    const donVi = reg?.don_vi || file?.don_vi || ''
    return { muc: mucOf(isFile, dich?.dia_chi), apNgay: dich?.ap_ngay === true, donVi,
      nhom: units.find((u) => u.ma_dv === donVi)?.nhom_truong || SYSTEM_ADMIN, nguoi: isFile ? file.phu_trach ?? '' : '',
      khaiNiem: Object.fromEntries(Object.entries(reg?.khai_niem ?? {}).map(([c, v]) => [c, parseConcept(v)?.concept] as const).filter(([, v]) => v)) as Record<string, string> }
  }

  const title = (r: Pick<PhieuRow, 'nguon_nhan' | 'phong_ban' | 'thao_tac' | 'khoa_gia_tri'>): string => `Thay đổi dữ liệu ${r.nguon_nhan} (${r.phong_ban}): ${r.thao_tac === 'them' ? 'thêm' : 'sửa'} ${r.khoa_gia_tri}`

  // One instance of the platform's confirmation process carries a ticket to an inbox: 'phieu' asks the head, 'ap-dung' asks for
  // the fix (mức 1, 2). Two starts for one ticket: the first stays.
  async function startTask(svc: string, r: PhieuRow, loai: string, route: PhieuRoute): Promise<void> {
    const variables = [['loai', loai], ['phieuId', String(r.id)], ['title', title(r)], ['nhomXuLy', route.nhom],
      ['mucApDung', loai === 'ap-dung' ? route.muc : ''], ['nguoiApDung', route.nguoi]].map(([name, value]) => ({ name, type: 'string', value }))
    const pi = await gw(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionKey: LIEN_THONG, variables } }) as { id: string }
    const [kept] = await gw(svc, `/data/phieu_du_lieu?id=eq.${r.id}&process_instance_id=is.null`,
      { method: 'PATCH', prefer: 'return=representation', body: { process_instance_id: pi.id } }) as PhieuRow[]
    if (!kept) await close(svc, pi.id)
  }

  // Agreed: the ticket goes the way its source takes data. Returns the route a running confirmation needs for its next step, or
  // null when the ticket is not being applied (a retried job finds it moved already and routes it the same way).
  async function apDung(svc: string, r: PhieuRow, by: string, route: PhieuRoute | null = null): Promise<PhieuRoute | null> {
    const rt = route ?? await routeOf(svc, r.view)
    const body = rt.muc === 'ghi' ? thanGui(r, { org: await org(svc), url: publicUrl, at: iso() }) : null
    const moved = await rpc<boolean>(svc, 'phieu_chuyen', { id: r.id, den: 'dang-ap-dung', boi: by, muc: rt.muc, ...(body && { gui_than: body }) })
    if (!moved && (await one(svc, r.id))?.trang_thai !== 'dang-ap-dung') return null
    return rt
  }

  // The worker of topic ghi-du-lieu: the write block's ticket, then the request goes on without waiting for the department.
  async function fromRequest(job: FlowableJob, vars: Record<string, unknown>): Promise<Array<{ name: string; type: string; value: unknown }>> {
    if (isSystemProcess(job.processDefinitionId)) throw new Error(`ghi-du-lieu: job ${job.id} is from a system process`)
    const cfg = parseWrite(vars[`ghi_${job.elementId}`]) as WriteBlockConfig
    const svc = await bffToken()
    const [[source], route] = await Promise.all([gw(svc, `/data/nguon_du_lieu?view=eq.${enc(cfg.view)}&select=nhan,phong_ban,cot`) as Promise<Array<{ nhan: string; phong_ban: string; cot?: Record<string, CatalogColumnDef> | null }>>, routeOf(svc, cfg.view)])
    if (!source) throw new Error(`ghi-du-lieu: ${cfg.view} is not in the source catalog`)
    const key = String(vars[cfg.key.from] ?? '').trim()
    const old = cfg.op === 'sua' && key ? (await gw(svc, `/data/${cfg.view}?${cfg.key.column}=eq.${enc(key)}&limit=1`) as Array<Record<string, unknown>>)[0] ?? null : null
    const draft = tuKhoi(cfg, vars, { pid: job.processInstanceId, task: job.elementId, processKey: keyOf(job.processDefinitionId)!, source,
      unit: route.donVi, concepts: route.khaiNiem, old,
      // The owner's head, leaders, administrators and the receiving system were at no step of this request.
      title: (await shown.atEveryStep(job.processDefinitionId)).title(vars.title, job.processInstanceId) })
    if (!draft) { log.warn({ job: job.id, field: cfg.key.from }, 'phieu: the key field is empty, no ticket'); return [] }
    let r = await rpc<PhieuRow>(svc, 'phieu_tao', draft)
    if (r.trang_thai === 'cho-xac-nhan' && route.apNgay) { await apDung(svc, r, 'he-thong', route); r = await one(svc, r.id) as PhieuRow }
    if (r.process_instance_id) return []
    if (r.trang_thai === 'cho-xac-nhan') await startTask(svc, r, 'phieu', route)
    else if (r.trang_thai === 'dang-ap-dung' && r.muc !== 'ghi') await startTask(svc, r, 'ap-dung', { ...route, muc: r.muc as PhieuRoute['muc'] })
    return []
  }

  // The head's answer on a ticket's confirmation task (worker ekg-lien-thong, loai 'phieu'). Only the instance carrying it decides.
  async function decide(svc: string, { id, pid, decision, by, note }: { id: number; pid: string; decision: string; by: string; note: string }): Promise<PhieuRoute | null> {
    const r = await one(svc, id)
    if (!r || r.process_instance_id !== pid) { log.error!({ id, pid }, 'phieu: a decision from another instance refused'); return null }
    if (decision === 'tu-choi') { await rpc(svc, 'phieu_chuyen', { id: r.id, den: 'tu-choi', boi: by, ghi_chu: note }); return null }
    return apDung(svc, r, by)
  }

  // A decision on a conflict (worker ekg-lien-thong, loai 'xung-dot'). With a master the deviating source's ticket rides on the
  // conflict's own instance; without one, each ticket gets its own confirmation by its head.
  async function fromConflict(svc: string, { deXuatId, pid, decision, by, note, giaTri }: { deXuatId: number; pid: string; decision: string; by: string; note: string; giaTri: string | null }): Promise<PhieuRoute | null> {
    const [d] = await gw(svc, `/data/ekg_de_xuat?id=eq.${Number(deXuatId)}&select=id,loai,noi_dung,tao_luc`) as ConflictProposalRow[]
    const c = d?.loai === 'xung-dot' ? d.noi_dung : null
    if (!c || (!c.master && decision !== 'da-sua')) return null
    const views = [...new Set(c.members.map((m) => m.view))].filter((v) => VIEW.test(v))
    const reg = await gw(svc, `/data/ekg_nguon?view=in.(${views.join(',')})&select=view,khoa,khai_niem,nhan,phong_ban,don_vi`) as Array<{ view: string; khoa: string; khai_niem?: Record<string, string>; nhan: string; phong_ban: string; don_vi: string }>
    const columns = new Map<string, ConflictSourceColumn>(reg.map((e) => [e.view, { ...e, cot: Object.keys(e.khai_niem ?? {}).find((k) => e.khai_niem![k] === `Vendor.${c.concept}`) }] as [string, ConflictSourceColumn])
      .filter(([, e]) => e.cot))
    const drafts = tuXungDot(d, { pid, giaTri, columns })
    if (c.master) {
      if (!drafts.length) return null
      const r = await rpc<PhieuRow>(svc, 'phieu_tao', drafts[0])
      await gw(svc, `/data/phieu_du_lieu?id=eq.${r.id}`, { method: 'PATCH', body: { process_instance_id: pid } })
      if (decision === 'chap-nhan') { await rpc(svc, 'phieu_chuyen', { id: r.id, den: 'tu-choi', boi: by, ghi_chu: note }); return null }
      return apDung(svc, { ...r, process_instance_id: pid }, by)
    }
    for (const draft of drafts) {
      const r = await rpc<PhieuRow>(svc, 'phieu_tao', draft)
      if (!r.process_instance_id && r.trang_thai === 'cho-xac-nhan') await startTask(svc, r, 'phieu', await routeOf(svc, r.view))
    }
    return null
  }

  // After every sync (a file uploaded, a link read, the databases read): a ticket whose new values its source now holds is matched.
  // shortcut: one read of the source per open ticket per sync; batch by source if open tickets pass a few hundred.
  async function verify(svc: string): Promise<number> {
    const open = await gw(svc, '/data/phieu_du_lieu?trang_thai=in.(dang-ap-dung,da-gui,gui-loi)&select=id,view,thao_tac,khoa_cot,khoa_gia_tri,truong,process_instance_id&order=id') as PhieuRow[]
    if (!open.length) return 0
    const [files, versions] = await Promise.all([gw(svc, '/data/nguon_ngoai?select=slug,kieu,doc_luc') as Promise<Array<{ slug: string; kieu?: string; doc_luc?: string | null }>>, gw(svc, '/data/nguon_ngoai_ban?select=slug,so&order=so.desc') as Promise<Array<{ slug: string; so: number }>>])
    const versionOf = (view: string): string => {
      const f = files.find((x) => `ngoai_${x.slug}` === view)
      if (f?.kieu === 'tep') return `bản ${versions.find((v) => v.slug === f.slug)?.so ?? 1}`
      return `đọc lúc ${vnDateTime(f?.doc_luc ?? iso())}`
    }
    let matched = 0
    for (const p of open) {
      try {
        if (!VIEW.test(p.view) || !VIEW.test(p.khoa_cot)) continue
        const [row] = await gw(svc, `/data/${p.view}?${p.khoa_cot}=eq.${enc(p.khoa_gia_tri)}&limit=1`) as Array<Record<string, unknown>>
        if (!khop(p, row)) continue
        if (await rpc(svc, 'phieu_chuyen', { id: p.id, den: 'da-khop', boi: 'he-thong', khop_ban: versionOf(p.view) })) {
          matched++
          await close(svc, p.process_instance_id)
        }
      } catch (err) {
        log.warn({ err, detail: (err as ErrorWithDetail).detail, id: p.id }, 'phieu: not verified')
      }
    }
    return matched
  }

  // GET /api/lien-thong/phieu: the active sources the viewer answers for (all for the board and the administrator), how each takes
  // changes and its tickets. The secret never leaves; the address only as "set".
  async function list(viewer: PhieuViewer): Promise<PhieuListed[]> {
    const svc = await bffToken()
    const [reg, dich, files, catalog, rows] = await Promise.all([
      gw(svc, '/data/ekg_nguon?trang_thai=eq.hoat-dong&select=view,nhan,phong_ban,don_vi,ca_nhan&order=view') as Promise<Array<{ view: string; nhan: string; phong_ban: string; don_vi: string; ca_nhan?: boolean }>>,
      gw(svc, '/data/nguon_ghi?select=view,ap_ngay,dia_chi') as Promise<Array<{ view: string; ap_ngay?: boolean; dia_chi?: string | null }>>,
      gw(svc, '/data/nguon_ngoai?kieu=eq.tep&select=slug') as Promise<Array<{ slug: string }>>,
      gw(svc, '/data/nguon_du_lieu?select=view,cot') as Promise<Array<{ view: string; cot?: Record<string, CatalogColumnDef> | null }>>,
      // shortcut: the 500 newest tickets; page by source when an organization keeps more.
      gw(svc, '/data/phieu_du_lieu?select=*&order=id.desc&limit=500') as Promise<PhieuRow[]>,
    ])
    const history = rows.length ? await gw(svc, `/data/phieu_du_lieu_nhat_ky?phieu_id=in.(${rows.map((r) => r.id).join(',')})&select=phieu_id,trang_thai,boi,luc,ghi_chu&order=luc`) as PhieuHistoryRow[] : []
    const isFile = new Set(files.map((f) => `ngoai_${f.slug}`))
    const to = new Map(dich.map((d) => [d.view, d]))
    const columns = new Map(catalog.map((c) => [c.view, c.cot]))
    // The head reads back what their unit's software gave; people's data stays there, and a file has its own page (nguon-ngoai.ts rowsOf).
    const open = new Set(reg.filter((r) => r.ca_nhan === false && !isFile.has(r.view)).map((r) => r.view))
    const sources = new Map(reg.map((r) => [r.view, { view: r.view, nhan: r.nhan, phongBan: r.phong_ban, donVi: r.don_vi }]))
    for (const r of rows) if (!sources.has(r.view)) sources.set(r.view, { view: r.view, nhan: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi })
    const all = viewer.leader || viewer.admin
    // A head also sees another unit's tickets that follow their unit's master data: the phieuTuChoi card links there.
    const seen = (s: { donVi: string }, r: PhieuRow): boolean => all || viewer.heads.includes(s.donVi) || viewer.heads.includes(r.ly_do?.goc?.donVi!)
    return [...sources.values()].map((s) => ({
      ...s, muc: mucOf(isFile.has(s.view), to.get(s.view)?.dia_chi), apNgay: to.get(s.view)?.ap_ngay === true, coDiaChi: Boolean(to.get(s.view)?.dia_chi),
      laChu: viewer.heads.includes(s.donVi), xemDuoc: open.has(s.view) && viewer.heads.includes(s.donVi),
      phieu: rows.filter((r) => r.view === s.view && seen(s, r)).map((r) => ({ ...viewOf(r, now(), history.filter((h) => h.phieu_id === r.id), columns.get(r.view)), pid: r.process_instance_id ?? null })),
    })).filter((s) => all || s.laChu || s.phieu.length)
  }

  // The owner's head decides whether tickets from approved requests need their confirmation one by one (spec §5).
  async function setApNgay(view: string, on: boolean, user: { username: string; roles: string[] }, units: Array<Pick<UnitRow, 'ma_dv' | 'nhom_truong'>>): Promise<SetApNgayResponse> {
    const svc = await bffToken()
    const [reg] = await gw(svc, `/data/ekg_nguon?view=eq.${enc(view)}&select=don_vi`) as Array<{ don_vi?: string | null }>
    const head = units.find((u) => u.ma_dv === reg?.don_vi)?.nhom_truong
    if (!head || !user.roles.includes(head)) throw new HttpError(403, 'Chỉ trưởng phòng sở hữu nguồn được đổi cách duyệt phiếu')
    await gw(svc, '/data/nguon_ghi?on_conflict=view', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: { view, ap_ngay: on === true, sua_boi: user.username, sua_luc: iso() } })
    return { view, apNgay: on === true }
  }

  // IT sets once where a mức 3 source takes changes and the secret it checks; an empty address turns mức 3 off.
  async function setDich(view: string, body: { diaChi?: unknown; khoaBiMat?: unknown } | null | undefined, user: { username: string }): Promise<SetDichResponse> {
    const svc = await bffToken()
    const [[cat], [file]] = await Promise.all([
      gw(svc, `/data/nguon_du_lieu?view=eq.${enc(view)}&select=view`) as Promise<Array<{ view: string }>>,
      view.startsWith('ngoai_') ? gw(svc, `/data/nguon_ngoai?slug=eq.${enc(view.slice('ngoai_'.length))}&select=kieu`) as Promise<Array<{ kieu?: string }>> : [] as Array<{ kieu?: string }>,
    ])
    if (!cat) throw new HttpError(404, 'Nguồn này không có trong danh mục dữ liệu')
    if (file?.kieu === 'tep') throw new HttpError(400, 'Nguồn tải tệp nhận thay đổi bằng bản tệp mới, không có địa chỉ nhận')
    const diaChi = String(body?.diaChi ?? '').trim() || null
    const khoa = diaChi ? String(body?.khoaBiMat ?? '') : null
    if (diaChi && (diaChi.length > 2000 || !receiveUrlOk(diaChi, env))) throw new HttpError(400, 'Địa chỉ nhận phải là HTTPS (HTTP chỉ khi WEBHOOK_ALLOW_HTTP=true cho demo nội bộ)')
    if (diaChi && !/^[\x21-\x7e]{16,200}$/.test(khoa!)) throw new HttpError(400, 'Khóa bí mật dài 16 đến 200 ký tự, không có khoảng trắng')
    await gw(svc, '/data/nguon_ghi?on_conflict=view', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: { view, dia_chi: diaChi, khoa_bi_mat: khoa, sua_boi: user.username, sua_luc: iso() } })
    return { view, coDiaChi: Boolean(diaChi) }
  }

  return { fromRequest, decide, fromConflict, verify, list, setApNgay, setDich }
}
