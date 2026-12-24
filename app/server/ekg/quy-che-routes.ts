// SPDX-License-Identifier: Apache-2.0
// Internal regulations (spec 4, C3): register a version, read it with its links, compare versions, propose and confirm links.
// The tables are service-only; every read and write here runs as the service after the caller's role has been checked.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser, gw as platformGw, getFile as platformGetFile } from '../infra/platform.ts'
import type { TermKey } from '../org/types.ts'
import { HttpError } from '../errors.ts'
import { badInput } from './gateway-errors.ts'
import { latestOf, requireAdmin } from '../builder/routes.ts'
import { manages, ADMIN_ROLE } from '../workflow/ownership.ts'
import { latestDefinitions } from './hop-den-routes.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { managersOf } from '../workflow/definitions.ts'
import { parseXml } from '../workflow/bpmn.ts'
import { readAttachment, QueueFullError, extractInWorker } from '../infra/pdftext.ts'
import { ownFile } from '../infra/platform.ts'
import { processOf } from './sources.ts'
import { dmnXml } from './dmn-cache.ts'
import { splitClauses, diffVersions, candidatesOf, keywordProposals, createQuyCheAi, linkState, unpin } from './quy-che.ts'
import { leversOf, tableOf, variablesOf, resultOf, casesOf, summarize, moneyChange, formOf, pool } from './mo-phong.ts'
import type { MoPhongBudgetInput, MoPhongChangeInput, MoPhongRequestInput } from './mo-phong.ts'
import { executeDecision } from '../workflow/rules.ts'
import { typed } from '../sources/lookup.ts'
import { vnToday } from './dates.ts'
import type {
  ClauseRecord,
  ErrorWithDetail,
  LinkCandidate,
  LinkStateValue,
  MoPhongBudgetValues,
  MoPhongCase,
  MoPhongFormResponse,
  MoPhongLever,
  MoPhongRunResponse,
  MoPhongRunResult,
  MoPhongTable,
  ProcessDef,
  ProcessInfo,
  QuyCheDetailResponse,
  QuyCheLienKetListResponse,
  QuyCheLienKetRow,
  QuyCheLinkView,
  QuyCheListResponse,
  QuyCheRow,
  QuyCheSaveResponse,
  QuyCheSoSanhResponse,
  QuyCheUngVienResponse,
  QuyCheXemTruocResponse,
} from './types.ts'

const enc = encodeURIComponent
const BAD = 'Thiếu hoặc sai thông tin'
const NO_POLICY = 'Không tìm thấy quy chế này'
const NO_VIEW = 'Bạn không được xem quy chế'
const BUSY = 'Đang bận đọc tệp, hãy thử lại sau ít phút'
const TOO_MANY = 'Văn bản có quá nhiều dòng bắt đầu bằng "Điều", hãy kiểm tra lại tệp'
const MA = /^[a-z0-9-]{2,60}$/
// Path words under /api/quy-che/ that a regulation code must not take.
const RESERVED = new Set(['ung-vien', 'xem-truoc', 'so-sanh', 'de-xuat', 'lien-ket', 'mo-phong'])
const MAX_TEXT = 200_000
const MAX_CLAUSES = 500
const MAX_CLAUSE = 20_000
const NO_SIM = 'Điều này chưa nối với quy tắc nào chạy thử được'
const SIM_BUSY = 'Một lần mô phỏng của bạn đang chạy, hãy chờ nó xong'
const SIM_FAILED = 'Không chạy được bảng quy tắc lúc này, hãy thử lại sau'
const SIM_TOO_MANY = 'Quá nhiều đề nghị để mô phỏng'
const MAX_CASES = 2000
const SIM_PARALLEL = 8
// PostgREST takes an eq. value literally (quotes would be matched too); only in.() and or=() lists need double quotes.
const slug = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
const candId = (l: Pick<QuyCheLienKetRow, 'loai' | 'quy_trinh' | 'dich'>): string => `${l.loai}:${l.quy_trinh}:${l.dich}`

type ProcessWithManagers = ProcessInfo & { managers: string[] }

