// SPDX-License-Identifier: Apache-2.0
// The risk bulletin for the person signed in (docs/API_REFERENCE.md): the leaders and the heads of a unit get the items
// they may see and a summary; anyone else an empty answer, so the overview simply shows nothing.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { isSystemAdmin } from '../system/status.ts'
import { standIns, type StandIn } from '../requests/holders.ts'
import { keyOf } from '../requests/instances.ts'
import { processName } from '../workflow/forms.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { OVERDUE_HOURS } from '../insights/operations.ts'
import { highest } from './format.ts'
import { readyNow, templateSummary } from './narrate.ts'
import { vnDate, vnToday } from './dates.ts'
import { T } from './thresholds.ts'
import { LEADERS, assetWindow, bulletinOf, forViewer, overdueItems, sortItems, viewerOf } from './ban-tin.ts'
import { theOf, type ViecTre } from '../tro-ly/the-ban-tin.ts'
import { plain } from '../integrations/chat-notify.ts'
import { shownVariables } from '../workspaces/shown.ts'
import type {
  BanTinDaKiemTraResponse,
  BanTinDaXuLy,
  BanTinGiaoTamListResponse,
  BanTinGiaoTamResponse,
  BanTinGuiResponse,
  BanTinNhacRecipient,
  BanTinTomTatResponse,
  BanTinNhacResponse,
  BanTinNhacXemResponse,
  BanTinResponse,
  BulletinData,
  BulletinItem,
  BulletinViewer,
  GwClient,
  OverdueTaskRow,
  ProcessDefinitionSummary,
  UnitRef,
} from './types.ts'

const NOTHING: BanTinResponse = { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false, daXuLy: [] }
const UNITS = '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv'
const HOUR = 3_600_000
const enc = encodeURIComponent
// Flowable's documented maximum page size.
const QUERY_LIMIT = 1000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i // a definition id Flowable left without its key
const NHAC_LIST_LIMIT = 3

type WaitingTask = OverdueTaskRow & {
  id: string
  processInstanceId: string
  initiator: unknown // who sent the case, and so never decides it
  groups: string[]
  users: string[]
}

type TicketDbRow = {
  id: number | string
  nguon_nhan: string
  phong_ban: string
  don_vi: string
  trang_thai: string
  tao_luc: string
  doi_luc: string
  gui_loi?: string | null
  loi_nhan?: string | null
  ly_do?: { loai?: string | null; goc?: { donVi?: string | null } | null } | null
}

type NhacTaskLike = Pick<OverdueTaskRow, 'name' | 'createTime' | 'variables'>

const titleOf = (t: NhacTaskLike): string => (t.variables?.find((v) => v.name === 'title')?.value as string | undefined) || t.name
const waitDaysOf = (t: NhacTaskLike, now: number): number => Math.max(0, Math.floor((now - Date.parse(t.createTime)) / (24 * HOUR)))

// Builds one concise Mattermost DM tailored strictly to the overdue tasks a single recipient may act on.
// 1 task -> direct link "Mở hồ sơ"; multiple tasks -> up to 3 oldest + remaining count + "Mở Việc cần làm tại bước này"
// (when both processKey and stepKey are filterable) or "Mở Việc cần làm" fallback.
export function nhacMessage({ sender, process, step, processKey, stepKey, tasks, now = Date.now(), publicUrl }: {
  sender: string
  process: string
  step: string
  processKey?: string
  stepKey?: string
  tasks: Array<NhacTaskLike & { id: string }>
  now?: number
  publicUrl?: string
}): string {
  const sorted = [...tasks].sort((a, b) => (Date.parse(a.createTime) || 0) - (Date.parse(b.createTime) || 0) || String(a.id).localeCompare(String(b.id)))
  const base = String(publicUrl ?? '').replace(/\/+$/, '')
  if (sorted.length === 1) {
    const t0 = sorted[0]
    const days = waitDaysOf(t0, now)
    return [
      `${plain(sender)} nhắc: 1 hồ sơ "${plain(process)}" chờ bạn ở bước "${plain(step)}" đã ${days} ngày:`,
      `- ${plain(titleOf(t0), 90)} (${days} ngày)`,
      `[Mở hồ sơ](${base}/#/viec/${enc(t0.id)})`,
    ].join('\n')
  }
  const shown = sorted.slice(0, NHAC_LIST_LIMIT)
  const rest = sorted.length - shown.length
  const maxDays = waitDaysOf(sorted[0], now)
  const canFilterStep = Boolean(processKey && !UUID.test(processKey) && stepKey)
  const link = canFilterStep
    ? `[Mở Việc cần làm tại bước này](${base}/#/viec?quy-trinh=${enc(processKey!)}&buoc=${enc(stepKey!)})`
    : `[Mở Việc cần làm](${base}/#/viec)`
  return [
    `${plain(sender)} nhắc: ${sorted.length} hồ sơ "${plain(process)}" chờ bạn ở bước "${plain(step)}" (lâu nhất ${maxDays} ngày):`,
    ...shown.map((t) => `- ${plain(titleOf(t), 90)} (chờ ${waitDaysOf(t, now)} ngày)`),
    ...(rest > 0 ? [`Còn ${rest} hồ sơ quá hạn khác.`] : []),
    link,
  ].join('\n')
}

