// SPDX-License-Identifier: Apache-2.0
// Decision black box (spec 3, C4): list and check the sealed decisions the viewer may read, and the organization as of a date.
import QRCode from 'qrcode'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { processName } from '../workflow/forms.ts'
import { manages } from '../workflow/ownership.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import { managersOf } from '../workflow/definitions.ts'
import { addDays, vnToday } from './dates.ts'
import { theoGoiY } from '../tro-ly/goi-y.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import type {
  GwClient,
  HienThi,
  HopDenChoResponse,
  HopDenDetailResponse,
  HopDenListResponse,
  HopDenNguoiResponse,
  HopDenPendingItem,
  HopDenStatus,
  HopDenTheoGoiYResponse,
  LogFnLike,
  LogLike,
  ProcessDefinitionSummary,
  RequestSeal,
  SealCheckRow,
  TheoNgayResponse,
} from './types.ts'

const enc = encodeURIComponent
const PAGE = 30
// A search reads this many records at a time, and no more than so many for one press of "Xem thêm".
const SCAN = 500
const SCAN_MAX = 5000
const NOT_FOUND = 'Không tìm thấy hồ sơ quyết định này'
// Where the QR leads: the record page inside the app, which asks for sign-in.
export const canCuUrl = (seq: number | string, publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:9080'): string => `${publicUrl.replace(/\/+$/, '')}/#/hop-den/${seq}`
const DECISIONS = ['duyet', 'tu-choi', 'bo-sung']
const BAD_DATE = 'Ngày không hợp lệ'
const DOWN_DATE = 'Chưa đọc được tổ chức theo ngày, hãy thử lại sau'
const ROLES = ['ban-giam-doc', 'quan-tri-quy-trinh']
const FORBIDDEN = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'

// Leaders and process admins only; the digital twin and the time-travel screen share it.
export function guard(req: { user: { roles: string[] } }): void {
  if (!ROLES.some((r) => req.user.roles.includes(r))) throw new HttpError(403, FORBIDDEN)
}

// Text as it is searched: no accents, no capitals.
const fold = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()

// A PostgREST list value is double-quoted so a comma or parenthesis in a name cannot split it.
const encAll = (s: string): string => enc(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const quoted = (s: unknown): string => encAll(`"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)

// A seal is sound only when all three checks of api.kiem_hop_den hold.
export const sealOk = (k: SealCheckRow | null | undefined): boolean => Boolean(k && k.bam_khop && k.so_khop && k.chuoi_khop)

export const kiem = (gw: GwClient, svc: string, seq: number | string): Promise<SealCheckRow | null> =>
  gw(svc, '/data/rpc/kiem_hop_den', { method: 'POST', body: { p: { seq } } }) as Promise<SealCheckRow | null>

// The seals of one request for its tracking page: no body, only whether each still checks out.
// A failed read never fails the page: no seals, or a seal that does not check out, and a warning.
export async function sealsOf(gw: GwClient, svc: string, pid: string, log?: LogLike & { warn: LogFnLike }): Promise<RequestSeal[]> {
  let rows: Array<{ seq: number; at: string; quyet_dinh: string }>
  try {
    rows = await gw(svc, `/data/hop_den?select=seq,at,quyet_dinh&process_instance_id=eq.${enc(pid)}&order=seq`) as Array<{ seq: number; at: string; quyet_dinh: string }>
  } catch (err) {
    log?.warn({ err, pid }, 'decision seals unavailable')
    return []
  }
  return Promise.all(rows.map(async (r) => ({ seq: r.seq, at: r.at, decision: r.quyet_dinh,
    ok: sealOk(await kiem(gw, svc, r.seq).catch((err) => { log?.warn({ err, pid, seq: r.seq }, 'decision seal check failed'); return null })) })))
}
// A real calendar date: build it from its parts and compare them back.
export const realDate = (s: string): boolean => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

// One definition per key: the newest, or for a released application the release in use. Its managers are the ones who may look.
export const latestDefinitions = async (gw: GwClient, svc: string): Promise<ProcessDefinitionSummary[]> => (await definitionsInUse(gw, svc,
  await newestDefinitions<ProcessDefinitionSummary>(gw, svc))).filter((d) => !isSystemProcess(d.key))

// One rule for a capped Flowable read: limited when its total exceeds the page size, or (no total) when the page came back full.
export const isLimited = (read: { data: unknown[]; total?: number | null }, size: number): boolean => (read.total == null ? read.data.length >= size : read.total > size)

// The keys of the processes the user manages, among the latest non-system definitions (also scopes the live screen).
export async function managedKeys(defs: ProcessDefinitionSummary[], definitionXml: Ctx['definitionXml'], svc: string, user: Pick<AuthUser, 'roles'>): Promise<string[]> {
  const all = await Promise.all(defs.map(async (d) => ({ key: d.key, managers: managersOf(await definitionXml(svc, managersFrom(d))) })))
  return all.filter((p) => manages(user.roles, p.managers)).map((p) => p.key)
}

// Sealed with a decision made on a step with read rules (requests/access.ts): what of the record that step showed.
type GioiHan = { title: boolean; thietBi: string[] }
type SealedStep = { process_instance_id: string; task_id: string }
type HopDenListRow = SealedStep & {
  gioiHan?: GioiHan | null
  seq: number
  at: string
  quy_trinh: string
  quyet_dinh: string
  nguoi: string
  title?: string | null
  level?: string | null
  amount?: number | string | null
  why?: string | null
  hienThi?: HienThi | null
  name?: string | null
}

type HopDenFullRow = SealedStep & {
  seq: number
  at: string
  quy_trinh: string
  quyet_dinh: string
  nguoi: string
  noi_dung?: {
    decidedAt?: string
    request?: { title?: string | null; pid?: unknown; key?: unknown }
    decider?: { name?: string }
    step?: unknown
    xacThuc?: unknown
    thietBi?: unknown
    gioiHan?: GioiHan | null
    [key: string]: unknown
  } | null
}

// The record as a restricted decider may read it back: who, when, which step, and only what that step showed. A list of what stays,
// so anything sealed later is hidden until it is named here. Their own words are theirs to read.
function limited(body: NonNullable<HopDenFullRow['noi_dung']>, { title, thietBi }: GioiHan): NonNullable<HopDenFullRow['noi_dung']> {
  const { pid, key, title: name } = (body.request ?? {}) as Record<string, unknown>
  const devices = Object.entries(body.thietBi ?? {}).filter(([id]) => thietBi.includes(id))
  return {
    ...Object.fromEntries(['v', 'decider', 'step', 'yKien', 'ngoaiLe', 'xacThuc', 'troLy', 'decidedAt', 'gioiHan'].filter((k) => Object.hasOwn(body, k)).map((k) => [k, body[k]])),
    request: { pid, key, ...(title && { title: name as string | null }) },
    ...(devices.length && { thietBi: Object.fromEntries(devices) }),
  }
}

export function hopDenRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, definitionXml, hopDenOutbox, shown, W } = ctx

// The limits of records without the mark: sealed on a step without read rules, or before the mark existed. The engine's history
// names the definition the case ran on and the step of the task; whatever it cannot tell stays hidden. null: the step showed everything.
type LimitOf = (row: SealedStep, devices?: string[]) => GioiHan | null
async function limitsOf(svc: string, rows: SealedStep[]): Promise<LimitOf> {
  const definitionOf = new Map<string, string>(), stepOf = new Map<string, string>()
  const ids = [...new Set(rows.map((r) => r.process_instance_id))]
  const open = new Set<string>() // definitions known to have no read rules
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const some = ids.slice(i, i + 100)
      const { data } = await gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processInstanceIds: some, size: some.length } }) as { data: { id: string; processDefinitionId: string }[] }
      for (const c of data) definitionOf.set(c.id, c.processDefinitionId)
    }
    await Promise.all([...new Set(definitionOf.values())].map(async (id) => { if (!(await shown.atEveryStep(id)).restricted) open.add(id) }))
    // Few processes have read rules, so few tasks are asked for one by one.
    const asked = rows.filter((r) => definitionOf.has(r.process_instance_id) && !open.has(definitionOf.get(r.process_instance_id)!))
    for (let i = 0; i < asked.length; i += 20) await Promise.all(asked.slice(i, i + 20).map(async ({ task_id }) => {
      const { data } = await gw(svc, `/workflow/history/historic-task-instances?taskId=${enc(task_id)}`) as { data: { id: string; taskDefinitionKey: string }[] }
      const task = data.find((x) => x.id === task_id)
      if (task) stepOf.set(task_id, task.taskDefinitionKey)
    }))
  } catch (err) {
    app.log.warn({ err }, 'read rules of sealed decisions unavailable, details hidden')
  }
  const accessOf = new Map(await Promise.all(rows.map(async (r) => {
    const definition = definitionOf.get(r.process_instance_id), step = stepOf.get(r.task_id)
    return [r.task_id, definition && step ? await shown.atStep(definition, step) : null] as const
  })))
  return (r, devices = []) => {
    if (open.has(definitionOf.get(r.process_instance_id) ?? '')) return null
    const access = accessOf.get(r.task_id)
    if (!access) return { title: false, thietBi: [] }
    return access.restricted ? { title: access.canRead('title'), thietBi: devices.filter(access.canRead) } : null
  }
}

// The PostgREST filter for what the viewer may read: null = everything, '' = nothing, else `or=(...)`.
// Its decider, the leaders, and administrators of the process (as /api/overview's admin scope). whole: the viewer is more than its
// decider for that process, so a record sealed with limits is not cut for them.
async function readable(svc: string, user: AuthUser): Promise<{ filter: string | null; names: Map<string, string>; whole: (key: string) => boolean }> {
  if (user.roles.includes('ban-giam-doc')) return { filter: null, names: await names(svc), whole: () => true }
  const defs = await definitions(svc)
  const admin = user.roles.includes('quan-tri-quy-trinh')
    ? await managedKeys(defs, definitionXml, svc, user)
    : []
  const parts = [`nguoi.eq.${quoted(user.username)}`, ...(admin.length ? [`quy_trinh.in.(${admin.map(quoted).join(',')})`] : [])]
  return { filter: `or=(${parts.join(',')})`, names: new Map(defs.map((d) => [d.key, processName(d) as string])), whole: (key) => admin.includes(key) }
}
// A record outlives its process: one that is in use no more has no name, and its key says nothing to a reader.
const GONE = async (): Promise<string> => `${await W('quyTrinh')} không còn dùng`
const definitions = (svc: string): Promise<ProcessDefinitionSummary[]> => latestDefinitions(gw, svc)
const names = async (svc: string): Promise<Map<string, string>> => new Map((await definitions(svc)).map((d) => [d.key, processName(d) as string]))

// Newest first, narrowed by decision, decider and day (Vietnam), and by words in the title, the process or the decider's name. The words
// are looked for in what the viewer may read of each record, never in a title their step hid: a search must not confirm it.
app.get('/api/hop-den', async (req: FastifyRequest): Promise<HopDenListResponse> => {
  const query = req.query as Record<string, unknown>
  const text = (key: string): string => (typeof query[key] === 'string' ? query[key].trim() : '')
  const cursor = query.cursor
  if (cursor !== undefined && !/^\d{1,15}$/.test(String(cursor))) throw new HttpError(400, 'Con trỏ không hợp lệ')
  const [q, decision, decider, from, to] = ['q', 'quyet-dinh', 'nguoi', 'tu', 'den'].map(text) as [string, string, string, string, string]
  if (q.length > 100 || decider.length > 200 || (decision && !DECISIONS.includes(decision))) throw new HttpError(400, 'Điều kiện lọc không hợp lệ')
  for (const d of [from, to]) if (d && !realDate(d)) throw new HttpError(400, BAD_DATE)
  const narrowed = [decision && `quyet_dinh=eq.${decision}`, decider && `nguoi=eq.${encAll(decider)}`,
    from && `at=gte.${enc(`${from}T00:00:00+07:00`)}`, to && `at=lt.${enc(`${addDays(to, 1)}T00:00:00+07:00`)}`].filter(Boolean).map((x) => `&${x}`).join('')
  const svc = await bffToken()
  const { filter, names, whole } = await readable(svc, req.user), gone = await GONE()
  const select = 'seq,at,process_instance_id,task_id,quy_trinh,quyet_dinh,nguoi,title:noi_dung->request->>title,level:noi_dung->impact->>level,amount:noi_dung->request->amount,why:noi_dung->impact->goiY->chips->0->>nhan,hienThi:noi_dung->>hienThi,name:noi_dung->decider->>name,gioiHan:noi_dung->gioiHan'
  const read = (before: unknown, limit: number) => gw(svc, `/data/hop_den?select=${select}&order=seq.desc&limit=${limit}${before !== undefined ? `&seq=lt.${enc(String(before))}` : ''}${narrowed}${filter ? `&${filter}` : ''}`) as Promise<HopDenListRow[]>
  const asShown = async (rows: HopDenListRow[]): Promise<HopDenListRow[]> => {
    const limitOf = await limitsOf(svc, rows.filter((r) => !r.gioiHan && !whole(r.quy_trinh)))
    return rows.map((r) => {
      const limit = whole(r.quy_trinh) ? null : r.gioiHan ?? limitOf(r)
      return limit ? { ...r, title: limit.title ? r.title : null, level: null, amount: null, why: null, hienThi: null } : r
    })
  }
  const words = fold(q).split(/\s+/).filter(Boolean)
  const fits = (r: HopDenListRow): boolean => { const own = fold([r.title, names.get(r.quy_trinh) ?? gone, r.name, r.nguoi].join(' ')); return words.every((w) => own.includes(w)) }
  let page: HopDenListRow[] = [], next: number | null = null
  if (!words.length) {
    const rows = await read(cursor, PAGE + 1)
    page = await asShown(rows.slice(0, PAGE))
    next = rows.length > PAGE ? page[PAGE - 1].seq : null
  } else {
    // shortcut: reads and compares here, a few thousand records at most per answer; a search column in the table when that gets slow.
    let before: unknown = cursor
    for (let scanned = 0; ; scanned += SCAN) {
      const rows = await read(before, SCAN)
      page.push(...(await asShown(rows.filter(fits))).filter(fits))
      if (page.length > PAGE) { page = page.slice(0, PAGE); next = page[PAGE - 1].seq; break }
      if (rows.length < SCAN) break
      before = rows.at(-1)!.seq
      if (scanned + SCAN >= SCAN_MAX) { next = rows.at(-1)!.seq; break }
    }
  }
  return { items: page.map((r) => ({ seq: r.seq, at: r.at, processInstanceId: r.process_instance_id, process: names.get(r.quy_trinh) ?? gone,
    title: r.title ?? null, decision: r.quyet_dinh, by: { username: r.nguoi, name: r.name ?? r.nguoi }, level: r.level ?? null,
    amount: Number(r.amount) > 0 ? Number(r.amount) : null, why: r.level === 'cao' || r.level === 'nghiem-trong' ? r.why ?? null : null, hienThi: r.hienThi ?? null })),
  next }
})

// Who decided, among the records this viewer may read: the choices of the filter.
app.get('/api/hop-den/nguoi', async (req: FastifyRequest): Promise<HopDenNguoiResponse> => {
  const svc = await bffToken()
  const { filter } = await readable(svc, req.user)
  // Newest first, so the name a person has now stands.
  const rows = await gw(svc, `/data/hop_den?select=nguoi,name:noi_dung->decider->>name&order=seq.desc${filter ? `&${filter}` : ''}`) as Array<{ nguoi: string; name?: string | null }>
  const people = new Map<string, string>()
  for (const r of rows) if (!people.has(r.nguoi)) people.set(r.nguoi, r.name ?? r.nguoi)
  return { nguoi: [...people].map(([username, name]) => ({ username, name })).sort((a, b) => a.name.localeCompare(b.name, 'vi')) }
})

// How often the reviewers followed the assistant's suggestion, over the records this viewer may read.
app.get('/api/hop-den/theo-goi-y', async (req: FastifyRequest): Promise<HopDenTheoGoiYResponse> => {
  const svc = await bffToken()
  const { filter, whole } = await readable(svc, req.user)
  const rows = await gw(svc, `/data/hop_den?select=quyet_dinh,muc:noi_dung->impact->goiY->>muc,quy_trinh,process_instance_id,task_id,gioiHan:noi_dung->gioiHan${filter ? `&${filter}` : ''}`) as Array<SealedStep & { quyet_dinh: string; muc: string | null; quy_trinh: string; gioiHan?: GioiHan | null }>
  const limitOf = await limitsOf(svc, rows.filter((r) => r.muc && !r.gioiHan && !whole(r.quy_trinh)))
  const followed = rows.filter((r) => r.muc && (whole(r.quy_trinh) || !(r.gioiHan ?? limitOf(r)))).map((r) => theoGoiY(r.muc as string | undefined, r.quyet_dinh)).filter((x: boolean | null) => x !== null)
  return { coGoiY: followed.length, theo: followed.filter(Boolean).length }
})

// Pending & reconciling decision seals awaiting recovery (when Flowable response dropped or ghi_hop_den failed).
// Leaders and system admins see all; process admins see their managed processes (or their own decisions).
app.get('/api/hop-den/cho', async (req: FastifyRequest): Promise<HopDenChoResponse> => {
  const roles = req.user.roles ?? []
  const seesAll = roles.includes('ban-giam-doc') || roles.includes(SYSTEM_ADMIN)
  const isProcAdmin = roles.includes('quan-tri-quy-trinh')
  if (!seesAll && !isProcAdmin) throw new HttpError(403, 'Chỉ ban giám đốc, quản trị quy trình hoặc quản trị hệ thống được xem các quyết định đang chờ ghi vào nhật ký')
  const [all, meta]: [HopDenPendingItem[], HopDenStatus] = hopDenOutbox
    ? await Promise.all([hopDenOutbox.listPending(), hopDenOutbox.status()])
    : [[], { pending: 0, reconciling: 0, total: 0, oldestAt: null, oldestAgeMs: null, lastRecoveredAt: null }]
  let items: HopDenPendingItem[] = all
  if (!seesAll) {
    const svc = await bffToken()
    const allowed = new Set(await managedKeys(await definitions(svc), definitionXml, svc, req.user))
    items = all.filter((i) => allowed.has(i.processKey) || i.by === req.user.username)
  }
  const pending = items.filter((i) => i.stage === 'pending').length
  const reconciling = items.filter((i) => i.stage === 'reconciling').length
  return { pending, reconciling, total: items.length, oldestAt: items[0]?.capturedAt ?? null, oldestAgeMs: items[0]?.ageMs ?? null, lastRecoveredAt: meta.lastRecoveredAt, items }
})

app.get('/api/hop-den/:seq', async (req: FastifyRequest): Promise<HopDenDetailResponse> => {
  if (!/^\d{1,15}$/.test((req.params as { seq: string }).seq)) throw new HttpError(404, NOT_FOUND)
  const svc = await bffToken()
  const { filter, names, whole } = await readable(svc, req.user)
  const [row] = await gw(svc, `/data/hop_den?select=*&seq=eq.${(req.params as { seq: string }).seq}${filter ? `&${filter}` : ''}`) as HopDenFullRow[]
  const check = row && await kiem(gw, svc, row.seq)
  if (!check) throw new HttpError(404, NOT_FOUND)
  const sealed = row.noi_dung ?? {}
  const limit = whole(row.quy_trinh) ? null : sealed.gioiHan ?? (await limitsOf(svc, [row]))(row, Object.keys(sealed.thietBi ?? {}))
  const body = limit ? limited(sealed, limit) : sealed
  // The record is told without the address of its case rather than not at all.
  const links = await app.caseLinks(req.user, [row.process_instance_id]).catch((err: unknown) => { req.log.warn({ err }, 'address of a sealed case unavailable'); return null })
  return { seq: row.seq, at: row.at, decidedAt: body.decidedAt ?? row.at, processInstanceId: row.process_instance_id, process: names.get(row.quy_trinh) ?? await GONE(),
    title: body.request?.title ?? null, decision: row.quyet_dinh, by: { username: row.nguoi, name: body.decider?.name ?? row.nguoi }, href: links?.cases.get(row.process_instance_id) ?? null,
    step: body.step ?? null, xacThuc: body.xacThuc ?? null, thietBi: body.thietBi ?? null, body, qr: await QRCode.toDataURL(canCuUrl(row.seq), { margin: 1, width: 240, errorCorrectionLevel: 'M' }),
    check: { bamKhop: check.bam_khop, soKhop: check.so_khop, chuoiKhop: check.chuoi_khop, dauSo: check.dau_so } }
})

// The organization at a date and today, both read with the user's own token (row-level security decides what they see).
app.get('/api/theo-ngay', async (req: FastifyRequest): Promise<TheoNgayResponse> => {
  guard(req)
  const ngay = (req.query as { ngay?: unknown }).ngay
  const valid = typeof ngay === 'string' && realDate(ngay)
  const today = vnToday()
  if (!valid || ngay < '2000-01-01' || ngay > today) throw new HttpError(400, BAD_DATE)
  const at = (d: string): Promise<unknown> => gw(req.user.token, '/data/rpc/ekg_tai_ngay', { method: 'POST', body: { p: { ngay: d } } })
  const [atDate, homNay] = await orDown(DOWN_DATE, () => Promise.all([at(ngay), at(today)]), BAD_DATE)
  return { ngay: atDate, homNay }
})
}