type World = {
  keys: string[]
  info: (key: string) => Promise<ProcessWithManagers | null>
  cands: (key: string) => Promise<Map<string, LinkCandidate>>
  peek: (key: string) => Promise<ProcessWithManagers | null>
  manages: (user: AuthUser, key: string) => Promise<boolean>
  managedBy: (user: AuthUser) => Promise<string[]>
  state: (l: QuyCheLienKetRow, clause: ClauseRecord) => Promise<LinkStateValue | null>
}

export function quyCheRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, rawXml, getFile, w: word, W: Word }: {
  gw: typeof platformGw
  bffToken: () => Promise<string>
  rawXml: (svc: string, id: string) => Promise<string>
  getFile: typeof platformGetFile
  w: (key: TermKey) => Promise<string>
  W: (key: TermKey) => Promise<string>
} = ctx
const otherTeam = async (): Promise<HttpError> => new HttpError(403, `${await Word('quyTrinh')} này do nhóm khác quản lý`)
const noProcess = async (): Promise<HttpError> => new HttpError(404, `Không tìm thấy ${await word('quyTrinh')} này`)
const ai = (ctx.deps?.quyCheAi as ReturnType<typeof createQuyCheAi> | undefined) ?? createQuyCheAi({ log: ctx.log })
const extract = (ctx.deps?.pdfExtract as typeof extractInWorker | undefined) ?? extractInWorker

const isLeader = (u: AuthUser): boolean => u.roles.includes('ban-giam-doc')
const reader = (u: AuthUser): void => { if (!u.roles.includes(ADMIN_ROLE) && !isLeader(u)) throw new HttpError(403, NO_VIEW) }
const parseNat = (v: unknown): number | null => (/^\d{1,6}$/.test(String(v)) ? Number(v) : null)

// The deployed processes as one request sees them; each process's facts and decision tables are read once.
async function world(svc: string): Promise<World> {
  const defs = await latestDefinitions(gw, svc) as ProcessDef[]
  const byKey = new Map(defs.map((d) => [d.key, d]))
  const infos = new Map<string, Promise<ProcessWithManagers | null>>()
  const info = (key: string): Promise<ProcessWithManagers | null> => {
    if (!infos.has(key)) {
      infos.set(key, (async () => {
        // The listing is one truncated page: a key missing from it is looked up directly before it counts as gone.
        let def = byKey.get(key)
        if (!def) {
          def = await latestOf(gw, svc, key) as ProcessDef | null ?? undefined
          if (!def || isSystemProcess(def.key)) return null
        }
        const xml = await rawXml(svc, def.id)
        return { ...processOf(def, xml), managers: managersOf(parseXml(def.managedBy ? await rawXml(svc, def.managedBy) : xml)) as string[] }
      })())
    }
    return infos.get(key)!
  }
  // Processes whose candidates could not be read in full: their links are "unknown", never "gone".
  const failed = new Set<string>()
  const candMemo = new Map<string, Promise<Map<string, LinkCandidate>>>()
  // id -> candidate for one process; a failure is logged and leaves that DMN's rows out.
  const cands = (key: string): Promise<Map<string, LinkCandidate>> => {
    if (!candMemo.has(key)) {
      candMemo.set(key, (async () => {
        try {
          const p = await info(key)
          if (!p) return new Map()
          const dmns = ((await Promise.all(p.rules.map((k) => (dmnXml(gw, svc, k) as Promise<string | null>).catch((err: ErrorWithDetail) => {
            ctx.log?.warn?.({ err, detail: err.detail, key: k }, 'quy che: decision table unreadable, its rows are left out')
            failed.add(key)
            return null
          })))).filter(Boolean) as string[]).map((xml) => ({ xml }))
          return new Map(candidatesOf([{ key, name: p.name, steps: p.steps, dmns }]).map((c) => [c.id, c]))
        } catch (err) {
          ctx.log?.warn?.({ err, detail: (err as ErrorWithDetail).detail, key }, 'quy che: candidates unreadable')
          failed.add(key)
          return new Map()
        }
      })())
    }
    return candMemo.get(key)!
  }
  const mine = async (user: AuthUser, key: string): Promise<boolean> => { try { const p = await info(key); return Boolean(p) && manages(user.roles, p!.managers) } catch { return false } }
  return {
    keys: defs.map((d) => d.key), info, cands,
    // The process for display only: null when it is gone or its BPMN cannot be read, so one bad process never fails a page.
    peek: (key) => info(key).catch((err: ErrorWithDetail) => { ctx.log?.warn?.({ err, detail: err.detail, key }, 'quy che: process unreadable'); return null }),
    manages: mine,
    managedBy: async (user) => (await Promise.all(defs.map((d) => mine(user, d.key).then((ok) => ok && d.key)))).filter(Boolean) as string[],
    // 'ok' | 'xem-lai' | 'mat' | null (not known: the process could not be read)
    state: async (l, clause) => {
      const cand = (await cands(l.quy_trinh)).get(candId(l))
      return !cand && failed.has(l.quy_trinh) ? null : linkState(l, clause, cand)
    },
  }
}