// The items one reader may see today and the graph's sync state. The chat bot reads the same, once per channel.
export async function readBulletin({ gw, svc, viewer, units, today, now = Date.now() }: {
  gw: GwClient
  svc: string
  viewer: BulletinViewer
  units: UnitRef[]
  today: string
  now?: number
}): Promise<{ items: BulletinItem[]; state: BulletinData['state']; checked: Array<{ item: BulletinItem; at: string; nguoi: string; ly_do: string }> }> {
  const groups = viewer.leader ? null : units.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const [data, tasks, defs, checked, files, registered, ticketRows] = await Promise.all([
    gw(svc, '/data/rpc/ekg_ban_tin', { method: 'POST', body: { p: assetWindow(today) } }) as Promise<BulletinData>,
    // An administrator who heads no unit has no reviews to wait on: no group, no query (an empty filter would read them all).
    groups?.length === 0 ? { data: [] as OverdueTaskRow[] } : gw(svc, '/workflow/query/tasks', { method: 'POST', body: { createdBefore: new Date(now - OVERDUE_HOURS * 3_600_000).toISOString(), withoutCategory: true,
      size: QUERY_LIMIT, ...(groups && { candidateGroupIn: groups }) } }) as Promise<{ data: OverdueTaskRow[] }>,
    newestDefinitions<ProcessDefinitionSummary>(gw, svc),
    // Leaders-only items a leader marked as checked (POST /api/ban-tin/da-kiem-tra) leave the bulletin.
    gw(svc, '/data/ban_tin_da_xem?select=key,at,nguoi,ly_do') as Promise<Array<{ key: string; at: string; nguoi: string; ly_do: string }>>,
    gw(svc, '/data/nguon_ngoai?kieu=eq.tep&select=slug,ten,don_vi,doc_luc') as Promise<Array<{ slug: string; ten: string; don_vi: string; doc_luc: string }>>,
    gw(svc, '/data/ekg_nguon?view=like.ngoai_*&select=view,trang_thai') as Promise<Array<{ view: string; trang_thai: string }>>,
    gw(svc, `/data/phieu_du_lieu?or=(trang_thai.in.(cho-xac-nhan,dang-ap-dung,da-gui,gui-loi),and(trang_thai.eq.tu-choi,doi_luc.gte.${enc(new Date(now - T.phieuQuaHanDays * 86_400_000).toISOString())}))&select=id,nguon_nhan,phong_ban,don_vi,trang_thai,tao_luc,doi_luc,gui_loi,loi_nhan,ly_do`) as Promise<TicketDbRow[]>,
  ])
  const refusedIds = ticketRows.filter((r) => r.trang_thai === 'tu-choi' && r.ly_do?.loai === 'ho-so').map((r) => r.id)
  const refusedLog = refusedIds.length
    ? await gw(svc, `/data/phieu_du_lieu_nhat_ky?phieu_id=in.(${refusedIds.join(',')})&trang_thai=eq.tu-choi&select=phieu_id,boi&order=luc`) as Array<{ phieu_id: number | string; boi: string }>
    : []
  const refusedBy = new Map(refusedLog.map((l) => [l.phieu_id, l.boi]))
  const state = new Map(registered.map((r) => [r.view, r.trang_thai]))
  const fileRows = files.map((f) => ({ slug: f.slug, ten: f.ten, donVi: f.don_vi, docLuc: f.doc_luc, dangKy: state.get(`ngoai_${f.slug}`) ?? 'chua-dang-ky' }))
  const tickets = ticketRows.map((r) => ({ id: r.id, nguon: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi, trangThai: r.trang_thai, taoLuc: r.tao_luc,
    doiLuc: r.doi_luc, guiLoi: r.gui_loi, loiNhan: r.loi_nhan ?? null, loaiLyDo: r.ly_do?.loai ?? null,
    tuChoiBoi: refusedBy.get(r.id) ?? null, goc: r.ly_do?.goc?.donVi ?? null }))
  const done = new Map(checked.map((r) => [r.key, r]))
  const names = new Map(defs.map((d) => [d.key, processName(d) as string]))
  // A review waits on a group: an assigned task is a requester's supplement step, a system process is the graph's own.
  const reviews = tasks.data.filter((t) => !t.assignee && !isSystemProcess(t.processDefinitionId))
  const all = sortItems([...forViewer(bulletinOf({ data: { ...data, files: fileRows, tickets }, today }), viewer), ...overdueItems(reviews, { now, names })])
  return { items: all.filter((i) => !done.has(i.key)), state: data.state,
    checked: all.flatMap((item) => { const r = done.get(item.key); return r && vnDate(r.at) === today ? [{ item, at: r.at, nguoi: r.nguoi, ly_do: r.ly_do }] : [] }) }
}

