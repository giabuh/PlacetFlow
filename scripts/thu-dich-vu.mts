#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Public services run for real against the dev stack (spec 2026-12-05 dich-vu-cong-khai, sections 15 to 17, plan task 13).
// Publishes a throwaway process through the canvas, takes numbers as nobody, calls them from two counters, checks what
// Flowable and PostgreSQL keep about the citizens, loads the status page, and runs the staff readers beside internal work.
// It cleans up after itself (deployment, ticket rows, test accounts and roles) and prints ONE JSON object. Never prints a secret.
// Usage: node scripts/thu-dich-vu.mts   (stack already up; ENV_FILE=<path of the stack's .env>, default ../.env;
//   PLACETFLOW_URL, KC_ADMIN_URL, APP_CONTAINER override the defaults; THU_VONG=<n> lowers the load size)
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { solve } from '../app/server/dich-vu/pow.ts'

type Json = any // shortcut: a test script reads many shapes; typing each response would be longer than the script
const env: Record<string, string> = Object.fromEntries(readFileSync(process.env.ENV_FILE ?? new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m![1], m![2].replace(/^"|"$/g, '')]))
const APP = process.env.PLACETFLOW_URL ?? env.PUBLIC_URL ?? 'http://localhost:9080'
const KC = process.env.KC_ADMIN_URL ?? 'http://127.0.0.1:8081/auth'
const PROJECT = process.env.COMPOSE_PROJECT_NAME ?? env.COMPOSE_PROJECT_NAME ?? 'placetflow'
const CONTAINER = process.env.APP_CONTAINER ?? `${PROJECT}-app-1`
const STARTED = new Date().toISOString()
const KEY = 'zz-thu-dich-vu', MA = 'zz-thu', TABLE = 'zzThuUuTien'
const ROLES = ['zz-quay', 'zz-phong', 'zz-kiosk']
const PW = randomBytes(12).toString('hex')          // the test accounts' password: never printed
const USERS = { quay1: 'zz.quay1', quay2: 'zz.quay2', phong: 'zz.phong', kiosk: 'zz.kiosk', thietKe: 'zz.thietke' } as const
// The designer holds a unit head's group, which the canvas wants among a process's managers.
const ROLE_OF: Record<string, string[]> = { [USERS.quay1]: ['zz-quay'], [USERS.quay2]: ['zz-quay'], [USERS.phong]: ['zz-phong'], [USERS.kiosk]: ['zz-kiosk'], [USERS.thietKe]: ['quan-tri-quy-trinh', 'tp-mkt'] }

const results: Record<string, Json> = { checks: {} as Record<string, boolean>, notes: {} as Record<string, Json> }
const checks = results.checks as Record<string, boolean>
const notes = results.notes as Record<string, Json>
const check = (name: string, ok: unknown, detail?: unknown): void => { checks[name] = Boolean(ok); if (!ok) notes[name + ' (detail)'] = detail ?? null }
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const enc = encodeURIComponent
// Flowable 7.1 answers 400 to a date with fractions of a second.
const iso = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

