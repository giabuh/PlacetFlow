// SPDX-License-Identifier: Apache-2.0
// The PlacetFlow bot in the team chat (on when scripts/setup-chat.sh gave it a token). Every 20 seconds it reads Flowable for
// tasks created and requests finished lately and writes one row per message into api.chat_outbox (sql/008_chat.sql),
// then sends what is due, with retries, so a message survives Mattermost being down and goes out at most once:
//  - a review task: a post in the channel of each candidate group, one thread per request;
//  - a task given to its requester (a supplement) or to one person: a direct message;
//  - a finished request: a direct message to its requester and a reply in the request's threads;
//  - a task still open OVERDUE_HOURS after it was created: a reminder in the same places as the task (once per task).
// It reads the candidate groups each process declares, so a process made in the designer is announced with no setting.
// Every minute it gives each role with a department (api.vai_tro.phong_ban) a private channel holding the people
// with that role, and each unit with people a private channel "don-vi-<unit>" holding its staff and its head (as
// api.tro_ly_ghi counts them), where they ask the assistant with @placetflow. It makes the chat account of every company account
// and puts it in the team, and makes the system administrators (quan-tri-he-thong) chat administrators.
// At 7:30 Vietnam time it posts the risk bulletin (docs/ARCHITECTURE.md "Bản tin rủi ro"): the leaders' channel gets every
// item, the channel of each unit head's role that unit's items; only items the channel was not told about in REMIND_DAYS.
import { mmUsername, gitlabUser } from './chat.ts'
import { loadConfig } from '../org/config.ts'
import { UNDONE } from '../requests/access.ts'
import { endWord, outcomeOf, reviewed } from '../workflow/progress.ts'
import { SYSTEM_ADMIN } from '../org/users.ts'
import { t, T } from '../org/terms.ts'
import { OVERDUE_HOURS } from '../insights/operations.ts'
import { LEADERS } from '../ekg/ban-tin.ts'
import { readBulletin } from '../ekg/ban-tin-routes.ts'
import { vnToday } from '../ekg/dates.ts'
import { LEVEL_LABEL, day } from '../ekg/format.ts'
import type { HttpError } from '../errors.ts'
import type { Shown, ShownReader } from '../workspaces/shown.ts'
import type { KeycloakUser, RoleRow, Terms, UnitRow, WarnLogger } from '../org/types.ts'
import type { FlowableVariable } from '../workflow/types.ts'
import type { IdentityLink } from '../requests/types.ts'
import type { BulletinItem, ImpactLevel } from '../ekg/types.ts'
import type {
  ChatDeliverRow,
  ChatEndedInstance,
  ChatNotifier,
  ChatOutboxRow,
  ChatTask,
  ChatThreadRow,
  ImpactLevelEntry,
  IntegrationGw,
  IntegrationIdp,
  LevelsForFn,
  MattermostChannel,
  MattermostClient,
  MattermostMember,
  MattermostUser,
  WorkTask,
} from './types.ts'

const TEAM = 'placetflow'
// Realm role "Quản trị toàn quyền hệ thống" (demo realm only; a realm without it simply adds no one).
const FULL_ADMIN = 'admin'
// Prefix of a unit channel's key and name; a role code starting with it would be taken for a unit.
const UNIT = 'don-vi-'
const TICK_MS = 20_000
// Someone who just opened the chat lands in the team and their channels within a minute.
const SYNC_MS = 60_000
// Tasks and endings older than this are not looked at again (a restart inside it loses nothing).
const WINDOW_MS = 2 * 3600_000
const LATE_MS = OVERDUE_HOURS * 3600_000
const RETRY_SEC = [10, 30, 120, 600, 1800]
export const MAX_ATTEMPTS = 8
// shortcut: one page of 200 for users, members and role holders; page through them when an organization grows past it.
const PAGE = 200
// The morning bulletin, in minutes after midnight Vietnam time (UTC+7, no daylight saving).
export const BULLETIN_AT = 7 * 60 + 30
// An item still open is told again after this many days; a new item the first morning it appears.
export const REMIND_DAYS = 7
// Lines in one post; the rest are on the overview.
const BULLETIN_LINES = 10
export const vnMinutes = (ms: number): number => Math.floor((ms + 7 * 3600_000) / 60_000) % 1440
const enc = encodeURIComponent
const varsOf = (list?: FlowableVariable[]): Record<string, unknown> => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))