export function banTinRoutes(app: FastifyInstance, ctx: Ctx & { today?: () => string }): void {
const { gw, bffToken, idp, narrateBulletin, shown, recordName, today = vnToday } = ctx

async function bulletinFor(req: FastifyRequest) {
  const svc = await bffToken()
  const units = await gw(svc, UNITS) as UnitRef[]
  const viewer = viewerOf(req.user.roles, units)
  if (!viewer.leader && !viewer.heads.length && !viewer.admin) return null
  const { items, state, checked } = await readBulletin({ gw, svc, viewer, units, today: today() })
  return { svc, units, viewer, items, state, checked, level: highest(items.map((i) => i.level)) }
}

// gon=1: the items only, without the AI summary and what can be done about late reviews (the assistant reads them to prepare a reminder).
app.get('/api/ban-tin', async (req: FastifyRequest): Promise<BanTinResponse> => {
  const found = await bulletinFor(req)
  if (!found) return NOTHING
  const { viewer, items, state, checked, level } = found
  const told = { level, factors: items }
  const short = (req.query as { gon?: unknown } | undefined)?.gon === '1'
  const wanted = items.length > 0 && !short
  const [ready, late, daXuLy] = await Promise.all([wanted ? readyNow(narrateBulletin(told)) : null, wanted ? lateWork(req, found) : new Map<string, ViecTre>(),
    Promise.all(checked.map(async ({ item, at, nguoi, ly_do }): Promise<BanTinDaXuLy> => ({ key: item.key, ketLuan: theOf(item, viewer).ketLuan, nguoi: nguoi === req.user.username ? 'Bạn' : await recordName(nguoi), luc: at, lyDo: ly_do, cuaToi: nguoi === req.user.username })))])
  return { level, items, the: items.map((i) => theOf(i, viewer, late.get(i.key))), summary: wanted ? ready ?? { text: templateSummary(told), by: 'template' } : null, ...(wanted && !ready && { dangViet: true as const }),
    syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error), daXuLy }
})

// The model's sentence about the items, for a page that already shows them.
app.get('/api/ban-tin/tom-tat', async (req: FastifyRequest): Promise<BanTinTomTatResponse> => {
  const found = await bulletinFor(req)
  return { summary: found?.items.length ? await narrateBulletin({ level: found.level, factors: found.items }) : null }
})

// "Gửi bản tin ngay" for the system administrators: the new items go to chat now instead of at 7:30.
app.post('/api/admin/ban-tin/gui', async (req: FastifyRequest): Promise<BanTinGuiResponse> => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  if (!app.chat) throw new HttpError(409, 'Chat chưa được bật trên máy chủ này')
  try {
    return { posts: await app.chat.bulletin({ run: new Date().toISOString() }) }
  } catch (e) {
    req.log.error({ err: e, detail: (e as { detail?: unknown }).detail }, 'bulletin to chat failed')
    throw new HttpError(502, 'Chưa gửi được bản tin, hãy xem nhật ký máy chủ')
  }
})

// The cards' buttons (spec AI làm giúp, K2). Nothing runs until a person presses and confirms; each acts only on an item the
// presser sees in their own bulletin right now, and every message goes through the chat outbox. A reminder stands there with its tasks,
// so it arrives on the task itself without chat too (requests/reminders.ts, D63).
const PUBLIC_URL = String(process.env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
const LIMIT = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }
const GONE = 'Mục này không còn trong bản tin của bạn'
const isLeader = (req: FastifyRequest): boolean => req.user.roles.includes(LEADERS)

async function itemFor(req: FastifyRequest, key: unknown): Promise<{ svc: string; units: UnitRef[]; viewer: BulletinViewer; item: BulletinItem }> {
  const svc = await bffToken()
  const units = await gw(svc, UNITS) as UnitRef[]
  const viewer = viewerOf(req.user.roles, units)
  if (!viewer.leader && !viewer.heads.length) throw new HttpError(404, GONE)
  const { items } = await readBulletin({ gw, svc, viewer, units, today: today() })
  const item = items.find((i) => i.key === key)
  if (!item) throw new HttpError(404, GONE)
  return { svc, units, viewer, item }
}