const policyOf = async (svc: string, ma: string): Promise<QuyCheRow> => {
  if (!MA.test(ma)) throw new HttpError(404, NO_POLICY)
  const [p] = await gw<QuyCheRow[]>(svc, `/data/quy_che?select=ma,ten,phien_ban,at&ma=eq.${enc(ma)}`)
  if (!p) throw new HttpError(404, NO_POLICY)
  return p
}
const dieuOf = (svc: string, ma: string, v: number): Promise<ClauseRecord[]> => gw<ClauseRecord[]>(svc, `/data/quy_che_dieu?select=ref,thu_tu,tieu_de,noi_dung,bam&ma=eq.${enc(ma)}&phien_ban=eq.${v}&order=thu_tu`)
// A writer's 22023 is the caller's mistake: a fixed message, never the SQL text.
async function rpc<T = unknown>(svc: string, name: string, p: Record<string, unknown>): Promise<T> {
  try {
    return await gw<T>(svc, `/data/rpc/${name}`, { method: 'POST', body: { p } })
  } catch (e) {
    if (!badInput(e)) throw e
    const d = String((e as ErrorWithDetail).detail)
    throw new HttpError(d.includes(NO_POLICY) ? 404 : 400, d.includes(NO_POLICY) ? NO_POLICY : BAD)
  }
}
const save = (svc: string, row: Record<string, unknown>): Promise<unknown> => rpc(svc, 'quy_che_lien_ket_luu', row)
const linksOf = (svc: string, ma: string, ref?: string): Promise<QuyCheLienKetRow[]> => gw<QuyCheLienKetRow[]>(svc, `/data/quy_che_lien_ket?select=*&ma=eq.${enc(ma)}${ref ? `&ref=eq.${enc(ref)}` : ''}&order=ref,loai,quy_trinh,dich`)

// A link as the page shows it: only for a process the viewer manages (a leader sees all).
async function linkViews(w: World, user: AuthUser, links: QuyCheLienKetRow[], clause: ClauseRecord): Promise<QuyCheLinkView[]> {
  const out: QuyCheLinkView[] = []
  for (const l of links) {
    if (!isLeader(user) && !(await w.manages(user, l.quy_trinh))) continue
    const cand = (await w.cands(l.quy_trinh)).get(candId(l))
    out.push({ loai: l.loai, quyTrinh: l.quy_trinh, quyTrinhTen: (await w.peek(l.quy_trinh))?.name ?? l.quy_trinh, dich: l.dich, nhan: cand?.label ?? l.dich,
      trangThai: l.trang_thai, nguon: l.nguon, lyDo: l.ly_do ?? null, tinhTrang: l.trang_thai === 'dong-y' ? await w.state(l, clause) : null })
  }
  return out
}

// A clause is enforced by a confirmed link whose target is not gone (an unreadable target counts as there).
const enforcedRefs = async (w: World, clauses: ClauseRecord[], links: QuyCheLienKetRow[]): Promise<Set<string>> => {
  const ok = new Set<string>()
  await Promise.all(clauses.map(async (d) => {
    for (const l of links.filter((x) => x.ref === d.ref && x.trang_thai === 'dong-y')) {
      if (await w.state(l, d) !== 'mat') { ok.add(d.ref); return }
    }
  }))
  return ok
}