// Text people typed (titles, reasons) must not format the post or reach everyone with @channel.
export function plain(s: unknown, max = 200): string {
  const one = String(s ?? '').replace(/\s+/g, ' ').trim()
  const cut = one.length > max ? `${one.slice(0, max - 1)}…` : one
  return cut.replace(/([\\`*_~#>|[\]()!])/g, '\\$1').replace(/@/g, '@\u200b')
}

export const channelName = (role: string): string => String(role).toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 64)
export const retryDelay = (attempts: number): number => RETRY_SEC[Math.min(Math.max(attempts, 1), RETRY_SEC.length) - 1]

// Tasks created and requests finished since `since`, with their process variables, minus what `seen` holds ("task:<id>",
// "end:<id>"), and minus a case removed because sending it failed halfway: its sender was told so. The chat bot and the webhook (webhook.ts) both read Flowable through it.
export async function recentWork(gw: IntegrationGw, svc: string, since: string, seen: Set<string> = new Set()): Promise<{ tasks: WorkTask[]; ended: ChatEndedInstance[] }> {
  const fresh = <T extends { id: string }>(res: { data?: T[] } | null | undefined, kind: string): T[] => (res?.data ?? []).filter((x) => !seen.has(`${kind}:${x.id}`))
  const tasks = fresh(await gw<{ data?: WorkTask[] }>(svc, '/workflow/query/tasks', { method: 'POST', body: { createdAfter: since, withoutCategory: true, includeProcessVariables: true, size: 200 } }), 'task')
  const ended = fresh(await gw<{ data?: ChatEndedInstance[] }>(svc, '/workflow/query/historic-process-instances',
    { method: 'POST', body: { finished: true, finishedAfter: since, includeProcessVariables: true, size: 200 } }), 'end').filter((h) => h.deleteReason !== UNDONE)
  return { tasks, ended }
}

const ENDED = { approved: 'đã được duyệt', rejected: 'bị từ chối', cancelled: 'đã hủy', withdrawn: 'đã được rút lại' }
type MessagesForInput = {
  tasks?: (ChatTask & { shown: Shown })[]
  ended?: ChatEndedInstance[]
  late?: (ChatTask & { shown: Shown })[]
  threads?: Map<string, string[]>
  levels?: Map<string, ImpactLevelEntry>
  rooms?: Map<string, string>
  mentions?: Map<string, string[]>
  terms?: Partial<Terms>
  url: string
}

// The outbox rows for what happened. tasks: Flowable tasks with their process variables, `groups`, and `shown`: what their step
// may read, which binds every message about them except those to the person who sent the request;
// ended: finished process instances with variables; threads: request id → channels holding a thread about it;
// late: tasks (as `tasks`) open for OVERDUE_HOURS or more.
// levels: task id → { level } from the impact service, for review tasks of a spending process.
// rooms: role → the channel its tasks go to (its unit's, roomsOf); mentions: role → the usernames holding it.
export function messagesFor({ tasks = [], ended = [], late = [], threads = new Map(), levels = new Map(), rooms = new Map(), mentions = new Map(), terms, url }: MessagesForInput): ChatOutboxRow[] {
  const rows: ChatOutboxRow[] = []
  const roomOf = (g: string): string => rooms.get(g) ?? g
  // One post per room: two roles of one unit share it, and the people who may take the task are mentioned there.
  const toRooms = (groups: string[]): [string, string[]][] => [...new Set(groups.map(roomOf))]
    .map((r) => [r, [...new Set(groups.filter((g) => roomOf(g) === r).flatMap((g) => mentions.get(g) ?? []))]])
  const tag = (people: string[]): string => people.map((u) => `@${mmUsername(u)} `).join('')
  const hoSo = t(terms, 'hoSo')
  const HoSo = T(terms, 'hoSo')
  const row = (key: string, target: string, caseId: string, message: string) => rows.push({ key, target, case_id: caseId, message })
  for (const task of tasks) {
    const v = varsOf(task.variables)
    const pid = task.processInstanceId
    const step = plain(task.name)
    if (task.assignee && task.assignee === v.initiator) {
      row(`task:${task.id}:dm:${task.assignee}`, `dm:${task.assignee}`, pid,
        `${HoSo} **${plain(v.title || task.name)}** cần bổ sung ở bước *${step}*. [Mở ${hoSo}](${url}/#/de-nghi/${enc(pid)})`)
      continue
    }
    const title = plain(task.shown.title(v.title, pid) || task.name)
    const from = v.initiator && task.shown.canRead('initiator') ? ` · ${T(terms, 'nguoiGui')}: ${plain(v.initiator)}` : ''
    const level = !task.shown.restricted && LEVEL_LABEL[levels.get(task.id)?.level as ImpactLevel]
    // No approve button in chat: the review screen shows the impact before a decision.
    const risk = level ? ` · Mức tác động: **${level}**` : ''
    const text = `Việc mới: **${title}** đang chờ ở bước *${step}*${from}${risk}. [Mở việc](${url}/#/viec/${enc(task.id)})`
    if (task.groups?.length) for (const [r, people] of toRooms(task.groups)) row(`task:${task.id}:ch:${r}`, `ch:${r}`, pid, tag(people) + text)
    else if (task.assignee) row(`task:${task.id}:dm:${task.assignee}`, `dm:${task.assignee}`, pid, text)
  }
  for (const task of late) {
    const v = varsOf(task.variables)
    const pid = task.processInstanceId
    const step = plain(task.name)
    if (task.assignee && task.assignee === v.initiator) {
      row(`late:${task.id}:dm:${task.assignee}`, `dm:${task.assignee}`, pid,
        `Nhắc: ${hoSo} **${plain(v.title || task.name)}** vẫn chờ bạn bổ sung ở bước *${step}* sau hơn ${OVERDUE_HOURS / 24} ngày. [Mở ${hoSo}](${url}/#/de-nghi/${enc(pid)})`)
      continue
    }
    const title = plain(task.shown.title(v.title, pid) || task.name)
    const text = `Chờ quá ${OVERDUE_HOURS / 24} ngày: **${title}** vẫn chờ ở bước *${step}*. [Mở việc](${url}/#/viec/${enc(task.id)})`
    if (task.groups?.length) for (const [r, people] of toRooms(task.groups)) row(`late:${task.id}:ch:${r}`, `ch:${r}`, pid, tag(people) + text)
    else if (task.assignee) row(`late:${task.id}:dm:${task.assignee}`, `dm:${task.assignee}`, pid, text)
  }
  for (const h of ended) {
    const v = varsOf(h.variables)
    const outcome = outcomeOf(h.endActivityId, h.deleteReason)
    // A comment on a cancelled case is from an earlier step, not why it ended.
    const reason = outcome === 'rejected' && v.comment ? ` Lý do: ${plain(v.comment, 300)}` : ''
    if (v.initiator) {
      row(`end:${h.id}:dm:${v.initiator}`, `dm:${v.initiator}`, h.id,
        `${HoSo} **${plain(v.title || h.id)}** ${outcome === 'approved' && !reviewed(v) ? 'đã hoàn thành' : ENDED[outcome]}.${reason} [Xem ${hoSo}](${url}/#/de-nghi/${enc(h.id)})`)
    }
    // A thread in a role's own room from before it moved into its unit's room: that room is archived.
    for (const ch of (threads.get(h.id) ?? []).filter((c) => roomOf(c) === c)) row(`end:${h.id}:ch:${ch}`, `ch:${ch}`, h.id, `Kết quả: ${endWord(h.endActivityId, v, h.deleteReason)}.`)
  }
  return rows
}

// One post of the bulletin for one channel: the new items, highest level first, and the overview for the rest.
export function bulletinMessage(items: { level: string; text: string }[], { today, url }: { today: string; url: string }): string {
  const lines = items.slice(0, BULLETIN_LINES).map((i) => `- **${LEVEL_LABEL[i.level as ImpactLevel] ?? i.level}** · ${plain(i.text, 300)}`)
  const more = items.length > BULLETIN_LINES ? [`- và ${items.length - BULLETIN_LINES} mục khác`] : []
  return [`**Bản tin rủi ro ngày ${day(today)}**: ${items.length} mục mới cần chú ý.`, ...lines, ...more,
    `[Xem trên Tổng quan](${url}/#/tong-quan)`].join('\n')
}

// Mattermost REST with the bot token. 404 answers null; other failures throw without the token in the message.
export function mattermost({ url, token, fetcher = fetch }: { url?: string; token?: string; fetcher?: typeof fetch }): MattermostClient {
  return async <T = unknown>(method: string, path: string, body?: unknown): Promise<T | null> => {
    const res = await fetcher(`${url}/api/v4${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    const text = await res.text()
    if (res.status === 404) return null
    if (!res.ok) throw Object.assign(new Error(`Mattermost ${method} ${path.split('?')[0]} -> ${res.status}`), { status: res.status })
    return text ? JSON.parse(text) as T : null
  }
}

type CreateNotifierOpts = {
  mm: MattermostClient
  gw: IntegrationGw
  bffToken: () => Promise<string>
  idp: IntegrationIdp
  url: string
  levelsFor?: LevelsForFn
  shown: ShownReader
  ready?: () => Promise<void> // awaited before new tasks are read, so a group offered a task a moment later is told too
  log?: WarnLogger
  now?: () => number
}

export function createNotifier({ mm, gw, bffToken, idp, url, levelsFor, shown: rules, ready, log = console, now = Date.now }: CreateNotifierOpts): ChatNotifier {
  const ids: { bot: string | null; team: string | null } = { bot: null, team: null }
  const channels = new Map<string, string>() // role → channel id
  const shown = new Map<string, string | undefined>() // role → the channel's display name in Mattermost
  let labels = new Map<string, string>() // role → channel display name
  let rooms = new Map<string, string>() // role → the channel its posts go to, from the last read (roomsOf)
  const retired = new Set<string>() // roles whose own channel this process archived
  let cutoff: number | null = null // first run ever: nothing before the bot started is announced
  let lastSync = 0
  let busy = false
  let bulletinDay: string | null = null // the Vietnam date of the last morning bulletin this process ran
  const iso = (ms: number): string => new Date(ms).toISOString()
  const outboxWrite = { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal' }

  const botId = async (): Promise<string> => (ids.bot ??= (await mm<{ id: string }>('GET', '/users/me'))!.id)
  async function team(): Promise<string> {
    if (ids.team) return ids.team
    const found = await mm<{ id: string }>('GET', `/teams/name/${TEAM}`)
    ids.team = (found ?? await mm<{ id: string }>('POST', '/teams', { name: TEAM, display_name: 'PlacetFlow', type: 'I' }))!.id
    return ids.team
  }
  async function channel(role: string): Promise<string> {
    if (channels.has(role)) return channels.get(role)!
    const tid = await team()
    const name = channelName(role)
    let ch = await mm<MattermostChannel>('GET', `/teams/${tid}/channels/name/${name}`)
    if (!ch) {
      const label = (labels.get(role) || role).slice(0, 64)
      const purpose = role.startsWith(UNIT) ? `Kênh chung của ${label}: việc chờ duyệt, bản tin rủi ro, hỏi trợ lý bằng @placetflow` : `Việc chờ ${label} duyệt, do bot PlacetFlow báo`
      ch = await mm<MattermostChannel>('POST', '/channels', { team_id: tid, name, display_name: label, type: 'P', purpose }) as MattermostChannel
    }
    channels.set(role, ch.id)
    shown.set(role, ch.display_name)
    return ch.id
  }
  // Keycloak usernames → ids of the Mattermost accounts that exist (made when a person first opens the chat).
  async function accounts(usernames: string[]): Promise<string[]> {
    if (!usernames.length) return []
    return ((await mm<MattermostUser[]>('POST', '/users/usernames', usernames.map(mmUsername))) ?? []).map((u) => u.id)
  }
  async function holders(role: string): Promise<string[]> {
    const res = await idp<KeycloakUser[]>(`/roles/${enc(role)}/users?first=0&max=${PAGE}`)
    if (res.status === 404) return []
    if (res.status !== 200) throw new Error(`holders of ${role}: HTTP ${res.status}`)
    return res.body.map((u) => u.username)
  }
  // Each role with a department that names a unit posts into that unit's channel (one room per unit); any other keeps its own.
  async function roomsOf(svc: string): Promise<Map<string, string>> {
    const [roles, units] = await Promise.all([gw<RoleRow[]>(svc, '/data/vai_tro?select=ma,phong_ban'), gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten')])
    const unitOf = new Map(units.map((u) => [u.ten, `${UNIT}${u.ma_dv}`]))
    rooms = new Map(roles.filter((r) => unitOf.has(r.phong_ban!)).map((r) => [r.ma, unitOf.get(r.phong_ban!)!]))
    return rooms
  }
  async function syncChannel(chId: string, people: string[]): Promise<void> {
    const tid = await team()
    // The full administrator may decide every task, so it reads every department channel.
    const want = new Set(await accounts([...people, ...await holders(FULL_ADMIN)]))
    const have = ((await mm<MattermostMember[]>('GET', `/channels/${chId}/members?per_page=${PAGE}`)) ?? []).map((m) => m.user_id)
    for (const id of want) {
      if (have.includes(id)) continue
      await mm('POST', `/teams/${tid}/members`, { team_id: tid, user_id: id })
      await mm('POST', `/channels/${chId}/members`, { user_id: id })
    }
    const bot = await botId()
    for (const id of have) if (!want.has(id) && id !== bot) await mm('DELETE', `/channels/${chId}/members/${id}`)
  }
  // Every enabled company account gets its chat account now, as its first sign-in through Keycloak would make it (same
  // username, email and SSO id, integrations/chat.ts gitlabUser): people are in their unit channels and can be mentioned
  // before they ever open the chat. One that Mattermost refuses (a clashing name or email) is skipped and told in the log.
  async function syncAccounts(): Promise<void> {
    const res = await idp<KeycloakUser[]>(`/users?first=0&max=${PAGE}&briefRepresentation=false`)
    if (res.status !== 200) throw new Error(`company accounts: HTTP ${res.status}`)
    const names = new Map((await gw<{ ma_cb: string; ho_ten: string }[]>(await bffToken(), '/data/ns_can_bo?select=ma_cb,ho_ten').catch(() => [])).map((r) => [r.ma_cb, r.ho_ten]))
    const people = res.body.filter((u) => u.enabled !== false).map((u) => gitlabUser({ ...u, name: names.get(u.username) }))
    if (!people.length) return
    const have = new Set(((await mm<MattermostUser[]>('POST', '/users/usernames', people.map((u) => u.username))) ?? []).map((u) => u.username))
    for (const u of people.filter((p) => !have.has(p.username))) {
      const [first, ...last] = u.name.split(' ')
      await mm('POST', '/users', { username: u.username, email: u.email, first_name: first, last_name: last.join(' '), auth_service: 'gitlab', auth_data: String(u.id) })
        .catch((err: unknown) => log.warn({ err, username: u.username }, 'chat account not created'))
    }
  }
  async function syncTeam(): Promise<void> {
    const tid = await team()
    // The channels still follow the roles when the company accounts cannot be read.
    await syncAccounts().catch((err: unknown) => log.warn({ err }, 'chat accounts not made'))
    const inTeam = new Set(((await mm<MattermostMember[]>('GET', `/teams/${tid}/members?per_page=${PAGE}`)) ?? []).map((m) => m.user_id))
    const people = ((await mm<MattermostUser[]>('GET', `/users?per_page=${PAGE}&active=true`)) ?? []).filter((u) => !u.is_bot && u.username !== 'chat-admin')
    const admins = new Set(await accounts(await holders(SYSTEM_ADMIN)))
    for (const u of people) {
      if (!inTeam.has(u.id)) await mm('POST', `/teams/${tid}/members`, { team_id: tid, user_id: u.id })
      // Also takes the role back from someone who signed in before setup-chat.sh made its administrator.
      const isAdmin = String(u.roles ?? '').split(' ').includes('system_admin')
      if (admins.has(u.id) !== isAdmin) await mm('PUT', `/users/${u.id}/roles`, { roles: admins.has(u.id) ? 'system_user system_admin' : 'system_user' })
    }
  }
  async function sync(): Promise<void> {
    const roles = await gw<RoleRow[]>(await bffToken(), '/data/vai_tro?select=ma,ten,phong_ban')
    // "Phòng Kế toán · Kế toán trưởng": two roles of one department are told apart; "Ban Giám đốc" once, not twice.
    const labelOf = (r: RoleRow): string => (r.phong_ban && r.ten && r.phong_ban !== r.ten ? `${r.phong_ban} · ${r.ten}` : r.phong_ban || r.ten || r.ma)
    labels = new Map(roles.map((r) => [r.ma, labelOf(r).slice(0, 64)]))
    await syncTeam()
    // The role channels still follow the roles when the units cannot be read.
    const units = await unitPeople(roles).catch((err: unknown) => { log.warn({ err }, 'unit channels not synced'); return new Map<string, { label: string; people: string[]; roles: string[] }>() })
    rooms = new Map([...units].flatMap(([key, u]) => u.roles.map((r): [string, string] => [r, key])))
    for (const [key, { label }] of units) labels.set(key, label)
    // A role that moved into its unit's room: its own channel is archived (Mattermost keeps the posts), once per process.
    for (const role of rooms.keys()) {
      if (retired.has(role)) continue
      const old = await mm<MattermostChannel>('GET', `/teams/${await team()}/channels/name/${channelName(role)}`)
      if (old && !old.delete_at) await mm('DELETE', `/channels/${old.id}`)
      channels.delete(role)
      retired.add(role)
    }
    for (const key of [...roles.filter((r) => r.phong_ban && !rooms.has(r.ma)).map((r) => r.ma), ...units.keys()]) {
      const id = await channel(key)
      // A channel made under an older name (or before a role or unit was renamed) takes the current one.
      if (shown.get(key) !== labels.get(key)) {
        await mm('PUT', `/channels/${id}/patch`, { display_name: labels.get(key) })
        shown.set(key, labels.get(key))
      }
    }
    for (const [key, id] of channels) {
      // A unit not read this time (or emptied) keeps its members until the next sync that reads it.
      const people = key.startsWith(UNIT) ? units.get(key)?.people : await holders(key)
      if (people) await syncChannel(id, people)
    }
  }
  // Unit channel key → its name, people and roles: the staff of the unit (nhan_su.can_bo) and the holders of its head role and
  // of every role whose department is the unit, as their tasks are posted there.
  async function unitPeople(roles: RoleRow[]): Promise<Map<string, { label: string; people: string[]; roles: string[] }>> {
    const svc = await bffToken()
    const units = await gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong')
    const staff = await gw<{ ma_cb: string; don_vi: string }[]>(svc, '/data/ns_can_bo?select=ma_cb,don_vi')
    const out = new Map<string, { label: string; people: string[]; roles: string[] }>()
    for (const u of units) {
      const own = roles.filter((r) => r.phong_ban && r.phong_ban === u.ten).map((r) => r.ma)
      const held = (await Promise.all([...new Set([u.nhom_truong, ...own].filter(Boolean) as string[])].map(holders))).flat()
      const people = [...new Set([...staff.filter((s) => s.don_vi === u.ma_dv).map((s) => s.ma_cb), ...held])]
      if (people.length || own.length) out.set(`${UNIT}${u.ma_dv}`, { label: String(u.ten || u.ma_dv).slice(0, 64), people, roles: own })
    }
    return out
  }

  async function collect(): Promise<number> {
    const svc = await bffToken()
    if (cutoff === null) cutoff = (await gw<{ key: string }[]>(svc, '/data/chat_outbox?select=key&limit=1')).length ? 0 : now()
    const since = iso(Math.max(now() - WINDOW_MS, cutoff))
    const seen = new Set((await gw<{ key: string }[]>(svc, `/data/chat_outbox?select=key&created_at=gte.${enc(iso(now() - WINDOW_MS))}`))
      .map((r) => r.key.split(':').slice(0, 2).join(':')))
    const fresh = <T extends { id: string }>(res: { data?: T[] } | null | undefined, kind: string): T[] => (res?.data ?? []).filter((x) => !seen.has(`${kind}:${x.id}`))
    await ready?.().catch((err: unknown) => log.warn({ err }, 'reviews announced to the groups known so far'))
    const { tasks, ended } = await recentWork(gw, svc, since, seen)
    // Tasks that crossed the overdue mark inside the window (the same window, moved back by OVERDUE_HOURS).
    const late = fresh(await gw<{ data?: WorkTask[] }>(svc, '/workflow/query/tasks', { method: 'POST', body: {
      createdAfter: iso(Math.max(now() - WINDOW_MS, cutoff) - LATE_MS), createdBefore: iso(now() - LATE_MS), withoutCategory: true, includeProcessVariables: true, size: 200 } }), 'late')
    // A task finished meanwhile answers 404: nothing to announce any more.
    const withGroups = async (list: WorkTask[]): Promise<(WorkTask & { groups: string[] })[]> => (await Promise.all(list.map(async (task) => {
      const links = await gw<IdentityLink[]>(svc, `/workflow/runtime/tasks/${enc(task.id)}/identitylinks`).catch((e: unknown) => ((e as HttpError).status === 404 ? null : Promise.reject(e)))
      return links && { ...task, groups: links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group!) }
    }))).filter(Boolean) as (WorkTask & { groups: string[] })[]
    const withShown = <T extends WorkTask>(list: T[]) => Promise.all(list.map(async (x) => ({ ...x, shown: await rules.atStep(x.processDefinitionId, x.taskDefinitionKey) })))
    const [open, overdue] = [await withShown(await withGroups(tasks)), await withShown(await withGroups(late))]
    const threads = new Map<string, string[]>()
    if (ended.length) {
      for (const r of await gw<ChatThreadRow[]>(svc, `/data/chat_threads?case_id=in.(${ended.map((h) => `"${h.id}"`).join(',')})`)) {
        threads.set(r.case_id, [...(threads.get(r.case_id) ?? []), r.channel])
      }
    }
    const { terms } = await loadConfig(gw, svc, log)
    // The channel's level, not one person's: the impact service never fails here, it answers no level instead.
    const levels = levelsFor && open.length ? await levelsFor({ username: null as unknown as string }, open) : new Map<string, ImpactLevelEntry>()
    // Without the units every role keeps its own room, as before.
    const rooms = await roomsOf(svc).catch((err: unknown) => { log.warn({ err }, 'chat rooms not read'); return new Map<string, string>() })
    const groups = [...new Set([...open, ...overdue].flatMap((t) => t.groups))]
    const mentions = new Map(await Promise.all(groups.map(async (g): Promise<[string, string[]]> => [g, await holders(g).catch(() => [])])))
    const rows = messagesFor({ tasks: open, ended, late: overdue, threads, levels, rooms, mentions, terms, url })
    if (rows.length) await gw(svc, '/data/chat_outbox', { ...outboxWrite, body: rows })
    return rows.length
  }

  // The bulletin into the outbox: one post per channel with new items. run names the post: the date for the morning one,
  // so a restart the same morning adds nothing; the instant for one an administrator asks for. Returns the posts written.
  async function bulletin({ run }: { run?: string } = {}): Promise<number> {
    const svc = await bffToken()
    const today = vnToday(new Date(now()))
    const units = await gw<UnitRow[]>(svc, '/data/ns_don_vi?select=ma_dv,ten,nhom_truong&order=ma_dv')
    const leaders = (await roomsOf(svc).catch(() => new Map<string, string>())).get(LEADERS) ?? LEADERS
    // A unit's items go to its own room, where its head is.
    const readers = [{ target: `ch:${leaders}`, viewer: { leader: true, heads: [] as string[] } },
      ...units.filter((u) => u.nhom_truong).map((u) => ({ target: `ch:${UNIT}${u.ma_dv}`, viewer: { leader: false, heads: [u.ma_dv] } }))]
    const told = new Set((await gw<{ item: string; target: string }[]>(svc, `/data/ban_tin_da_gui?select=item,target&sent_at=gte.${enc(iso(now() - REMIND_DAYS * 86_400_000))}`))
      .map((r) => `${r.target} ${r.item}`))
    let posts = 0
    for (const { target, viewer } of readers) {
      const { items } = await readBulletin({ gw, svc, viewer, units, today, now: now() } as Parameters<typeof readBulletin>[0]) as { items: BulletinItem[] }
      const fresh = items.filter((i) => !told.has(`${target} ${i.key}`))
      if (!fresh.length) continue
      const written = await gw<unknown[]>(svc, '/data/chat_outbox', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation',
        body: { key: `ban-tin:${run ?? today}:${target}`, target, message: bulletinMessage(fresh, { today, url }) } })
      if (!written?.length) continue
      await gw(svc, '/data/ban_tin_da_gui', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
        body: fresh.map((i) => ({ item: i.key, target, sent_at: iso(now()) })) })
      posts++
    }
    return posts
  }

  // 'sent', or 'skipped' for a person who never opened the chat (Mattermost makes the account at the first sign-in).
  async function deliver(row: ChatDeliverRow): Promise<'sent' | 'skipped'> {
    const [kind, ...rest] = row.target.split(':')
    const who = rest.join(':')
    if (kind === 'dm') {
      const user = await mm<{ id: string }>('GET', `/users/username/${enc(mmUsername(who))}`)
      if (!user) return 'skipped'
      const dm = await mm<{ id: string }>('POST', '/channels/direct', [await botId(), user.id]) as { id: string }
      await mm('POST', '/posts', { channel_id: dm.id, message: row.message })
      return 'sent'
    }
    // A row written for a role before its room moved into its unit's goes there too.
    const room = rooms.get(who) ?? who
    const chId = await channel(room)
    const svc = await bffToken()
    const [thread] = row.case_id ? await gw<ChatThreadRow[]>(svc, `/data/chat_threads?case_id=eq.${enc(row.case_id)}&channel=eq.${enc(room)}`) : []
    const post = await mm<{ id: string }>('POST', '/posts', { channel_id: chId, message: row.message, ...(thread ? { root_id: thread.post_id } : {}) }) as { id: string }
    if (!thread && row.case_id) await gw(svc, '/data/chat_threads', { ...outboxWrite, body: { case_id: row.case_id, channel: room, post_id: post.id } })
    return 'sent'
  }

  async function flush(): Promise<number> {
    const svc = await bffToken()
    const due = await gw<(ChatOutboxRow & { attempts: number })[]>(svc, `/data/chat_outbox?status=eq.pending&next_try=lte.${enc(iso(now()))}&order=created_at&limit=50`)
    for (const row of due) {
      let patch: Record<string, unknown>
      try {
        patch = { status: await deliver(row), last_error: null }
      } catch (e) {
        const attempts = row.attempts + 1
        const last_error = String((e as Error).message).slice(0, 300)
        patch = attempts >= MAX_ATTEMPTS ? { status: 'failed', attempts, last_error } : { attempts, last_error, next_try: iso(now() + retryDelay(attempts) * 1000) }
      }
      await gw(svc, `/data/chat_outbox?key=eq.${enc(row.key)}`, { method: 'PATCH', body: patch })
    }
    return due.length
  }

  // Each step on its own: Flowable is read into the outbox even while Mattermost is down.
  async function tick(): Promise<void> {
    if (busy) return
    busy = true
    const step = async (name: string, fn: () => Promise<unknown>) => { try { await fn() } catch (e) { log.warn({ err: (e as Error).message, detail: (e as HttpError).detail }, `chat ${name} failed`) } }
    try {
      await step('collect', collect)
      const today = vnToday(new Date(now()))
      if (bulletinDay !== today && vnMinutes(now()) >= BULLETIN_AT) await step('bulletin', async () => { await bulletin(); bulletinDay = today })
      if (now() - lastSync >= SYNC_MS) await step('sync', async () => { await sync(); lastSync = now() })
      await step('send', flush)
    } finally {
      busy = false
    }
  }
  return { tick, collect, deliver, flush, sync, bulletin }
}

type StartChatNotifierOpts = {
  gw?: IntegrationGw
  bffToken?: () => Promise<string>
  idp?: IntegrationIdp
  levelsFor?: LevelsForFn
  shown?: ShownReader
  ready?: () => Promise<void>
  log?: WarnLogger
  env?: NodeJS.ProcessEnv
}

export function startChatNotifier({ gw, bffToken, idp, levelsFor, shown, ready, log, env = process.env }: StartChatNotifierOpts): ChatNotifier | null {
  if (!env.MATTERMOST_BOT_TOKEN || !env.MATTERMOST_URL) return null
  const mm = mattermost({ url: env.MATTERMOST_URL, token: env.MATTERMOST_BOT_TOKEN })
  const url = String(env.PUBLIC_URL || 'http://localhost:9080').replace(/\/+$/, '')
  const notifier = createNotifier({ mm, gw, bffToken, idp, url, levelsFor, shown, ready, log } as CreateNotifierOpts)
  setInterval(notifier.tick, TICK_MS).unref?.()
  notifier.tick()
  return notifier
}