type Found = { svc: string; units: UnitRef[]; viewer: BulletinViewer; item: BulletinItem }
// The waiting reviews behind an overdue item, as the bulletin counted them, with who may decide each. Each is named as the step
// it waits at may read it, for those reminded of it and for the leaders who hand it over. cap: no more than the first so many.
async function waitingOf({ svc, units, viewer, item }: Found, cap = 2000): Promise<WaitingTask[]> {
  if (item.code !== 'overdue') throw new HttpError(422, 'Mục này không có hồ sơ đang chờ')
  const f = item.facts as { processKey: string; stepKey: string; process: string; step: string }
  const groups = viewer.leader ? null : units.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const body = { ...(UUID.test(f.processKey) ? { processDefinitionId: f.processKey } : { processDefinitionKey: f.processKey }), taskDefinitionKey: f.stepKey,
    createdBefore: new Date(Date.now() - OVERDUE_HOURS * HOUR).toISOString(), withoutCategory: true, includeProcessVariables: true, ...(groups && { candidateGroupIn: groups }) }
  // Every page, like the inbox: the bulletin counts all overdue reviews, so the list behind it must not stop at 100.
  // shortcut: stops at 2000 tasks, as the inbox does.
  const data: Array<OverdueTaskRow & { id: string; processInstanceId: string }> = []
  for (let start = 0; start < cap; start += 100) {
    const page = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, start, size: Math.min(100, cap) } }) as { data: Array<OverdueTaskRow & { id: string; processInstanceId: string }> }
    data.push(...page.data)
    if (page.data.length < 100) break
  }
  return Promise.all(data.filter((t) => !t.assignee).map(async (t) => {
    const links = (await gw(svc, `/workflow/runtime/tasks/${enc(t.id)}/identitylinks`) as Array<{ type?: string; group?: string; user?: string }>).filter((l) => l.type === 'candidate')
    const initiator = t.variables?.find((v) => v.name === 'initiator')?.value
    const variables = shownVariables(await shown.atStep(t.processDefinitionId, t.taskDefinitionKey), t.processInstanceId, t.variables)
    return { ...t, variables, initiator, groups: links.filter((l) => l.group).map((l) => l.group!), users: links.filter((l) => l.user).map((l) => l.user!) }
  }))
}

// Who holds a role, and whether they can sign in: a locked account keeps its roles, but nothing is asked of it.
type Account = { username: string; enabled?: boolean }
type Holders = (role: string) => Promise<Map<string, boolean>>
const holders: Holders = async (role) => {
  const res = await idp<Account[]>(`/roles/${enc(role)}/users?first=0&max=200`)
  if (res.status === 404) return new Map()
  if (res.status !== 200) throw new Error(`holders of ${role}: HTTP ${res.status}`)
  return new Map(res.body.map((u) => [u.username, u.enabled !== false]))
}
// Each role is asked for once.
const once = (read: Holders): Holders => {
  const known = new Map<string, ReturnType<Holders>>()
  return (role) => { if (!known.has(role)) known.set(role, read(role)); return known.get(role)! }
}
async function canSignIn(username: string): Promise<boolean> {
  const res = await idp<Account[]>(`/users?username=${enc(username)}&exact=true`)
  if (res.status !== 200) throw new Error(`account of ${username}: HTTP ${res.status}`)
  return res.body.some((u) => u.username === username && u.enabled !== false)
}

const toOutbox = (svc: string, rows: Array<{ key: string; target: string; message: string; viec?: string[]; nguoi_nhac?: string; status?: 'pending' | 'skipped' }>): Promise<Array<{ key: string; target?: string }>> => (rows.length
  ? gw(svc, '/data/chat_outbox', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: rows }) as Promise<Array<{ key: string; target?: string }>>
  : [] as unknown as Promise<Array<{ key: string; target?: string }>>)

function reasonOf(body: unknown): string {
  const lyDo = typeof (body as { lyDo?: unknown } | null | undefined)?.lyDo === 'string' ? (body as { lyDo: string }).lyDo.trim() : ''
  if (lyDo.length < 3 || lyDo.length > 500) throw new HttpError(422, 'Hãy ghi lý do (3 đến 500 ký tự)')
  return lyDo
}

// Everybody but the presser who may decide one of the waiting reviews, with those that wait for them. Nobody decides what they sent.
async function remindable(tasks: WaitingTask[], presser: string, holders: Holders): Promise<Map<string, WaitingTask[]>> {
  const groupHolders = new Map<string, string[]>()
  for (const g of new Set(tasks.flatMap((t) => t.groups))) groupHolders.set(g, [...await holders(g)].flatMap(([u, active]) => (active ? u : [])))
  // Scope overdue tasks strictly per recipient: dynamic per-unit steps share one card, so each approver sees only their own queue.
  const byUser = new Map<string, WaitingTask[]>()
  for (const t of tasks) {
    const eligible = new Set(t.users)
    for (const g of t.groups) for (const u of groupHolders.get(g) ?? []) eligible.add(u)
    eligible.delete(presser)
    eligible.delete(t.initiator as string)
    for (const u of eligible) {
      if (!byUser.has(u)) byUser.set(u, [])
      byUser.get(u)!.push(t)
    }
  }
  return byUser
}