// --- HTTP ---
async function http(url: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<{ status: number; body: Json; ms: number }> {
  const t0 = performance.now()
  const res = await fetch(url, { method: init.method ?? 'GET', headers: { ...(init.body !== undefined && { 'Content-Type': 'application/json' }), ...init.headers }, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
  const raw = await res.text()
  let body: Json = raw
  try { body = JSON.parse(raw) } catch { /* not JSON */ }
  return { status: res.status, body, ms: performance.now() - t0 }
}
const form = async (url: string, p: Record<string, string>): Promise<Json> => (await (await fetch(url, { method: 'POST', body: new URLSearchParams(p) })).json())
const tokens = new Map<string, { t: Promise<string>; exp: number }>()
// One login per user at a time: thirty parallel callers of the same account share one token request.
async function tokenOf(user: string, password: string = env.DEMO_USER_PASSWORD): Promise<string> {
  const hit = tokens.get(user)
  if (hit && Date.now() < hit.exp) return hit.t
  const t = login(user, password)
  tokens.set(user, { t, exp: Date.now() + 25_000 })
  t.catch(() => tokens.delete(user))
  return t
}
async function login(user: string, password: string): Promise<string> {
  const j = await form(APP + '/auth/realms/placetflow/protocol/openid-connect/token', { grant_type: 'password', client_id: 'placetflow-web', username: user, password })
  if (!j.access_token) throw new Error('no token for ' + user + ': ' + String(j.error_description ?? j.error ?? 'unknown'))
  return j.access_token
}
const pwOf = (u: string): string => (u.startsWith('zz.') ? PW : env.DEMO_USER_PASSWORD)
const api = async (user: string, path: string, init: { method?: string; body?: unknown } = {}) => http(APP + '/api' + path, { ...init, headers: { Authorization: 'Bearer ' + await tokenOf(user, pwOf(user)) } })
let svcTok: { t: string; exp: number } | null = null
async function svc(): Promise<string> {
  if (svcTok && Date.now() < svcTok.exp) return svcTok.t
  const j = await form(APP + '/auth/realms/placetflow/protocol/openid-connect/token', { grant_type: 'client_credentials', client_id: 'placetflow-bff', client_secret: env.BFF_CLIENT_SECRET })
  svcTok = { t: j.access_token, exp: Date.now() + (j.expires_in - 30) * 1000 }
  return j.access_token
}
const gw = async (path: string, init: { method?: string; body?: unknown } = {}) => http(APP + path, { ...init, headers: { Authorization: 'Bearer ' + await svc() } })
const pub = (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; base?: string } = {}) => http((init.base ?? APP) + '/public' + path, init)

// --- Keycloak admin (test accounts and roles; the password of every test account is the random PW above) ---
async function kc(path: string, init: { method?: string; body?: unknown } = {}) {
  const a = await form(KC + '/realms/master/protocol/openid-connect/token', { grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: env.KEYCLOAK_ADMIN_PASSWORD })
  return http(KC + '/admin/realms/placetflow' + path, { ...init, headers: { Authorization: 'Bearer ' + a.access_token } })
}

// --- Taking numbers: the public door allows 30 per minute per address. Stay under it, never raise it. ---
const stamps: number[] = []
async function pace(n: number): Promise<void> {
  for (;;) {
    const now = Date.now()
    while (stamps.length && now - stamps[0] > 61_000) stamps.shift()
    if (stamps.length + n <= 30) break
    await sleep(Math.max(250, stamps[0] + 61_000 - now))
  }
  for (let i = 0; i < n; i++) stamps.push(Date.now())
}
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ'], DEM = ['Văn', 'Thị', 'Minh', 'Quốc', 'Hữu'], TEN = ['An', 'Bình', 'Cường', 'Dũng', 'Giang', 'Hải', 'Khoa', 'Lan', 'Minh', 'Nam']
const nameOf = (i: number): string => HO[i % 6] + ' ' + DEM[Math.floor(i / 6) % 5] + ' ' + TEN[Math.floor(i / 30) % 10]
const cccdOf = (year: number, n: number): string => '001' + (year < 2000 ? '0' : '2') + String(year % 100).padStart(2, '0') + String(n).padStart(6, '0')
type Ticket = { so: string; maXem: string; cccd: string; hoTen: string; uuTien: boolean }
const tickets = new Map<string, Ticket>()       // by number, "Z-001"
const byMaXem = (maXem: string): Ticket | undefined => [...tickets.values()].find((t) => t.maXem === maXem)

async function takeRemote(cccd: string, hoTen: string, wait = true): Promise<{ status: number; body: Json }> {
  const d = (await pub('/dich-vu/' + MA)).body
  if (!d.thu) throw new Error('no challenge')
  const nonce = solve(d.thu.challenge, d.thu.bits)
  if (wait) await pace(1)
  const r = await pub('/dich-vu/' + MA + '/phieu', { method: 'POST', body: { values: { cccd, hoTen }, thu: { challenge: d.thu.challenge, nonce } } })
  if (r.status === 201) tickets.set(r.body.so, { so: r.body.so, maXem: r.body.maXem, cccd, hoTen, uuTien: r.body.uuTien })
  return r
}
async function takeOnSite(cccd: string, hoTen: string): Promise<{ status: number; body: Json }> {
  const r = await api(USERS.kiosk, '/dich-vu/' + MA + '/phieu', { method: 'POST', body: { values: { cccd, hoTen } } })
  if (r.status === 201) tickets.set(r.body.so, { so: r.body.so, maXem: r.body.maXem, cccd, hoTen, uuTien: r.body.uuTien })
  return r
}
const phieu = async (so: string) => (await pub('/phieu/' + tickets.get(so)!.maXem)).body
const goi = async (user: string, quay: string) => api(user, '/hang-cho/goi', { method: 'POST', body: { quay } })
const act = (user: string, taskId: string, what: string, body: unknown = {}) => api(user, '/hang-cho/' + taskId + '/' + what, { method: 'POST', body })
const finish = (user: string, taskId: string) => api(user, '/tasks/' + taskId, { method: 'POST', body: { values: {} } })
const pidOfTask = async (taskId: string): Promise<string> => (await gw('/workflow/runtime/tasks/' + taskId)).body.processInstanceId
const taskPriority = async (pid: string): Promise<{ key: string; priority: number }[]> =>
  (await gw('/workflow/runtime/tasks?processInstanceId=' + pid)).body.data.map((t: Json) => ({ key: t.taskDefinitionKey, priority: t.priority }))

// --- The throwaway process (graph for the canvas, which runs graphToPackage and the validators on publish) ---
const node = (id: string, kind: string, name: string, x: number, props: Json, extra: Json = {}): Json => ({ id, kind, name, position: { x, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null, ...extra })
const graph = (): Json => ({
  format: 'placetflow-canvas/1', layout: 'di', viewOnly: null, lookups: [], screening: null, document: null, notes: [], imports: null, dropped: [],
  process: { key: KEY, keySource: 'imported', name: 'Thử dịch vụ công khai', description: '', department: '', managers: ['tp-mkt'], starters: ['zz-kiosk'], licence: null, doc: '',
    congKhai: { ma: MA, tienTo: 'Z', gioMo: '00:00', gioDong: '23:59', tranTuXa: 30, xenKe: 2 } },
  tables: [{ key: TABLE, file: 'uu-tien', fileId: TABLE, fileName: 'Ưu tiên', name: 'Ưu tiên', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'cccd_tuoi', type: 'number', label: 'Tuổi' }], outputs: [{ name: 'uuTien', type: 'number', label: 'Ưu tiên' }],
    rows: [{ id: 'r1', cells: ['>= 75'], out: ['80'], note: '' }, { id: 'r2', cells: ['-'], out: ['50'], note: '' }] }],
  nodes: [
    node('start', 'start', 'Bắt đầu', 0, { fields: [
      { id: 'cccd', name: 'Số căn cước công dân', type: 'string', required: true, hint: '12 số trên thẻ căn cước', personal: { mode: 'hash', kind: 'cccd', identity: true } },
      { id: 'hoTen', name: 'Họ và tên', type: 'string', required: true, hint: 'Họ và tên trên thẻ', personal: { mode: 'mask' } }] }),
    node('rule2', 'rule', 'Ưu tiên', 280, { table: TABLE }),
    node('tiepDon', 'staff', 'Tiếp đón', 560, { groups: ['zz-quay'], groupFrom: null, fields: [], dispatch: true }),
    node('kham', 'staff', 'Khám', 840, { groups: ['zz-phong'], groupFrom: null, fields: [], dispatch: true }),
    node('end-ok', 'end', 'Xong', 1120, { outcome: 'approved' }),
  ],
  edges: [['f1', 'start', 'rule2'], ['f2', 'rule2', 'tiepDon'], ['f3', 'tiepDon', 'kham'], ['f4', 'kham', 'end-ok']].map(([id, source, target]) => ({ id, source, port: 'out', target, label: '' })),
})

const psql = (sql: string): string => execFileSync('docker', ['exec', process.env.PG_CONTAINER ?? `${PROJECT}-postgres-1`, 'psql', '-U', 'postgres', '-At', '-c', sql], { encoding: 'utf8' }).trim()
// --- Clean up (also run first, in case an earlier run died) ---
async function cleanup(): Promise<Json> {
  const left: Json = {}
  const defs = (await gw('/workflow/repository/process-definitions?key=' + KEY + '&size=100')).body.data ?? []
  const delStatuses: number[] = []
  for (const id of new Set<string>(defs.map((d: Json) => d.deploymentId))) delStatuses.push((await gw('/workflow/repository/deployments/' + id + '?cascade=true', { method: 'DELETE' })).status)
  if (delStatuses.length) notes.deploymentDeleteStatuses = delStatuses
  const dmn = ((await gw('/workflow-dmn/dmn-repository/decisions?size=1000')).body.data ?? []).filter((d: Json) => JSON.stringify(d).includes(TABLE))
  for (const id of new Set<string>(dmn.map((d: Json) => d.deploymentId))) await gw('/workflow-dmn/dmn-repository/deployments/' + id, { method: 'DELETE' })
  await gw('/data/phieu_so?ma=eq.' + MA, { method: 'DELETE' })
  for (const u of Object.values(USERS)) {
    const found = (await kc('/users?username=' + u + '&exact=true')).body
    for (const x of found ?? []) await kc('/users/' + x.id, { method: 'DELETE' })
  }
  for (const r of ROLES) await kc('/roles/' + r, { method: 'DELETE' })
  psql("DELETE FROM api.vai_tro WHERE ma IN ('" + ROLES.join("','") + "')")   // the service role has no DELETE on the role labels
  left.definitions = ((await gw('/workflow/repository/process-definitions?key=' + KEY)).body.data ?? []).length
  left.instances = ((await gw('/workflow/history/historic-process-instances?processDefinitionKey=' + KEY + '&size=1')).body.total ?? 0)
  left.ticketRows = (await gw('/data/phieu_so?ma=eq.' + MA + '&select=id')).body.length
  left.users = (await Promise.all(Object.values(USERS).map(async (u) => ((await kc('/users?username=' + u + '&exact=true')).body ?? []).length))).reduce((a: number, b: number) => a + b, 0)
  left.roles = (await Promise.all(ROLES.map(async (r) => ((await kc('/roles/' + r)).status === 200 ? 1 : 0)))).reduce((a: number, b: number) => a + b, 0)
  left.roleLabels = Number(psql("SELECT count(*) FROM api.vai_tro WHERE ma IN ('" + ROLES.join("','") + "')"))
  return left
}

let aborted = false
async function stage(name: string, fn: () => Promise<void>): Promise<void> {
  if (aborted) return
  const t0 = Date.now()
  try { await fn() } catch (e) { check(name + ' ran', false, String((e as Error).stack ?? e).slice(0, 600)); if (name === '1 publish') aborted = true }
  notes[name + ' seconds'] = Math.round((Date.now() - t0) / 100) / 10
}
const ids = { quay1: '' as string }

try {
  await stage('0 setup', async () => {
    notes.cleanBefore = await cleanup()
    for (const ten of ROLES) {
      const r = await api('qt.hethong', '/role-admin', { method: 'POST', body: { ten, phong_ban: 'Thử' } })
      check('role ' + ten, r.status === 200 && r.body.ma === ten, [r.status, r.body])
    }
    for (const [u, roles] of Object.entries(ROLE_OF)) {
      const c = await kc('/users', { method: 'POST', body: { username: u, enabled: true, emailVerified: true, firstName: 'Thử', lastName: u, email: u + '@example.test', credentials: [{ type: 'password', value: PW, temporary: false }] } })
      const id = (await kc('/users?username=' + u + '&exact=true')).body[0]?.id
      const reps = await Promise.all(roles.map(async (r) => (await kc('/roles/' + r)).body))
      const m = await kc('/users/' + id + '/role-mappings/realm', { method: 'POST', body: reps.map((r: Json) => ({ id: r.id, name: r.name })) })
      check('account ' + u, c.status === 201 && m.status === 204, [c.status, m.status])
    }
  })

  await stage('1 publish', async () => {
    const body = { graph: graph(), baseVersion: null }
    const c = await api(USERS.thietKe, '/admin/canvas/check', { method: 'POST', body })
    notes.publishFindings = (c.body.findings ?? []).map((f: Json) => f.severity + ':' + f.code + ':' + String(f.message).slice(0, 160))
    const d = await api(USERS.thietKe, '/admin/canvas/deploy', { method: 'POST', body })
    check('1 canvas publish', d.status === 200 || d.status === 201, [d.status, JSON.stringify(d.body).slice(0, 400)])
    await sleep(500)
    const s = await pub('/dich-vu/' + MA)
    check('1 service is public after publish', s.status === 200 && s.body.truong?.length === 2, [s.status, JSON.stringify(s.body).slice(0, 200)])
    if (!checks['1 canvas publish'] || !checks['1 service is public after publish']) throw new Error('nothing to run against: the process is not published')
  })

  await stage('2 first numbers', async () => {
    const a = await takeRemote(cccdOf(1948, 100001), nameOf(0))
    const b = await takeRemote(cccdOf(1990, 100002), nameOf(1))
    check('2 Z-001 priority', a.status === 201 && a.body.so === 'Z-001' && a.body.uuTien === true, [a.status, a.body])
    check('2 Z-002 normal', b.status === 201 && b.body.so === 'Z-002' && b.body.uuTien === false, [b.status, b.body])
    results.raw = { cccd: [cccdOf(1948, 100001), cccdOf(1990, 100002)], names: [nameOf(0), nameOf(1)] }
  })

  await stage('3 twenty parallel', async () => {
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => takeRemote(cccdOf(1990, 200000 + i), nameOf(2 + i), false)))
    await pace(20)                           // accounted after the fact: the burst is the point, the window below stays under 30
    const numbers = rs.map((r) => r.body.so).sort()
    const want = Array.from({ length: 20 }, (_, i) => 'Z-' + String(3 + i).padStart(3, '0'))
    check('3 twenty distinct numbers Z-003..Z-022, no error', rs.every((r) => r.status === 201) && JSON.stringify(numbers) === JSON.stringify(want), [rs.map((r) => r.status), numbers])
  })

  await stage('4 duplicate and cap', async () => {
    const d = await takeRemote(cccdOf(1948, 100001), nameOf(0))
    check('4 duplicate is 409 trung with no token', d.status === 409 && d.body.code === 'trung' && !('maXem' in d.body) && !JSON.stringify(d.body).includes(tickets.get('Z-001')!.maXem), [d.status, d.body])
    for (let i = 0; i < 8; i++) { const r = await takeRemote(cccdOf(1990, 300000 + i), nameOf(22 + i)); if (r.status !== 201) { check('4 fill to the cap', false, [i, r.status, r.body]); break } }
    const over = await takeRemote(cccdOf(1990, 399999), nameOf(40))
    check('4 the 31st remote number is 409 het-so', over.status === 409 && over.body.code === 'het-so', [over.status, over.body])
    check('4 thirty remote numbers exist', [...tickets.values()].length === 30, tickets.size)
  })

  const held: Record<string, Json> = {}
  await stage('5 counter calls in order', async () => {
    const list = await api(USERS.quay1, '/hang-cho')
    check('5 hang-cho lists the zz-quay line', list.status === 200 && list.body.nhom?.some((g: Json) => g.ma === 'zz-quay' && g.cho >= 30 && g.uuTien === 1), [list.status, JSON.stringify(list.body).slice(0, 300)])
    const order: string[] = []
    for (let i = 0; i < 3; i++) {
      const g = await goi(USERS.quay1, 'Quầy 1')
      order.push(g.body.task?.so)
      const done = await finish(USERS.quay1, g.body.task.taskId)
      check('5 call ' + (i + 1) + ' completes (' + g.body.task?.so + ')', g.status === 200 && done.status === 200, [g.status, done.status, done.body])
    }
    notes.callOrder = order
    check('5 Z-001 first, then two normal numbers', order[0] === 'Z-001' && order.slice(1).every((s) => s && s !== 'Z-001' && !tickets.get(s)?.uuTien), order)
  })

  await stage('6 two counters at once', async () => {
    const [a, b] = await Promise.all([goi(USERS.quay1, 'Quầy 1'), goi(USERS.quay2, 'Quầy 2')])
    held.q1 = a.body.task; held.q2 = b.body.task
    check('6 two different numbers, no error', a.status === 200 && b.status === 200 && a.body.task?.so && b.body.task?.so && a.body.task.so !== b.body.task.so, [a.status, b.status, a.body, b.body])
  })

  await stage('7 counter actions', async () => {
    const t1 = held.q1, so1 = t1.so as string, t2 = held.q2, so2 = t2.so as string
    const state = async (so: string, want: string, label: string) => { const p = await phieu(so); check('7 ' + label + ' -> ' + want, p.trangThai === want, p); return p }
    await state(so1, 'duoc-goi', 'called')
    const again = await act(USERS.quay1, t1.taskId, 'goi-lai')
    check('7 call again counts', again.status === 200 && again.body.task.goiLai === 1, [again.status, again.body])
    await state(so1, 'duoc-goi', 'after call again')
    const right = await act(USERS.quay1, t1.taskId, 'doi-chieu', { so: tickets.get(so1)!.cccd })
    const wrong = await act(USERS.quay1, t1.taskId, 'doi-chieu', { so: cccdOf(1970, 999999) })
    check('7 identity: right number matches, wrong number does not', right.status === 200 && right.body.khop === true && wrong.status === 200 && wrong.body.khop === false, [right, wrong])
    const mark = await act(USERS.quay1, t1.taskId, 'uu-tien', { lyDo: 'nguoi-cao-tuoi' })
    check('7 priority mark', mark.status === 200, mark)
    const bad = await act(USERS.quay1, t1.taskId, 'uu-tien', { lyDo: 'tuy-y' })
    check('7 priority reason outside the list is 400', bad.status === 400, bad.status)
    check('7 ticket reads as priority', (await phieu(so1)).uuTien === true)
    const back = await act(USERS.quay1, t1.taskId, 'tra-ve')
    check('7 requeue', back.status === 200, back)
    await state(so1, 'cho', 'requeued')
    const next = await goi(USERS.quay1, 'Quầy 1')
    check('7 calling again returns the marked ticket first, with a fresh repeat count and no identity verdict', next.body.task?.taskId === t1.taskId && next.body.task.goiLai === 0 && next.body.task.doiChieu === null, next.body)
    // A transfer only goes to another line of the same step: the line of the next step is refused. The pack run (e2e-goi-cong-khai.mts) moves a number between rooms.
    const to = await act(USERS.quay1, t1.taskId, 'chuyen', { nhom: 'zz-phong' })
    check('7 transfer to the line of another step is 400', to.status === 400, to)
    // Served here instead: the counter is free for the stages below, and the ticket waits at the next step as it did after the transfer.
    const served = await finish(USERS.quay1, t1.taskId)
    check('7 served at the counter after the refused transfer', served.status === 200, served)
    const early = await act(USERS.quay2, t2.taskId, 'vang')
    check('7 no-show before a repeat call is 409 chua-goi-lai', early.status === 409 && early.body.code === 'chua-goi-lai', early)
    await act(USERS.quay2, t2.taskId, 'goi-lai')
    const gone = await act(USERS.quay2, t2.taskId, 'vang')
    check('7 no-show after one repeat call', gone.status === 200, gone)
    await state(so2, 'vang', 'no-show')
    notes.noShow = so2
  })

  await stage('8 priority carried to the next step', async () => {
    const g = await goi(USERS.quay1, 'Quầy 1')
    const t = g.body.task
    await act(USERS.quay1, t.taskId, 'uu-tien', { lyDo: 'khuyet-tat' })
    const pid = await pidOfTask(t.taskId)
    const done = await finish(USERS.quay1, t.taskId)
    const next = await taskPriority(pid)
    check('8 at kham the task priority is still 80', done.status === 200 && next.length === 1 && next[0].key === 'kham' && next[0].priority === 80, [done.status, next])
  })

  await stage('9 inbox and access', async () => {
    const g = await goi(USERS.quay1, 'Quầy 1')
    held.q1 = g.body.task
    const mine = await api(USERS.quay1, '/tasks')
    check('9 /api/tasks lists no task of this process', mine.status === 200 && Array.isArray(mine.body) && !mine.body.some((t: Json) => t.processKey === KEY), [mine.status, mine.body.length])
    const other = await api(USERS.quay2, '/tasks/' + held.q1.taskId)
    check('9 a group member who did not call gets 403', other.status === 403, [other.status, other.body])
    notes.callerOwnTaskDetail = (await api(USERS.quay1, '/tasks/' + held.q1.taskId)).status
  })

  await stage('10 hall screen', async () => {
    const g = await goi(USERS.quay2, 'Quầy 2')
    held.q2 = g.body.task
    const m = await pub('/man-hinh?dv=' + MA)
    const shows = (t: Json, q: string) => m.body.goi?.some((x: Json) => x.so === t.so && x.quay === q)
    check('10 the hall screen shows both called numbers with their counters', m.status === 200 && shows(held.q1, 'Quầy 1') && shows(held.q2, 'Quầy 2'), m.body)
    for (const [u, t] of [[USERS.quay1, held.q1], [USERS.quay2, held.q2]] as const) await finish(u, t.taskId)
  })

  const pool = async <T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> => {
    const out: R[] = new Array(items.length); let next = 0
    await Promise.all(Array.from({ length: n }, async () => { for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i], i) }))
    return out
  }
  const dockerLog = (): string => {
    const r = spawnSync('docker', ['logs', '--since', STARTED, CONTAINER], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })
    return (r.stdout ?? '') + (r.stderr ?? '')
  }
  const hits = (blob: string, needles: string[]): string[] => needles.filter((n) => blob.includes(n))

  await stage('11 privacy', async () => {
    const needles = [...tickets.values()].flatMap((t) => [t.cccd, t.hoTen])
    const pids: string[] = ((await gw('/workflow/history/historic-process-instances?processDefinitionKey=' + KEY + '&size=1000')).body.data ?? []).map((h: Json) => h.id)
    let nVars = 0, nDetail = 0, nRuntime = 0
    const flow = await pool(pids, 8, async (pid) => {
      const v = (await gw('/workflow/history/historic-variable-instances?processInstanceId=' + pid + '&size=1000')).body
      const d = (await gw('/workflow/history/historic-detail?processInstanceId=' + pid + '&size=1000')).body
      const r = (await gw('/workflow/runtime/process-instances/' + pid + '/variables')).body
      nVars += v.data?.length ?? 0; nDetail += d.data?.length ?? 0; nRuntime += Array.isArray(r) ? r.length : 0
      return JSON.stringify([v, d, r])
    })
    const decisions = ((await gw('/workflow-dmn/dmn-repository/decisions?size=1000')).body.data ?? []).filter((d: Json) => JSON.stringify(d).includes(TABLE))
    let nDmn = 0, dmnBlob = ''
    for (const d of decisions) { const e = (await gw('/workflow-dmn/dmn-history/historic-decision-executions?decisionKey=' + enc(d.key) + '&size=1000')).body; nDmn += e.data?.length ?? 0; dmnBlob += JSON.stringify(e) }
    const rows = await gw('/data/phieu_so?ma=eq.' + MA + '&select=*&limit=10000')
    const runs = await gw('/data/plugin_run?select=*&limit=10000')
    const log = dockerLog()
    notes.privacy = { instances: pids.length, historicVariables: nVars, historicDetails: nDetail, runtimeVariables: nRuntime, dmnDecisions: decisions.length, dmnExecutions: nDmn, ticketRows: rows.body.length, pluginRunStatus: runs.status, pluginRunRows: Array.isArray(runs.body) ? runs.body.length : null, logBytes: log.length, needles: needles.length }
    check('11 the search had something to read', nVars > 0 && nDetail > 0 && nDmn > 0 && rows.body.length >= 30 && log.length > 1000, notes.privacy)
    check('11a Flowable historic variables, details and runtime variables hold no raw CCCD or name', hits(flow.join('\n'), needles).length === 0, hits(flow.join('\n'), needles).length)
    check('11b DMN history holds none', hits(dmnBlob, needles).length === 0, hits(dmnBlob, needles).length)
    check('11c ticket rows hold none', hits(JSON.stringify(rows.body), needles).length === 0, hits(JSON.stringify(rows.body), needles).length)
    check('11d plugin_run holds none (and is readable)', runs.status === 200 && hits(JSON.stringify(runs.body), needles).length === 0, runs.status)
    check('11e the BFF log since the start holds none', hits(log, needles).length === 0, hits(log, needles).length)
  })

  await stage('12 load', async () => {
    const want = Number(process.env.THU_VONG) || 300, loops = Math.min(200, want)
    const have = (await api(USERS.quay1, '/hang-cho')).body.nhom?.find((g: Json) => g.ma === 'zz-quay')?.cho ?? 0
    const fresh: Ticket[] = []
    await pool(Array.from({ length: Math.max(0, want - have) + loops }, (_, i) => i), 8, async (i) => {
      const r = await takeOnSite(cccdOf(1985, 500000 + i), nameOf(i)); if (r.status === 201) fresh.push(tickets.get(r.body.so)!)
    })
    const waiting = (await api(USERS.quay1, '/hang-cho')).body.nhom?.find((g: Json) => g.ma === 'zz-quay')?.cho ?? 0
    check('12 the line holds at least ' + want + ' waiting tickets', waiting >= want, waiting)
    const ip = execFileSync('docker', ['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}', CONTAINER], { encoding: 'utf8' }).trim().split(' ')[0]
    // shortcut: the per-address limit would answer 429 to 200 phones from one address, so each loop is a phone of its own
    // (X-Forwarded-For, which the BFF reads when it is called directly, as APISIX does), straight to the BFF without APISIX. Product limits stay as they are.
    const base = 'http://' + ip + ':8000'
    const lat: number[] = [], bad: Record<string, number> = {}
    const end = Date.now() + 60_000
    const take: { ms: number; status: number }[] = []
    const phone = async (i: number): Promise<void> => {
      const t = fresh[i % fresh.length]
      await sleep(Math.random() * 5000)
      while (Date.now() < end) {
        const t0 = Date.now()
        const r = await pub('/phieu/' + t.maXem, { base, headers: { 'X-Forwarded-For': '10.77.' + (i >> 8) + '.' + (i & 255) } }).catch(() => ({ status: 0, ms: 0 }))
        if (r.status === 200) lat.push(r.ms); else bad[r.status] = (bad[r.status] ?? 0) + 1
        await sleep(Math.max(0, 5000 - (Date.now() - t0)))
      }
    }
    const morning = async (): Promise<void> => {
      for (let i = 0; Date.now() < end; i++) {
        const t0 = performance.now(); const r = await takeOnSite(cccdOf(1980, 800000 + i), nameOf(i + 7)); take.push({ ms: performance.now() - t0, status: r.status })
        await sleep(2000)
      }
    }
    await Promise.all([...Array.from({ length: loops }, (_, i) => phone(i)), morning()])
    const q = (p: number): number => Math.round(lat.sort((a, b) => a - b)[Math.min(lat.length - 1, Math.floor(lat.length * p))] * 10) / 10
    notes.load = { loops, ticketsInLine: waiting, polls: lat.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), errors: bad, onSiteTakes: take.length, onSiteTakeFailures: take.filter((t) => t.status !== 201).length,
      onSiteTakeP95: Math.round(take.map((t) => t.ms).sort((a, b) => a - b)[Math.floor(take.length * 0.95)]), via: 'BFF direct, one X-Forwarded-For per phone' }
    check('12 p95 under 300 ms, no error', lat.length > loops * 8 && q(0.95) < 300 && Object.keys(bad).length === 0, notes.load)
    check('12 the on-site takes all succeeded while the loops ran', take.length > 20 && take.every((t) => t.status === 201), take.filter((t) => t.status !== 201))
  })

  await stage('13 Flowable calls as the product makes them', async () => {
    const q = async (b: Json) => (await gw('/workflow/query/tasks', { method: 'POST', body: { size: 1, ...b } })).body
    const none = await q({ processDefinitionKey: KEY, withoutCategory: true }), cat = await q({ processDefinitionKey: KEY, category: 'hang-cho' })
    const group = await q({ processDefinitionKey: KEY, candidateGroupIn: ['zz-quay', 'zz-phong'], withoutCategory: true })
    notes.withoutCategory = { ofThisProcess: none.total, withCategory: cat.total, candidateGroupInPlusWithout: group.total }
    check('13a withoutCategory leaves out every dispatched task (positive control in step 14)', none.total === 0 && cat.total > 0 && group.total === 0, notes.withoutCategory)

    const wait = await q({ processDefinitionKey: KEY, taskDefinitionKey: 'tiepDon', unassigned: true, sort: 'createTime', order: 'desc' })   // the newest: it holds no variables of its own yet
    const tid = wait.data[0].id
    const claims = await Promise.all(['a1', 'a2', 'a3', 'a4', 'a5', 'a6'].map((a) => gw('/workflow/runtime/tasks/' + tid, { method: 'POST', body: { action: 'claim', assignee: a } })))
    const winners = claims.filter((c) => c.status === 200).length
    const later = await gw('/workflow/runtime/tasks/' + tid, { method: 'POST', body: { action: 'claim', assignee: 'a7' } })
    const free = await gw('/workflow/runtime/tasks/' + tid, { method: 'POST', body: { action: 'claim', assignee: null } })
    notes.parallelClaim = { statuses: claims.map((c) => c.status).sort(), winners, laterClaimByAnother: later.status, unclaim: free.status, loserBody: claims.find((c) => c.status !== 200)?.body?.message ?? null }
    check('13b exactly one of six parallel claims wins', winners === 1, notes.parallelClaim)

    const vars = [{ name: 'quay', scope: 'local', type: 'string', value: 'Quầy thử' }, { name: 'goiLai', scope: 'local', type: 'integer', value: 0 }]
    const oldPut = await gw('/workflow/runtime/tasks/' + tid + '/variables', { method: 'PUT', body: vars })     // what the first version of the counter code sent
    const created = await gw('/workflow/runtime/tasks/' + tid + '/variables', { method: 'POST', body: vars })
    const again = await gw('/workflow/runtime/tasks/' + tid + '/variables', { method: 'POST', body: vars })
    const updated = await gw('/workflow/runtime/tasks/' + tid + '/variables/quay', { method: 'PUT', body: { ...vars[0], value: 'Quầy mới' } })
    const missing = await gw('/workflow/runtime/tasks/' + tid + '/variables/chuaCo', { method: 'PUT', body: { name: 'chuaCo', scope: 'local', type: 'string', value: 'x' } })
    const read = (await gw('/workflow/runtime/tasks/' + tid + '/variables?scope=local')).body
    notes.taskLocalVariables = { putOnCollection: oldPut.status, postNew: created.status, postExisting: again.status, putOne: updated.status, putMissing: missing.status,
      readBack: Array.isArray(read) ? read.map((v: Json) => v.name + ':' + v.scope + '=' + v.value).sort() : read }
    check('13c task-local variables: POST creates, PUT on one name updates, all read back as local (PUT on the collection is not supported)', created.status === 201 && again.status === 409 && updated.status === 200 && missing.status === 404 && oldPut.status >= 400
      && Array.isArray(read) && read.some((v: Json) => v.name === 'quay' && v.scope === 'local' && v.value === 'Quầy mới'), notes.taskLocalVariables)

    const dayStart = iso(Math.floor((Date.now() + 7 * 3_600_000) / 86_400_000) * 86_400_000 - 7 * 3_600_000)
    const hq = new URLSearchParams({ processDefinitionKey: KEY, taskDefinitionKey: 'tiepDon', finished: 'true', taskCompletedAfter: dayStart, sort: 'endTime', order: 'desc', size: '10' })
    const asCalledBefore = await gw('/workflow/history/historic-task-instances?' + new URLSearchParams({ ...Object.fromEntries(hq), taskCompletedAfter: dayStart.replace('Z', '.000Z') }))
    notes.dateWithFractionStatus = { taskCompletedAfter: asCalledBefore.status, body: String(asCalledBefore.body?.exception ?? '').slice(0, 120) }
    const hist = await gw('/workflow/history/historic-task-instances?' + hq)
    const rows: Json[] = hist.body.data ?? []
    notes.taskHistory = { status: hist.status, rows: rows.length, withClaimTime: rows.filter((r) => r.claimTime).length, sortedNewestFirst: rows.every((r, i) => i === 0 || r.endTime <= rows[i - 1].endTime), onlyToday: rows.every((r) => r.endTime >= dayStart) }
    check('13d taskCompletedAfter and sort=endTime are honoured, rows carry claimTime', hist.status === 200 && rows.length >= 3 && notes.taskHistory.withClaimTime === rows.length && notes.taskHistory.sortedNewestFirst && notes.taskHistory.onlyToday, notes.taskHistory)
    const after = await gw('/workflow/history/historic-task-instances?' + new URLSearchParams({ processDefinitionKey: KEY, taskDefinitionKey: 'tiepDon', finished: 'true', taskCompletedAfter: iso(Date.now() + 86_400_000), size: '10' }))
    check('13d taskCompletedAfter in the future returns nothing', after.status === 200 && after.body.total === 0, after.body.total)
    const waitingTicket = (await api(USERS.quay1, '/hang-cho')).body.cho?.[3]?.so
    const pw = waitingTicket ? await phieu(waitingTicket) : null
    notes.estimate = pw ? { so: waitingTicket, truoc: pw.truoc, uocTinhPhut: pw.uocTinhPhut ?? null } : null
    check('13d the waiting-time estimate shows once three were served (product path of the history call)', pw && typeof pw.uocTinhPhut === 'number', notes.estimate)

    // A finished case: the no-show above was deleted, and one case is served at both steps now.
    const g1 = await goi(USERS.quay1, 'Quầy 1'); await finish(USERS.quay1, g1.body.task.taskId)
    const g2 = await goi(USERS.phong, 'Phòng 1'); const fin = await finish(USERS.phong, g2.body.task?.taskId)
    const base = { processDefinitionKey: KEY, size: '200' }
    const f = async (extra: Record<string, string>) => (await gw('/workflow/history/historic-process-instances?' + new URLSearchParams({ ...base, ...extra }))).body
    const finished = await f({ finished: 'true' }), before = await f({ finished: 'true', finishedBefore: iso(Date.now() + 86_400_000) })
    const ancient = await f({ finished: 'true', finishedBefore: '2000-01-01T00:00:00Z' }), all = await f({})
    // don-dep.ts sends new Date(..).toISOString(), with the fraction
    const st = (await gw('/workflow/history/historic-process-instances?' + new URLSearchParams({ ...base, finished: 'true', finishedBefore: new Date().toISOString() }))).status
    notes.finishedFilters = { statusAsDonDepCalls: st, finished: finished.total, finishedBeforeTomorrow: before.total, finishedBefore2000: ancient.total, unfiltered: all.total, caseEndedByServing: fin.status,
      finishedAre: (finished.data ?? []).map((h: Json) => (h.endTime ? 'ended' : 'running') + (h.deleteReason ? ':' + h.deleteReason : '')) }
    check('13e finished and finishedBefore are honoured (date without fraction)', finished.total >= 1 && (finished.data ?? []).every((h: Json) => h.endTime) && before.total === finished.total && ancient.total === 0 && all.total > finished.total, notes.finishedFilters)
  })

  await stage('14 beside internal work', async () => {
    const list = (await api('nv.mkt', '/processes')).body as Json[]
    const p = list.find((x) => x.key === 'tam-ung') ?? list.find((x) => !x.congKhai)
    check('14 an ordinary process is startable', Boolean(p), list.map((x) => x.key))
    const values: Record<string, unknown> = {}
    for (const fld of p.fields.filter((x: Json) => x.writable !== false)) values[fld.id] = fld.type === 'long' ? 1500000 : fld.type === 'enum' ? fld.enumValues?.[0]?.id : fld.type === 'date' ? new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) : 'Thử ' + fld.id
    const made = await api('nv.mkt', '/requests', { method: 'POST', body: { processId: p.id, values } })
    check('14 internal request is created', made.status === 201 || made.status === 200, [made.status, JSON.stringify(made.body).slice(0, 300)])
    const pid = made.body.process_instance_id ?? made.body.processInstanceId
    let tasks: Json[] = []
    for (let i = 0; i < 45 && !tasks.length; i++) { tasks = (await gw('/workflow/runtime/tasks?processInstanceId=' + pid)).body.data ?? []; if (!tasks.length) await sleep(1000) }   // a screening step may run first
    notes.internal = { key: p.key, openTasks: tasks.map((t: Json) => t.taskDefinitionKey) }
    // positive control for 13a: an inbox task has no category, and the product query finds it
    const inbox = await gw('/workflow/query/tasks', { method: 'POST', body: { processInstanceId: pid, withoutCategory: true, size: 5 } })
    check('13a positive control: withoutCategory finds the internal inbox task', inbox.body.total >= 1 && tasks.length >= 1, [inbox.body.total, tasks.length])
    let completed: Json = null
    for (const t of tasks) {
      for (const u of ['tp.mkt', 'giamdoc', 'ketoan', 'qt.quytrinh', 'admin', 'nv.mkt']) {
        const mine = ((await api(u, '/tasks')).body as Json[] | string) as Json[]
        if (!Array.isArray(mine) || !mine.some((x) => x.id === t.id)) continue
        const detail = (await api(u, '/tasks/' + t.id)).body
        const decision = detail.form?.find?.((x: Json) => x.id === 'decision' || x.id === 'quyetDinh')
        completed = { by: u, status: (await api(u, '/tasks/' + t.id, { method: 'POST', body: { values: decision ? { [decision.id]: decision.enumValues?.[0]?.id ?? 'duyet' } : {} } })).status }
        break
      }
      if (completed) break
    }
    notes.internal.firstStep = completed
    check('14 the first step of the internal request completes', completed?.status === 200, notes.internal)
    const paths = ['/insights/processes', '/operations', '/operations/' + KEY, '/operations/' + p.key, '/overview', '/overview/nguon-goc', '/ban-tin', '/ban-tin/giao-tam', '/thay-doi', '/thay-doi/' + KEY, '/thay-doi/' + KEY + '/duong-di',
      '/lien-thong/ban-do', '/lien-thong/phieu', '/theo-ngay', '/hop-den', '/hop-den/cho', '/requests', '/tasks', '/handled', '/processes', '/bai-hoc', '/ban-sao/tim?q=ph%C3%B2ng']
    const failed: Json[] = [], seen: Record<string, Record<string, number | string>> = {}
    for (const u of ['admin', 'qt.quytrinh', 'giamdoc', 'nv.mkt']) {
      seen[u] = {}
      for (const path of paths) { const r = await api(u, path); seen[u][path] = r.status + (r.status !== 200 ? ':' + String(r.body?.message ?? '').slice(0, 50) : ''); if (r.status >= 500) failed.push([u, path, r.status, JSON.stringify(r.body).slice(0, 200)]) }
    }
    notes.readerStatuses = Object.fromEntries(Object.entries(seen).map(([u, m]) => [u, Object.entries(m).filter(([, s]) => !String(s).startsWith('200')).map(([k, s]) => k + '=' + s)]))
    check('14 no 5xx on any reader, as administrator or as staff', failed.length === 0, failed)
    const mine = (await api('nv.mkt', '/requests')).body as Json[]
    check('14 the internal request is listed as before, and no public case is in the requester list', Array.isArray(mine) && mine.some((r) => (r.process_instance_id ?? r.processInstanceId) === pid) && !mine.some((r) => JSON.stringify(r).includes(KEY)), mine.length)
    const ops = (await api('admin', '/operations/' + KEY)).body
    notes.operationsBoardOfPublicProcess = typeof ops === 'object' ? Object.keys(ops) : String(ops).slice(0, 100)
    await gw('/workflow/runtime/process-instances/' + pid + '?deleteReason=thu', { method: 'DELETE' })
    await gw('/data/requests?process_instance_id=eq.' + pid, { method: 'DELETE' })
  })

  await stage('15 whole-run log', async () => {
    const needles = [...tickets.values()].flatMap((t) => [t.cccd, t.hoTen])
    const log = dockerLog()
    check('15 the BFF log of the whole run holds no raw CCCD or name (' + needles.length + ' values)', hits(log, needles).length === 0, hits(log, needles).length)
    check('15 the log has no secret', !log.includes(PW) && !log.includes(env.DINH_DANH_SECRET), 'found')
    const lines = log.split('\n').filter((l) => /"level":(50|60)/.test(l))
    notes.logErrorLines = { count: lines.length, sample: lines.slice(0, 3).map((l) => l.slice(0, 240)) }
  })
} finally {
  try { notes.cleanAfter = await cleanup() } catch (e) { notes.cleanAfter = 'cleanup failed: ' + String((e as Error).message) }
  const left = notes.cleanAfter as Json
  check('clean-up left nothing', left && typeof left === 'object' && Object.values(left).every((n) => n === 0), left)
  results.failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
  results.passed = Object.values(checks).filter(Boolean).length
  console.log(JSON.stringify(results, null, 1))
  process.exitCode = (results.failed as string[]).length ? 1 : 0
}
