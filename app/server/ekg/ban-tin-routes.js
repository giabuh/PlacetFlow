// SPDX-License-Identifier: Apache-2.0
// The risk bulletin for the person signed in (docs/API_REFERENCE.md): the leaders and the heads of a unit get the items
// they may see and a summary; anyone else an empty answer, so the overview simply shows nothing.
import { HttpError } from '../errors.js'
import { isSystemAdmin } from '../system/status.js'
import { processName } from '../workflow/forms.js'
import { isSystemProcess } from '../workflow/system.js'
import { OVERDUE_HOURS } from '../insights/operations.js'
import { highest } from './format.js'
import { vnToday } from './dates.js'
import { T } from './thresholds.js'
import { LEADERS, assetWindow, bulletinOf, forViewer, overdueItems, sortItems, viewerOf } from './ban-tin.js'
import { theOf } from '../tro-ly/the-ban-tin.js'
import { plain } from '../integrations/chat-notify.js'

const NOTHING = { level: null, items: [], the: [], summary: null, syncedAt: null, syncError: false }
const UNITS = '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv'
const HOUR = 3_600_000
const enc = encodeURIComponent
// Flowable's documented maximum page size.
const QUERY_LIMIT = 1000

// The items one reader may see today and the graph's sync state. The chat bot reads the same, once per channel.
export async function readBulletin({ gw, svc, viewer, units, today, now = Date.now() }) {
  const groups = viewer.leader ? null : units.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const [data, tasks, defs, checked, files, registered, ticketRows] = await Promise.all([
    gw(svc, '/data/rpc/ekg_ban_tin', { method: 'POST', body: { p: assetWindow(today) } }),
    // An administrator who heads no unit has no reviews to wait on: no group, no query (an empty filter would read them all).
    groups?.length === 0 ? { data: [] } : gw(svc, '/workflow/query/tasks', { method: 'POST', body: { createdBefore: new Date(now - OVERDUE_HOURS * 3_600_000).toISOString(),
      size: QUERY_LIMIT, ...(groups && { candidateGroupIn: groups }) } }),
    gw(svc, '/workflow/repository/process-definitions?latest=true&size=100'),
    // Leaders-only items a leader marked as checked (POST /api/ban-tin/da-kiem-tra) leave the bulletin.
    gw(svc, '/data/ban_tin_da_xem?select=key'),
    gw(svc, '/data/nguon_ngoai?kieu=eq.tep&select=slug,ten,don_vi,doc_luc'),
    gw(svc, '/data/ekg_nguon?view=like.ngoai_*&select=view,trang_thai'),
    gw(svc, `/data/phieu_du_lieu?or=(trang_thai.in.(cho-xac-nhan,dang-ap-dung,da-gui,gui-loi),and(trang_thai.eq.tu-choi,doi_luc.gte.${enc(new Date(now - T.phieuQuaHanDays * 86_400_000).toISOString())}))&select=id,nguon_nhan,phong_ban,don_vi,trang_thai,tao_luc,doi_luc,gui_loi,loi_nhan,ly_do`),
  ])
  const refusedIds = ticketRows.filter((r) => r.trang_thai === 'tu-choi' && r.ly_do?.loai === 'ho-so').map((r) => r.id)
  const refusedLog = refusedIds.length
    ? await gw(svc, `/data/phieu_du_lieu_nhat_ky?phieu_id=in.(${refusedIds.join(',')})&trang_thai=eq.tu-choi&select=phieu_id,boi&order=luc`)
    : []
  const refusedBy = new Map(refusedLog.map((l) => [l.phieu_id, l.boi]))
  const state = new Map(registered.map((r) => [r.view, r.trang_thai]))
  const fileRows = files.map((f) => ({ slug: f.slug, ten: f.ten, donVi: f.don_vi, docLuc: f.doc_luc, dangKy: state.get(`ngoai_${f.slug}`) ?? 'chua-dang-ky' }))
  const tickets = ticketRows.map((r) => ({ id: r.id, nguon: r.nguon_nhan, phongBan: r.phong_ban, donVi: r.don_vi, trangThai: r.trang_thai, taoLuc: r.tao_luc,
    doiLuc: r.doi_luc, guiLoi: r.gui_loi, loiNhan: r.loi_nhan ?? null, loaiLyDo: r.ly_do?.loai ?? null,
    tuChoiBoi: refusedBy.get(r.id) ?? null, goc: r.ly_do?.goc?.donVi ?? null }))
  const done = new Set(checked.map((r) => r.key))
  const names = new Map(defs.data.map((d) => [d.key, processName(d)]))
  // A review waits on a group: an assigned task is a requester's supplement step, a system process is the graph's own.
  const reviews = tasks.data.filter((t) => !t.assignee && !isSystemProcess(t.processDefinitionId))
  const items = sortItems([...forViewer(bulletinOf({ data: { ...data, files: fileRows, tickets }, today }), viewer), ...overdueItems(reviews, { now, names })]).filter((i) => !done.has(i.key))
  return { items, state: data.state }
}