type StaffRow = { ma_cb: string; ho_ten: string; don_vi: string; chuc_vu?: string | null }
const staffOf = (svc: string): Promise<StaffRow[]> => gw(svc, '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi,chuc_vu') as Promise<StaffRow[]>
// The names for a screen; without them the accounts stand in.
const staffNames = async (svc: string): Promise<Map<string, string>> => {
  const staff = await staffOf(svc).catch(() => [])
  return new Map((Array.isArray(staff) ? staff : []).map((p) => [p.ma_cb, p.ho_ten]))
}
// One message per person, item and day.
const remindKey = (item: string, username: string, day: string): string => `nhac:${item}:${username}:${day}`

// What this reader can do about each late step, so that no button is offered which would only answer "nobody to remind". A step
// whose people cannot be read right now offers neither.
// shortcut: looks at the first 20 reviews of a step to find somebody else.
async function lateWork(req: FastifyRequest, { svc, units, viewer, items }: Omit<Found, 'item'> & { items: BulletinItem[] }): Promise<Map<string, ViecTre>> {
  const late = items.filter((i) => i.code === 'overdue')
  if (!late.length) return new Map()
  const { username, roles } = req.user
  const ask = once(holders)
  const before = { createdBefore: new Date(Date.now() - OVERDUE_HOURS * HOUR).toISOString(), withoutCategory: true, size: QUERY_LIMIT }
  const waiting = (filter: Record<string, unknown>) => gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...before, ...filter } }) as Promise<{ data: Array<OverdueTaskRow & { id: string }> }>
  const own = await Promise.all([waiting({ candidateUser: username }), ...(roles.length ? [waiting({ candidateGroupIn: roles })] : [])])
    .then((found) => [...new Map(found.flatMap((r) => r.data).filter((t) => !t.assignee).map((t) => [t.id, t])).values()], () => [])
  return new Map(await Promise.all(late.map(async (item): Promise<[string, ViecTre]> => {
    const f = item.facts as { processKey: string; stepKey: string }
    const cuaToi = own.filter((t) => t.taskDefinitionKey === f.stepKey && (keyOf(t.processDefinitionId) ?? t.processDefinitionId) === f.processKey).length
    try {
      const tasks = await waitingOf({ svc, units, viewer, item }, 20)
      const others = await remindable(tasks, username, ask)
      // The leader may take over what they neither sent nor hold; only without such a case is anybody else looked for.
      const giaoTam = viewer.leader && (tasks.some((t) => t.initiator !== username && !own.some((o) => o.id === t.id)) || (await receivers({ svc, units, tasks }, username, ask)).some((p) => p.viec.length > 0))
      return [item.key, { cuaToi, nhac: others.size > 0, giaoTam }]
    } catch (err) {
      req.log.warn({ err, item: item.key }, 'who decides a late step is unavailable')
      return [item.key, { cuaToi, nhac: false, giaoTam: false }]
    }
  })))
}

// Who the reminder would reach, for the reader to see before sending it.
app.get('/api/ban-tin/nhac', async (req: FastifyRequest): Promise<BanTinNhacXemResponse> => {
  const found = await itemFor(req, (req.query as { key?: unknown }).key)
  const byUser = await remindable(await waitingOf(found), req.user.username, holders)
  const names = await staffNames(found.svc)
  const keyed = [...byUser.keys()].sort().map((u) => ({ key: remindKey(found.item.key, u, today()), entry: { username: u, ten: names.get(u) || u, soHoSo: byUser.get(u)!.length } }))
  const told = new Set((keyed.length ? await gw(found.svc, `/data/chat_outbox?select=key&key=in.(${keyed.map((k) => enc(`"${k.key.replace(/["\\]/g, '\\$&')}"`)).join(',')})`) as Array<{ key: string }> : []).map((r) => r.key))
  return { nguoiNhan: keyed.filter((k) => !told.has(k.key)).map((k) => k.entry), daNhac: keyed.filter((k) => told.has(k.key)).map((k) => k.entry), kenh: app.chat ? 'Mattermost' : null }
})