app.get('/api/quy-che', async (req): Promise<QuyCheListResponse> => {
  reader(req.user)
  const svc = await bffToken()
  const [policies, links, w] = await Promise.all([gw<QuyCheRow[]>(svc, '/data/quy_che?select=ma,ten,phien_ban,at&order=ma'),
    gw<QuyCheLienKetRow[]>(svc, '/data/quy_che_lien_ket?select=*&trang_thai=eq.dong-y'), world(svc)])
  return { items: await Promise.all(policies.map(async (p) => {
    const dieu = await dieuOf(svc, p.ma, p.phien_ban)
    const ok = await enforcedRefs(w, dieu, links.filter((l) => l.ma === p.ma))
    return { ma: p.ma, ten: p.ten, phienBan: p.phien_ban, soDieu: dieu.length, chuaThucThi: dieu.filter((d) => !ok.has(d.ref)).length, at: p.at }
  })) }
})

// What the person sent, split into its Điều; refused with the reason when it cannot be a regulation.
async function regulationIn(req: FastifyRequest): Promise<{ ma: string; ten: string; now: ClauseRecord[] }> {
  requireAdmin(req.user)
  const b = (req.body as { ten?: unknown; text?: unknown; fileKey?: unknown; ma?: unknown } | null | undefined) ?? {}
  const ten = typeof b.ten === 'string' ? b.ten.trim() : ''
  const hasText = typeof b.text === 'string' && b.text.trim() !== ''
  const hasFile = typeof b.fileKey === 'string' && b.fileKey.trim() !== ''
  let ma = b.ma === undefined ? slug(ten) : b.ma as string
  if (b.ma === undefined && RESERVED.has(ma)) ma = `${ma}-1`
  if (!ten || ten.length > 300 || hasText === hasFile || (b.text != null && b.fileKey != null) || (hasText && (b.text as string).length > MAX_TEXT)
    || (b.ma !== undefined && typeof b.ma !== 'string') || !MA.test(ma) || RESERVED.has(ma)) throw new HttpError(400, BAD)
  let text = b.text as string
  if (hasFile) {
    let read: { unreadable?: string; text: string }
    try {
      // Only the admin's own upload: the clauses echo the file's text back.
      read = await readAttachment(b.fileKey as string, { getFile: ownFile(getFile, req.user.username), extract }) as { unreadable?: string; text: string }
    } catch (e) {
      if (e instanceof QueueFullError) throw new HttpError(503, BUSY)
      throw e
    }
    if (read.unreadable) throw new HttpError(400, `Không đọc được tệp: ${read.unreadable}`)
    text = read.text
    if (text.length > MAX_TEXT) throw new HttpError(400, BAD)
  }
  let now: ClauseRecord[]
  try {
    now = splitClauses(text)
  } catch (e) {
    if ((e as ErrorWithDetail).code === 'TOO_MANY_HEADINGS') throw new HttpError(400, TOO_MANY)
    throw e
  }
  if (!now.length) throw new HttpError(400, 'Không tìm thấy Điều nào trong văn bản')
  if (now.length > MAX_CLAUSES || now.some((c) => c.noi_dung.length > MAX_CLAUSE)) throw new HttpError(400, BAD)
  return { ma, ten, now }
}

app.post('/api/quy-che', async (req): Promise<QuyCheSaveResponse> => {
  const { ma, ten, now } = await regulationIn(req)
  const svc = await bffToken()
  const saved = await rpc<{ phien_ban: number; moi: boolean }>(svc, 'quy_che_luu', { ma, ten, nguoi: req.user.username, dieu: now })
  // Read after the RPC: the version it picked under its lock, not one that another upload may have passed since.
  const prevVersion = saved.moi ? saved.phien_ban - 1 : saved.phien_ban
  const previous = prevVersion >= 1 ? await dieuOf(svc, ma, prevVersion) : null
  if (saved.moi) ctx.ekgSync?.touch?.()
  return { ma, phienBan: saved.phien_ban, moi: saved.moi, soSanh: previous ? diffVersions(previous, now) : null }
})