export function banTinRoutes(app, ctx) {
const { gw, bffToken, idp, narrateBulletin, today = vnToday } = ctx

// gon=1: the items only, without the AI summary (the assistant reads them to prepare a reminder).
app.get('/api/ban-tin', async (req) => {
  const svc = await bffToken()
  const units = await gw(svc, UNITS)
  const viewer = viewerOf(req.user.roles, units)
  if (!viewer.leader && !viewer.heads.length && !viewer.admin) return NOTHING
  const { items, state } = await readBulletin({ gw, svc, viewer, units, today: today() })
  const level = highest(items.map((i) => i.level))
  return { level, items, the: items.map((i) => theOf(i, viewer)), summary: items.length && req.query?.gon !== '1' ? await narrateBulletin({ level, factors: items }) : null,
    syncedAt: state?.syncedAt ?? null, syncError: Boolean(state?.error) }
})

// "Gửi bản tin ngay" for the system administrators: the new items go to chat now instead of at 7:30.
app.post('/api/admin/ban-tin/gui', async (req) => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  if (!app.chat) throw new HttpError(409, 'Chat chưa được bật trên máy chủ này')
  try {
    return { posts: await app.chat.bulletin({ run: new Date().toISOString() }) }
  } catch (e) {
    req.log.error({ err: e, detail: e.detail }, 'bulletin to chat failed')
    throw new HttpError(502, 'Chưa gửi được bản tin, hãy xem nhật ký máy chủ')
  }
})

// The cards' buttons (spec AI làm giúp, K2). Nothing runs until a person presses and confirms; each acts only on an item the
// presser sees in their own bulletin right now, and every message goes through the chat outbox.
const PUBLIC_URL = String(process.env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
const LIMIT = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }
const GONE = 'Mục này không còn trong bản tin của bạn'
const isLeader = (req) => req.user.roles.includes(LEADERS)

async function itemFor(req, key) {
  const svc = await bffToken()
  const units = await gw(svc, UNITS)
  const viewer = viewerOf(req.user.roles, units)
  if (!viewer.leader && !viewer.heads.length) throw new HttpError(404, GONE)
  const { items } = await readBulletin({ gw, svc, viewer, units, today: today() })
  const item = items.find((i) => i.key === key)
  if (!item) throw new HttpError(404, GONE)
  return { svc, units, viewer, item }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i // a definition id Flowable left without its key

// The waiting reviews behind an overdue item, as the bulletin counted them, with who may decide each.
async function waitingOf({ svc, units, viewer, item }) {
  if (item.code !== 'overdue') throw new HttpError(422, 'Mục này không có hồ sơ đang chờ')
  const f = item.facts
  const groups = viewer.leader ? null : units.filter((u) => viewer.heads.includes(u.ma_dv)).map((u) => u.nhom_truong)
  const body = { ...(UUID.test(f.processKey) ? { processDefinitionId: f.processKey } : { processDefinitionKey: f.processKey }), taskDefinitionKey: f.stepKey,
    createdBefore: new Date(Date.now() - OVERDUE_HOURS * HOUR).toISOString(), includeProcessVariables: true, ...(groups && { candidateGroupIn: groups }) }
  // Every page, like the inbox: the bulletin counts all overdue reviews, so the list behind it must not stop at 100.
  // shortcut: stops at 2000 tasks, as the inbox does.
  const data = []
  for (let start = 0; start < 2000; start += 100) {
    const page = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, start, size: 100 } })
    data.push(...page.data)
    if (page.data.length < 100) break
  }
  return Promise.all(data.filter((t) => !t.assignee).map(async (t) => {
    const links = (await gw(svc, `/workflow/runtime/tasks/${enc(t.id)}/identitylinks`)).filter((l) => l.type === 'candidate')
    return { ...t, groups: links.filter((l) => l.group).map((l) => l.group), users: links.filter((l) => l.user).map((l) => l.user) }
  }))
}

async function holders(role) {
  const res = await idp(`/roles/${enc(role)}/users?first=0&max=200`)
  if (res.status === 404) return []
  if (res.status !== 200) throw new Error(`holders of ${role}: HTTP ${res.status}`)
  return res.body.map((u) => u.username)
}

const toOutbox = (svc, rows) => (rows.length
  ? gw(svc, '/data/chat_outbox', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: rows })
  : [])

function reasonOf(body) {
  const lyDo = typeof body?.lyDo === 'string' ? body.lyDo.trim() : ''
  if (lyDo.length < 3 || lyDo.length > 500) throw new HttpError(422, 'Hãy ghi lý do (3 đến 500 ký tự)')
  return lyDo
}