app.post('/api/ban-tin/nhac', LIMIT, async (req: FastifyRequest): Promise<BanTinNhacResponse> => {
  const kenh = app.chat ? 'Mattermost' as const : null
  const found = await itemFor(req, (req.body as { key?: unknown } | undefined)?.key)
  const byUser = await remindable(await waitingOf(found), req.user.username, holders)
  const recipients = [...byUser.keys()].sort()
  if (!recipients.length) {
    return {
      daGui: 0,
      trangThai: 'khong-co-nguoi-nhan',
      soHoSo: 0,
      daNhacTruocDo: 0,
      kenh,
      nguoiNhan: [],
      daNhac: [],
      thongBao: 'Không có người duyệt nào khác để nhắc.',
    }
  }
  const names = await staffNames(found.svc)
  const f = found.item.facts as { process: string; step: string; processKey: string; stepKey: string }
  const sender = names.get(req.user.username) ?? req.user.username
  const now = Date.now()
  const day = today()
  // One message per person, item and day in chat_outbox: pressing again the same day inserts nothing for that person. Without chat the
  // row waits for nothing: a chat switched on later must not send it.
  const rows = recipients.map((u) => ({
    key: remindKey(found.item.key, u, day),
    target: `dm:${u}`,
    message: nhacMessage({
      sender,
      process: f.process,
      step: f.step,
      processKey: f.processKey,
      stepKey: f.stepKey,
      tasks: byUser.get(u)!,
      now,
      publicUrl: PUBLIC_URL,
    }),
    viec: byUser.get(u)!.map((t) => t.id),
    nguoi_nhac: isLeader(req) ? 'Ban Giám đốc' : sender,
    status: kenh ? 'pending' as const : 'skipped' as const,
  }))
  const written = await toOutbox(found.svc, rows)
  const userByKey = new Map(rows.map((r, i) => [r.key, recipients[i]]))
  const queuedUsers = new Set((Array.isArray(written) ? written : [])
    .map((r) => (r.target ? String(r.target).replace(/^dm:/, '') : userByKey.get(r.key)))
    .filter(Boolean as unknown as (u: string | undefined) => u is string))
  const newlyQueued = recipients.filter((u) => queuedUsers.has(u))
  const alreadyReminded = recipients.filter((u) => !queuedUsers.has(u))
  // Distinct overdue tasks covered by the newly queued reminders (never double-counted across shared approvers).
  const coveredIds = new Set<string>()
  for (const u of newlyQueued) for (const t of byUser.get(u) ?? []) coveredIds.add(t.id)
  const soHoSo = coveredIds.size
  const toEntry = (u: string): BanTinNhacRecipient => ({ username: u, ten: names.get(u) || u, soHoSo: byUser.get(u)!.length })
  const nguoiNhan = newlyQueued.map(toEntry)
  const daNhac = alreadyReminded.map(toEntry)
  const daGui = newlyQueued.length
  const daNhacTruocDo = alreadyReminded.length
  const where = `Lời nhắc đã hiện trên việc của họ${kenh ? ' và đang được gửi qua Chat' : ''}.`
  let trangThai: BanTinNhacResponse['trangThai'], thongBao: string
  if (daGui === 0) {
    trangThai = 'da-nhac-hom-nay'
    thongBao = `Hôm nay ${namesOf(daNhac)} đã được nhắc rồi.`
  } else if (daNhacTruocDo === 0) {
    trangThai = 'da-xep-hang'
    thongBao = `Bạn đã nhắc ${namesOf(nguoiNhan)} về ${soHoSo} hồ sơ quá hạn. ${where}`
  } else {
    trangThai = 'da-xep-hang-mot-phan'
    thongBao = `Bạn đã nhắc ${namesOf(nguoiNhan)} về ${soHoSo} hồ sơ quá hạn. ${where} Hôm nay ${namesOf(daNhac)} đã được nhắc rồi.`
  }
  return { daGui, trangThai, soHoSo, daNhacTruocDo, kenh, nguoiNhan, daNhac, thongBao }
})

// Up to three by name, then how many more.
const namesOf = (people: BanTinNhacRecipient[]): string => people.slice(0, NHAC_LIST_LIMIT).map((p) => p.ten).join(', ') + (people.length > NHAC_LIST_LIMIT ? ` và ${people.length - NHAC_LIST_LIMIT} người khác` : '')