// What posting the same body would make, and what it would take away. Writes nothing.
app.post('/api/quy-che/xem-truoc', async (req): Promise<QuyCheXemTruocResponse> => {
  const { ma, ten, now } = await regulationIn(req)
  const svc = await bffToken()
  const p = await policyOf(svc, ma).catch((e) => { if (e instanceof HttpError && e.status === 404) return null; throw e })
  const dieu = now.map((d) => ({ ref: d.ref, tieuDe: d.tieu_de, noiDung: d.noi_dung }))
  if (!p) return { ma, ten, dieu, phienBan: 1, soSanh: null }
  const [before, links, w] = await Promise.all([dieuOf(svc, ma, p.phien_ban), linksOf(svc, ma), world(svc)])
  return { ma, ten: p.ten, dieu, phienBan: p.phien_ban + 1, soSanh: await compared(svc, req.user, before, now, links, w) }
})

app.get('/api/quy-che/ung-vien', async (req): Promise<QuyCheUngVienResponse> => {
  requireAdmin(req.user)
  const key = (req.query as { quyTrinh?: unknown }).quyTrinh
  if (typeof key !== 'string' || !key || key.length > 200) throw new HttpError(400, BAD)
  const w = await world(await bffToken())
  if (!(await w.info(key))) throw await noProcess()
  if (!(await w.manages(req.user, key))) throw await otherTeam()
  return { items: [...(await w.cands(key)).values()].map(({ id, loai, quyTrinh, dich, label, text }) => ({ id, loai, quyTrinh, dich, label, text })) }
})

app.get('/api/quy-che/:ma', async (req): Promise<QuyCheDetailResponse> => {
  reader(req.user)
  const svc = await bffToken()
  const p = await policyOf(svc, (req.params as { ma: string }).ma)
  const v = (req.query as { phienBan?: unknown }).phienBan === undefined ? p.phien_ban : parseNat((req.query as { phienBan?: unknown }).phienBan)
  if (v === null) throw new HttpError(400, BAD)
  if (v < 1 || v > p.phien_ban) throw new HttpError(404, NO_POLICY)
  const [dieu, links, w] = await Promise.all([dieuOf(svc, p.ma, v), linksOf(svc, p.ma), world(svc)])
  // The unfiltered links decide enforcement: a clause is not unenforced just because the viewer manages no linked process.
  const ok = await enforcedRefs(w, dieu, links)
  const chua = dieu.filter((d) => !ok.has(d.ref)).map((d) => d.ref)
  const out: QuyCheDetailResponse['dieu'] = []
  for (const d of dieu) {
    out.push({ ref: d.ref, tieuDe: d.tieu_de, noiDung: d.noi_dung, lienKet: await linkViews(w, req.user, links.filter((l) => l.ref === d.ref), d),
      moPhong: v === p.phien_ban && (await leversIn(w, req.user, links, d.ref)).length > 0 })
  }
  return { ma: p.ma, ten: p.ten, phienBan: v, phienBans: Array.from({ length: p.phien_ban }, (_, i) => i + 1), dieu: out, chuaThucThi: chua }
})

app.get('/api/quy-che/:ma/so-sanh', async (req): Promise<QuyCheSoSanhResponse> => {
  reader(req.user)
  const svc = await bffToken()
  const p = await policyOf(svc, (req.params as { ma: string }).ma)
  const den = p.phien_ban
  const tu = (req.query as { tu?: unknown }).tu === undefined ? den - 1 : parseNat((req.query as { tu?: unknown }).tu)
  if (tu === null || tu < 1 || tu >= den) throw new HttpError(400, BAD)
  const [before, now, links, w] = await Promise.all([dieuOf(svc, p.ma, tu), dieuOf(svc, p.ma, den), linksOf(svc, p.ma), world(svc)])
  return { tu, den, dieu: await compared(svc, req.user, before, now, links, w) }
})