app.post('/api/ban-tin/nhac', LIMIT, async (req) => {
  if (!app.chat) throw new HttpError(409, 'Chat chưa được bật trên máy chủ này')
  const found = await itemFor(req, req.body?.key)
  const tasks = await waitingOf(found)
  const people = new Set(tasks.flatMap((t) => t.users))
  for (const g of new Set(tasks.flatMap((t) => t.groups))) for (const u of await holders(g)) people.add(u)
  people.delete(req.user.username)
  const f = found.item.facts
  const message = `${plain(req.user.name ?? req.user.username)} nhắc: ${tasks.length} hồ sơ "${plain(f.process)}" chờ anh/chị ở bước "${plain(f.step)}" đã ${f.days} ngày. Mở Hộp việc: ${PUBLIC_URL}/#/viec`
  // One message per person, item and day: pressing again the same day sends nothing.
  const written = await toOutbox(found.svc, [...people].map((u) => ({ key: `nhac:${found.item.key}:${u}:${today()}`, target: `dm:${u}`, message })))
  return { daGui: written.length }
})

// Who a leader may hand the item's reviews to: people of the unit whose head group holds the step, and the leaders; never
// someone who already holds the group, nor the leader pressing.
async function handOver(req, key) {
  if (!isLeader(req)) throw new HttpError(403, 'Chỉ Ban Giám đốc được giao tạm')
  const found = await itemFor(req, key)
  const tasks = await waitingOf(found)
  const groups = [...new Set(tasks.flatMap((t) => t.groups))]
  const busy = new Set([req.user.username])
  for (const g of groups) for (const u of await holders(g)) busy.add(u)
  const leaders = new Set(await holders(LEADERS))
  const unitName = new Map(found.units.filter((u) => groups.includes(u.nhom_truong)).map((u) => [u.ma_dv, u.ten]))
  const staff = await gw(found.svc, '/data/ns_can_bo?select=ma_cb,ho_ten,don_vi')
  const goiY = staff.filter((p) => !busy.has(p.ma_cb) && (unitName.has(p.don_vi) || leaders.has(p.ma_cb)))
    .map((p) => ({ username: p.ma_cb, ten: p.ho_ten, ly: unitName.has(p.don_vi) ? `Cùng ${unitName.get(p.don_vi)}` : 'Ban Giám đốc' }))
  return { ...found, tasks, goiY }
}
const titleOf = (t) => t.variables?.find((v) => v.name === 'title')?.value || t.name

app.get('/api/ban-tin/giao-tam', async (req) => {
  const { tasks, goiY } = await handOver(req, req.query.key)
  return { viec: tasks.map((t) => ({ id: t.id, tieuDe: titleOf(t), soNgay: Math.floor((Date.now() - Date.parse(t.createTime)) / (24 * HOUR)) })), goiY }
})

app.post('/api/ban-tin/giao-tam', LIMIT, async (req) => {
  const lyDo = reasonOf(req.body)
  const { svc, item, tasks, goiY } = await handOver(req, req.body?.key)
  const to = goiY.find((p) => p.username === req.body?.username)
  if (!to) throw new HttpError(422, 'Hãy chọn một người trong danh sách gợi ý')
  const ids = new Set(Array.isArray(req.body?.viec) ? req.body.viec : [])
  const chosen = tasks.filter((t) => ids.has(t.id))
  if (!chosen.length || chosen.length !== ids.size) throw new HttpError(422, 'Hãy chọn hồ sơ trong mục này')
  for (const t of chosen) {
    if (!t.users.includes(to.username)) await gw(svc, `/workflow/runtime/tasks/${enc(t.id)}/identitylinks`, { method: 'POST', body: { user: to.username, type: 'candidate' } })
  }
  await gw(svc, '/data/giao_tam', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
    body: chosen.map((t) => ({ task_id: t.id, process_instance_id: t.processInstanceId, nguoi_giao: req.user.username, nguoi_nhan: to.username, ly_do: lyDo })) })
  if (app.chat) {
    const f = item.facts
    await toOutbox(svc, [{ key: `giao-tam:${item.key}:${to.username}:${Date.now()}`, target: `dm:${to.username}`,
      message: `${plain(req.user.name ?? req.user.username)} giao tạm cho anh/chị ${chosen.length} hồ sơ "${plain(f.process)}" ở bước "${plain(f.step)}". Lý do: ${plain(lyDo, 300)}. Mở Hộp việc: ${PUBLIC_URL}/#/viec` }])
      .catch((err) => req.log.error({ err }, 'hand-over message not queued'))
  }
  return { daGiao: chosen.length }
})

app.post('/api/ban-tin/da-kiem-tra', LIMIT, async (req) => {
  if (!isLeader(req)) throw new HttpError(403, 'Chỉ Ban Giám đốc được đánh dấu đã kiểm tra')
  const lyDo = reasonOf(req.body)
  const { svc, item } = await itemFor(req, req.body?.key)
  if (!item.leadersOnly) throw new HttpError(422, 'Chỉ đánh dấu được mục dành riêng cho Ban Giám đốc')
  await gw(svc, '/data/ban_tin_da_xem', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: { key: item.key, nguoi: req.user.username, ly_do: lyDo } })
  return { ok: true }
})
}