// Who a leader may hand reviews to (D68), worked out for each case: the heads of units first, then the leaders, the one pressing among
// them, then the staff of the unit whose head holds the step. A case never goes to whoever sent it, nor to somebody who may decide it
// already, and nothing goes to an account that cannot sign in. viec: what this person may take; the rest says why the others are not.
type Receiver = Omit<BanTinGiaoTamListResponse['goiY'][number], 'toi'> & { xet: string[]; khoa: boolean; daGui: string[]; dangGiu: string[] }
const RANK: Receiver['nhom'][] = ['truong', 'bgd', 'nhan-vien']
async function receivers({ svc, units, tasks }: { svc: string; units: UnitRef[]; tasks: WaitingTask[] }, presser: string, holders: Holders): Promise<Receiver[]> {
  const heads = units.filter((u) => u.nhom_truong && u.nhom_truong !== LEADERS)
  const inRole = new Map(await Promise.all([...new Set([LEADERS, ...heads.map((u) => u.nhom_truong!), ...tasks.flatMap((t) => t.groups)])].map(async (r) => [r, await holders(r)] as const)))
  const staff = new Map((await staffOf(svc)).map((p) => [p.ma_cb, p]))
  const person = (username: string, nhom: Receiver['nhom'], where: string, active: boolean, of: WaitingTask[]): Receiver => {
    const own = (t: WaitingTask) => t.initiator === username, holds = (t: WaitingTask) => t.users.includes(username) || t.groups.some((g) => inRole.get(g)!.get(username))
    const ids = (keep: (t: WaitingTask) => boolean) => of.filter(keep).map((t) => t.id)
    return { username, ten: staff.get(username)?.ho_ten ?? username, ly: [staff.get(username)?.chuc_vu?.trim(), where].filter(Boolean).join(' · '), nhom, khoa: !active,
      xet: ids(() => true), daGui: ids(own), dangGiu: ids((t) => !own(t) && holds(t)), viec: active ? ids((t) => !own(t) && !holds(t)) : [] }
  }
  const found = new Map<string, Receiver>()
  for (const u of heads) for (const [username, active] of inRole.get(u.nhom_truong!)!) {
    if (!found.has(username)) found.set(username, person(username, 'truong', heads.filter((x) => inRole.get(x.nhom_truong!)!.has(username)).map((x) => x.ten).join(', '), active, tasks))
  }
  for (const [username, active] of inRole.get(LEADERS)!) if (!found.has(username)) found.set(username, person(username, 'bgd', 'Ban Giám đốc', active, tasks))
  const others = await Promise.all([...staff.values()].map(async (p) => {
    const unit = heads.find((u) => u.ma_dv === p.don_vi), of = unit && !found.has(p.ma_cb) ? tasks.filter((t) => t.groups.includes(unit.nhom_truong!)) : []
    return of.length ? [person(p.ma_cb, 'nhan-vien', unit!.ten!, await canSignIn(p.ma_cb), of)] : []
  }))
  return [...found.values(), ...others.flat()]
    .sort((a, b) => RANK.indexOf(a.nhom) - RANK.indexOf(b.nhom) || Number(b.username === presser) - Number(a.username === presser) || a.ten.localeCompare(b.ten, 'vi'))
}

async function handOver(req: FastifyRequest, key: unknown): Promise<Found & { tasks: WaitingTask[]; people: Receiver[] }> {
  if (!isLeader(req)) throw new HttpError(403, 'Chỉ Ban Giám đốc được giao tạm')
  const found = await itemFor(req, key)
  const tasks = await waitingOf(found)
  return { ...found, tasks, people: await receivers({ ...found, tasks }, req.user.username, once(holders)) }
}

app.get('/api/ban-tin/giao-tam', async (req: FastifyRequest): Promise<BanTinGiaoTamListResponse> => {
  const { svc, tasks, people } = await handOver(req, (req.query as { key?: unknown }).key)
  const [now, names, deciders] = await Promise.all([
    standIns(gw as Parameters<typeof standIns>[0], svc, tasks.map((t) => t.id)).catch((err: unknown) => { req.log.warn({ err }, 'who has the cases for now is unavailable'); return new Map<string, StandIn>() }),
    staffNames(svc), remindable(tasks, '', once(holders))])
  const toi = (p: Receiver) => (p.username === req.user.username ? { toi: true as const } : {})
  const why = (p: Receiver, vi: 'gui' | 'giu' | 'khoa', viec: string[]) => (viec.length ? [{ ten: p.ten, vi, viec, ...toi(p) }] : [])
  return {
    viec: tasks.map((t) => { const s = now.get(t.id); return { id: t.id, tieuDe: titleOf(t), soNgay: Math.floor((Date.now() - Date.parse(t.createTime)) / (24 * HOUR)),
      dangGiu: [...deciders].flatMap(([u, list]) => (u !== s?.username && list.includes(t) ? names.get(u) ?? u : [])), daGiao: s ? { ten: s.name, luc: s.at } : null } }),
    goiY: people.filter((p) => p.viec.length).map((p) => ({ username: p.username, ten: p.ten, ly: p.ly, nhom: p.nhom, viec: p.viec, ...toi(p) })),
    vang: people.flatMap((p) => (p.khoa ? why(p, 'khoa', p.xet) : [...why(p, 'gui', p.daGui), ...why(p, 'giu', p.dangGiu)])),
  }
})