// Every Điều of two versions, and the running processes that a changed or removed one touches, of those the viewer may see.
async function compared(svc: string, user: AuthUser, before: ClauseRecord[], now: ClauseRecord[], links: QuyCheLienKetRow[], w: World): Promise<QuyCheSoSanhResponse['dieu']> {
  const dieu: QuyCheSoSanhResponse['dieu'] = []
  const counts = new Map<string, Promise<number>>() // key -> running instances, one call per process in this request
  const runningOf = (key: string): Promise<number> => {
    if (!counts.has(key)) counts.set(key, gw<{ total?: number }>(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`).then((r) => r.total ?? 0))
    return counts.get(key)!
  }
  for (const d of diffVersions(before, now)) {
    const keys = d.status === 'doi' || d.status === 'bo'
      ? [...new Set(links.filter((l) => l.ref === d.ref && l.trang_thai === 'dong-y').map((l) => l.quy_trinh))] : []
    const anhHuong: Array<{ key: string; name: string; dangChay: number }> = []
    for (const key of keys) {
      if (!isLeader(user) && !(await w.manages(user, key))) continue
      const proc = await w.peek(key)
      const running = proc ? await runningOf(key) : 0
      anhHuong.push({ key, name: proc?.name ?? key, dangChay: running })
    }
    dieu.push({ ref: d.ref, status: d.status, tieuDe: (d.sau ?? d.truoc)!.tieu_de, anhHuong })
  }
  return dieu
}

// --- policy simulation: the deployed approval-level table run again on this year's requests with other values ---
// The clause's confirmed rule links whose row compares the amount with a threshold or what is left, in the processes the
// caller may see (a leader sees all): [{ quyTrinh, decision, levers }].
async function leversIn(w: World, user: AuthUser, links: QuyCheLienKetRow[], ref: string): Promise<Array<{ quyTrinh: string; decision: string; levers: MoPhongLever[] }>> {
  const out: Array<{ quyTrinh: string; decision: string; levers: MoPhongLever[] }> = []
  for (const l of links.filter((x) => x.ref === ref && x.loai === 'luat' && x.trang_thai === 'dong-y')) {
    if (!isLeader(user) && !(await w.manages(user, l.quy_trinh))) continue
    const levers = leversOf((await w.cands(l.quy_trinh)).get(candId(l))?.text)
    if (levers.length) out.push({ quyTrinh: l.quy_trinh, decision: unpin(l.dich.split('#')[0]), levers })
  }
  return out
}
const yearOf = (): { today: string; nam: number } => {
  const today = (ctx.deps?.today as (() => string) | undefined)?.() ?? vnToday()
  return { today, nam: Number(today.slice(0, 4)) }
}
async function simulable(svc: string, user: AuthUser, ma: string, ref: unknown): Promise<{
  p: QuyCheRow
  clause: ClauseRecord
  rows: Array<{ quyTrinh: string; decision: string; levers: MoPhongLever[] }>
  w: World
}> {
  if (typeof ref !== 'string' || !ref || ref.length > 100) throw new HttpError(400, BAD)
  const p = await policyOf(svc, ma)
  const [dieu, links, w] = await Promise.all([dieuOf(svc, p.ma, p.phien_ban), linksOf(svc, p.ma), world(svc)])
  const clause = dieu.find((d) => d.ref === ref)
  if (!clause) throw new HttpError(400, BAD)
  const rows = await leversIn(w, user, links, ref)
  if (!rows.length) throw new HttpError(400, NO_SIM)
  return { p, clause, rows, w }
}
const yearData = (svc: string, nam: number): Promise<{ requests: MoPhongRequestInput[]; budgets: Array<MoPhongBudgetInput & { label: string }> }> =>
  gw<{ requests: MoPhongRequestInput[]; budgets: Array<MoPhongBudgetInput & { label: string }> }>(svc, '/data/rpc/ekg_mo_phong', { method: 'POST', body: { p: { year: nam } } })

// The form: each unit's values this year, and the amount the latest version of the clause changed, suggested.
app.get('/api/quy-che/:ma/mo-phong', async (req): Promise<MoPhongFormResponse> => {
  reader(req.user)
  const svc = await bffToken()
  const { p, clause, rows } = await simulable(svc, req.user, (req.params as { ma: string }).ma, (req.query as { ref?: unknown }).ref)
  const { nam } = yearOf()
  const [{ budgets }, before] = await Promise.all([yearData(svc, nam),
    p.phien_ban > 1 ? dieuOf(svc, p.ma, p.phien_ban - 1).then((d) => d.find((x) => x.ref === clause.ref)) : null])
  const change = before && before.bam !== clause.bam ? moneyChange(before.noi_dung, clause.noi_dung) : null
  const levers = [...new Set(rows.flatMap((r) => r.levers))].sort()
  return { ref: clause.ref, nam, phienBan: p.phien_ban, levers, goiY: change ? { ...change, tuPhienBan: p.phien_ban - 1 } : null,
    donVi: formOf(budgets, levers, change) }
})

// One run per person at a time: a run is up to 2 × MAX_CASES calls to Flowable. Nothing is written.
const running = new Set<string>()
const amountOk = (v: unknown): boolean => v === undefined || (Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= 1e13)
app.post('/api/quy-che/:ma/mo-phong', async (req): Promise<MoPhongRunResponse> => {
  reader(req.user)
  const { ref, thayDoi } = (req.body as { ref?: unknown; thayDoi?: unknown } | null | undefined) ?? {}
  if (!Array.isArray(thayDoi) || thayDoi.length > 50 || !thayDoi.every((c) => c && typeof c.donVi === 'string' && amountOk(c.nguong) && amountOk(c.hanMuc))) {
    throw new HttpError(400, BAD)
  }
  if (running.has(req.user.username)) throw new HttpError(429, SIM_BUSY)
  running.add(req.user.username)
  try {
    const svc = await bffToken()
    const { rows, w } = await simulable(svc, req.user, (req.params as { ma: string }).ma, ref)
    const { today, nam } = yearOf()
    const { requests, budgets } = await yearData(svc, nam)
    const units = new Map(budgets.map((b) => [b.unit, b.label]))
    if (!(thayDoi as MoPhongChangeInput[]).every((c) => units.has(c.donVi))) throw new HttpError(400, BAD)
    // Each process's deployed table: the (pinned) key Flowable knows it by, its inputs and outputs.
    const tables = new Map<string, MoPhongTable & { key: string }>()
    for (const r of rows) {
      if (tables.has(r.quyTrinh)) continue
      const key = (await w.info(r.quyTrinh))?.rules.find((k) => unpin(k) === r.decision)
      const shape = key ? tableOf(await dmnXml(gw, svc, key) as string) : null
      // A table reading inputs a threshold change says nothing about is left out; the others still run.
      if (shape && variablesOf(shape.inputs, { amount: 0, hasBudget: true, left: 0, head: 0 })) tables.set(r.quyTrinh, { key, ...shape } as MoPhongTable & { key: string })
    }
    if (!tables.size) throw new HttpError(400, NO_SIM)
    const cases = casesOf({ requests, budgets, changes: thayDoi as MoPhongChangeInput[], processes: [...tables.keys()], today })
    if (cases.length > MAX_CASES) throw new HttpError(422, SIM_TOO_MANY)
    // Flowable's REST execute takes typed variables: [{ name, type, value }].
    const asRest = (vars: Record<string, number | boolean>) => Object.entries(vars).map(([name, v]) => typed(name, v, typeof v === 'boolean' ? 'boolean' : 'number'))
    const decide = async (t: MoPhongTable & { key: string }, c: MoPhongCase, values: MoPhongBudgetValues): Promise<MoPhongRunResult> =>
      resultOf((await executeDecision(gw, svc, t.key, asRest(variablesOf(t.inputs, { amount: c.amount, ...values })!)) as Array<Record<string, unknown>>)[0], t.outputs)
    let pairs: Array<{ case: MoPhongCase; now: MoPhongRunResult; then: MoPhongRunResult }>
    try {
      pairs = await pool(cases, SIM_PARALLEL, async (c) => {
        const t = tables.get(c.process)!
        return { case: c, now: await decide(t, c, c.now), then: await decide(t, c, c.then) }
      })
    } catch (err) {
      ctx.log?.warn?.({ err, detail: (err as ErrorWithDetail).detail }, 'quy che: simulation call failed')
      throw new HttpError(502, SIM_FAILED)
    }
    return { ref, nam, ...summarize(pairs, units) } as MoPhongRunResponse
  } finally {
    running.delete(req.user.username)
  }
})

// The latest version's clause, and the caller's view of its links.
async function clauseLinks(svc: string, w: World, user: AuthUser, p: QuyCheRow, ref: string): Promise<{ clause: ClauseRecord; view: () => Promise<QuyCheLienKetListResponse> }> {
  const clause = (await dieuOf(svc, p.ma, p.phien_ban)).find((d) => d.ref === ref)
  if (!clause) throw new HttpError(400, BAD)
  return { clause, view: async () => ({ lienKet: await linkViews(w, user, await linksOf(svc, p.ma, ref), clause) }) }
}

app.post('/api/quy-che/:ma/de-xuat', ctx.aiLimit, async (req): Promise<QuyCheLienKetListResponse> => {
  requireAdmin(req.user)
  const ref = (req.body as { ref?: unknown } | null | undefined)?.ref
  if (typeof ref !== 'string' || !ref || ref.length > 500) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const p = await policyOf(svc, (req.params as { ma: string }).ma)
  const w = await world(svc)
  const { clause, view } = await clauseLinks(svc, w, req.user, p, ref)
  const all = new Map<string, LinkCandidate>()
  for (const m of await Promise.all((await w.managedBy(req.user)).map((key) => w.cands(key)))) for (const [id, c] of m) all.set(id, c)
  const candidates = [...all.values()]
  let nguon = 'ai'
  let proposals = await ai.propose(clause, candidates)
  if (proposals === null) { nguon = 'tu-khoa'; proposals = keywordProposals(clause, candidates) }
  for (const x of proposals) {
    const c = all.get(x.id)
    // The SQL keeps a link a person already settled: a proposal only refreshes a proposal.
    if (!c) continue
    await save(svc, { ma: p.ma, ref, loai: c.loai, quy_trinh: c.quyTrinh, dich: c.dich, trang_thai: 'de-xuat', nguon, ly_do: x.lyDo,
      bam_dieu: clause.bam, bam_dich: c.bam, nguoi: req.user.username })
  }
  return view()
})

app.post('/api/quy-che/:ma/lien-ket', async (req): Promise<QuyCheLienKetListResponse> => {
  requireAdmin(req.user)
  const b = (req.body as { ref?: unknown; quyTrinh?: unknown; dich?: unknown; loai?: unknown; trangThai?: unknown } | null | undefined) ?? {}
  const str = (v: unknown): boolean => typeof v === 'string' && v !== '' && v.length <= 500
  if (![b.ref, b.quyTrinh, b.dich].every(str) || !['luat', 'buoc'].includes(b.loai as string) || !['dong-y', 'tu-choi'].includes(b.trangThai as string)) throw new HttpError(400, BAD)
  const svc = await bffToken()
  const p = await policyOf(svc, (req.params as { ma: string }).ma)
  const w = await world(svc)
  const old = (await linksOf(svc, p.ma, b.ref as string)).find((l) => l.loai === b.loai && l.quy_trinh === b.quyTrinh && l.dich === b.dich)
  // A link whose process is no longer deployed can still be rejected (by an administrator, as every write here); nothing new may point at it.
  const gone = !(await w.info(b.quyTrinh as string))
  if (gone && !(old && b.trangThai === 'tu-choi')) throw await noProcess()
  // No team owns a gone process any more: only whoever confirmed the link may dismiss it.
  if (gone && old!.nguoi !== req.user.username) throw await otherTeam()
  if (!gone && !(await w.manages(req.user, b.quyTrinh as string))) throw await otherTeam()
  const { clause, view } = await clauseLinks(svc, w, req.user, p, b.ref as string)
  const cand = (await w.cands(b.quyTrinh as string)).get(`${b.loai}:${b.quyTrinh}:${b.dich}`)
  // A target that is gone can still be dismissed, but no new link may point at it.
  if (!cand && !(old && b.trangThai === 'tu-choi')) throw new HttpError(400, BAD)
  await save(svc, { ma: p.ma, ref: b.ref, loai: b.loai, quy_trinh: b.quyTrinh, dich: b.dich, trang_thai: b.trangThai, nguon: old?.nguon ?? 'nguoi',
    ly_do: old?.ly_do ?? null, bam_dieu: clause.bam, bam_dich: cand?.bam ?? old!.bam_dich, nguoi: req.user.username })
  ctx.ekgSync?.touch?.()
  return view()
})
}