app.post('/api/ban-tin/giao-tam', LIMIT, async (req: FastifyRequest): Promise<BanTinGiaoTamResponse> => {
  const lyDo = reasonOf(req.body)
  const { svc, item, tasks, people } = await handOver(req, (req.body as { key?: unknown } | undefined)?.key)
  const to = people.find((p) => p.username === (req.body as { username?: unknown } | undefined)?.username)
  if (!to || to.khoa) throw new HttpError(422, 'Hãy chọn một người trong danh sách gợi ý')
  const ids = new Set(Array.isArray((req.body as { viec?: unknown } | undefined)?.viec) ? (req.body as { viec: string[] }).viec : [])
  const chosen = tasks.filter((t) => ids.has(t.id))
  if (!chosen.length || chosen.length !== ids.size) throw new HttpError(422, 'Hãy chọn hồ sơ trong mục này')
  const who = to.username === req.user.username ? 'Bạn' : to.ten
  if (to.daGui.some((id) => ids.has(id))) throw new HttpError(422, `${who} đã gửi một hồ sơ bạn chọn nên không tự quyết định được. Hãy chọn người khác`)
  // Somebody a case was already given to by name is no refusal: pressing again after an answer that got lost finishes the same hand-over.
  const given = (t: WaitingTask) => t.users.includes(to.username)
  if (chosen.some((t) => to.dangGiu.includes(t.id) && !given(t))) throw new HttpError(422, `${who} đang giữ một hồ sơ bạn chọn rồi. Hãy chọn người khác`)
  if (!chosen.every((t) => to.viec.includes(t.id) || given(t))) throw new HttpError(422, `${who} chỉ nhận được hồ sơ của phòng mình. Hãy chọn người khác`)
  // One stand-in at a time: whoever had it before no longer does, once the new one has it.
  const before = await standIns(gw as Parameters<typeof standIns>[0], svc, chosen.map((t) => t.id))
  for (const t of chosen) {
    if (!t.users.includes(to.username)) await gw(svc, `/workflow/runtime/tasks/${enc(t.id)}/identitylinks`, { method: 'POST', body: { user: to.username, type: 'candidate' } })
  }
  // Before the log: when this fails, pressing again finds the same person to take it from.
  for (const [id, { username }] of before) {
    if (username !== to.username) await gw(svc, `/workflow/runtime/tasks/${enc(id)}/identitylinks/users/${enc(username)}/candidate`, { method: 'DELETE' })
  }
  await gw(svc, '/data/giao_tam', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: chosen.map((t) => ({ task_id: t.id, process_instance_id: t.processInstanceId, nguoi_giao: req.user.username, nguoi_nhan: to.username, ly_do: lyDo })) })
  if (app.chat && to.username !== req.user.username) {
    const f = item.facts as { process: string; step: string }
    await toOutbox(svc, [{ key: `giao-tam:${item.key}:${to.username}:${Date.now()}`, target: `dm:${to.username}`,
      message: `${plain(await recordName(req.user.username))} giao tạm cho bạn ${chosen.length} hồ sơ "${plain(f.process)}" ở bước "${plain(f.step)}". Lý do: ${plain(lyDo, 300)}. Mở Việc cần làm: ${PUBLIC_URL}/#/viec` }])
      .catch((err) => req.log.error({ err }, 'hand-over message not queued'))
  }
  return { daGiao: chosen.length }
})

app.post('/api/ban-tin/da-kiem-tra', LIMIT, async (req: FastifyRequest): Promise<BanTinDaKiemTraResponse> => {
  if (!isLeader(req)) throw new HttpError(403, 'Chỉ Ban Giám đốc được đánh dấu đã kiểm tra')
  const lyDo = reasonOf(req.body)
  const { svc, item } = await itemFor(req, (req.body as { key?: unknown } | undefined)?.key)
  if (!item.leadersOnly) throw new HttpError(422, 'Chỉ đánh dấu được mục dành riêng cho Ban Giám đốc')
  await gw(svc, '/data/ban_tin_da_xem', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: { key: item.key, nguoi: req.user.username, ly_do: lyDo } })
  return { ok: true }
})

// "Hoàn tác": whoever marked the item takes it back the same day; it returns to the bulletin of every leader.
app.post('/api/ban-tin/da-kiem-tra/hoan-tac', LIMIT, async (req: FastifyRequest): Promise<BanTinDaKiemTraResponse> => {
  if (!isLeader(req)) throw new HttpError(403, 'Chỉ Ban Giám đốc được đánh dấu đã kiểm tra')
  const key = (req.body as { key?: unknown } | undefined)?.key
  const removed = typeof key === 'string' && key ? await gw(await bffToken(), `/data/ban_tin_da_xem?key=eq.${enc(key)}&nguoi=eq.${enc(req.user.username)}&at=gte.${enc(`${today()}T00:00:00+07:00`)}`,
    { method: 'DELETE', prefer: 'return=representation' }) as unknown[] : []
  if (!removed?.length) throw new HttpError(404, 'Chỉ người đã đánh dấu hoàn tác được, trong cùng ngày')
  return { ok: true }
})
}
