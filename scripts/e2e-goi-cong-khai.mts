#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Walks every public service of an installed pack from "take a number" to "done", as the pack's own people, twice: once giving
// the first choice of every step form and once the last, so both sides of a two-way branch are walked. Nothing here knows a
// pack: it reads the pack folder (who holds which group, which steps are called in line) and asks the running app what to fill.
// Where a called number can move to another line (another room), the second walk moves it once and checks that the later
// steps follow it. It is the acceptance run of a file-only pack (spec 2026-12-05 dich-vu-cong-khai, sections 1 and 17).
// Usage: node scripts/e2e-goi-cong-khai.mts app/goi/<pack>
//   The stack is up and the pack was installed by ./scripts/reset-demo.sh --goi <pack>, so its people sign in with
//   DEMO_USER_PASSWORD. ENV_FILE and PLACETFLOW_URL override the defaults. Prints ONE JSON object and exits 1 when a check
//   is false; "notes" says who served each step. Never prints a secret. Safe to run again: each run uses identity numbers
//   of its own, and it serves any number an earlier, broken run left in a line before its own.
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { dataObjects, parseXml } from '../app/server/workflow/bpmn.ts'
import { congKhaiOf, hangChoOf } from '../app/server/workflow/cong-khai.ts'

type Json = any // shortcut: a test script reads many shapes; typing each response would be longer than the script
const dir = resolve(process.argv[2] ?? '') + '/'
if (!process.argv[2]) { console.error('usage: node scripts/e2e-goi-cong-khai.mts app/goi/<pack>'); process.exit(2) }
const env: Record<string, string> = Object.fromEntries(readFileSync(process.env.ENV_FILE ?? new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map((m) => [m![1], m![2].replace(/^"|"$/g, '')]))
const APP = process.env.PLACETFLOW_URL ?? env.PUBLIC_URL ?? 'http://localhost:9080'
const checks: Record<string, boolean> = {}, notes: Record<string, Json> = {}
const check = (name: string, ok: unknown, detail?: unknown): void => { checks[name] = Boolean(ok); if (!ok) notes[name + ' (detail)'] = detail ?? null }

// --- The pack: who holds which group, and what each public process declares ---
const people = readFileSync(dir + 'nhan-vien.csv', 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).slice(1).filter((l) => l.trim()).map((l) => l.split(','))
  .map(([ma, , , , roles]) => ({ ma, roles: (roles ?? '').split(' ').filter(Boolean) }))
const holders = (group: string): string[] => people.filter((p) => p.roles.includes(group)).map((p) => p.ma)
const services = readdirSync(dir + 'processes').filter((f) => f.endsWith('.bpmn20.xml')).map((f) => {
  const xml = readFileSync(dir + 'processes/' + f, 'utf8')
  const config = dataObjects(parseXml(xml))
  const starters = (xml.match(/flowable:candidateStarterGroups="([^"]*)"/)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return { key: f.slice(0, -'.bpmn20.xml'.length), cfg: congKhaiOf(config), steps: hangChoOf(config), starters }
}).filter((s) => s.cfg)

// --- HTTP, as in scripts/thu-dich-vu.mts ---
async function http(url: string, init: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<{ status: number; body: Json }> {
  const res = await fetch(url, { method: init.method ?? 'GET', headers: { ...(init.body !== undefined && { 'Content-Type': 'application/json' }), ...init.headers }, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
  const raw = await res.text()
  let body: Json = raw
  try { body = JSON.parse(raw) } catch { /* not JSON */ }
  return { status: res.status, body }
}
const tokens = new Map<string, { t: Promise<string>; exp: number }>()
async function tokenOf(user: string): Promise<string> {
  const hit = tokens.get(user)
  if (hit && Date.now() < hit.exp) return hit.t
  const t = (async () => {
    const res = await fetch(APP + '/auth/realms/placetflow/protocol/openid-connect/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password: env.DEMO_USER_PASSWORD }) })
    const j = await res.json() as Json
    if (!j.access_token) throw new Error('no token for ' + user + ': ' + String(j.error_description ?? j.error ?? 'unknown'))
    return j.access_token as string
  })()
  tokens.set(user, { t, exp: Date.now() + 25_000 })
  t.catch(() => tokens.delete(user))
  return t
}
const api = async (user: string, path: string, init: { method?: string; body?: unknown } = {}) => http(APP + '/api' + path, { ...init, headers: { Authorization: 'Bearer ' + await tokenOf(user) } })
const pub = (path: string) => http(APP + '/public' + path)

// --- What to type: the first choice on walk 0, the last on walk 1; an identity number of this run ---
const RUN = Math.floor(Date.now() / 1000) % 400_000
const cccdOf = (year: number, n: number): string => '001' + (year < 2000 ? '0' : '2') + String(year % 100).padStart(2, '0') + String(n).padStart(6, '0')
const choice = <T,>(list: T[], walk: number): T => (walk ? list[list.length - 1] : list[0])
const startValues = (fields: Json[], walk: number): Record<string, Json> => Object.fromEntries(fields.filter((f) => f.batBuoc).map((f) => [f.id,
  f.caNhan?.kind === 'cccd' ? cccdOf(walk ? 1948 : 1990, RUN * 2 + walk)
  : f.kieu === 'enum' ? choice(f.giaTri as Json[], walk).id : f.kieu === 'long' ? 1 : 'Nguyễn Văn Thử']))
const stepValues = (form: Json[], walk: number): Record<string, Json> => Object.fromEntries(form.filter((f) => f.required && f.writable !== false).map((f) => [f.id,
  f.type === 'enum' ? choice(f.enumValues as Json[], walk).id : f.type === 'long' ? 1 : 'Thử']))

// --- One walk of one service ---
const ENDED = ['xong', 'vang', 'huy', 'het-gio', 'tu-choi']
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Walk = { visited: string[]; served: string[]; moved: { variable: string; to: string } | null }
async function walk(s: (typeof services)[number], n: number): Promise<Walk> {
  const ma = s.cfg!.ma, at = ma + ' walk ' + (n + 1)
  const issuer = s.starters.flatMap(holders)[0]
  check(at + ': somebody of the pack may issue a number', issuer, s.starters)
  const page = await api(issuer, '/dich-vu/' + ma)
  check(at + ': the service page opens for the issuer', page.status === 200 && Array.isArray(page.body.truong), [page.status, page.body])
  const taken = await api(issuer, '/dich-vu/' + ma + '/phieu', { method: 'POST', body: { values: startValues(page.body.truong, n) } })
  check(at + ': a number is issued', taken.status === 201 && taken.body.so && taken.body.maXem, [taken.status, taken.body])
  const { so, maXem } = taken.body as { so: string; maXem: string }
  const lines = [...new Set(people.flatMap((p) => p.roles))]
  const visited: string[] = [], served: string[] = []
  let moved: { variable: string; to: string } | null = null, state = '', waited = 0
  for (let hop = 0; hop < 60 && waited < 20; hop++) {
    state = (await pub('/phieu/' + maXem)).body.trangThai
    if (ENDED.includes(state)) break
    // The app's picture of the lines is up to two seconds old: between two steps a number can read as called or in progress.
    if (state !== 'cho') { waited++; await sleep(1000); continue }
    // Whoever has this number in a line of theirs calls it. A number left by an earlier run comes first and is served the same way.
    let server = ''
    for (const p of people.filter((x) => x.roles.some((r) => lines.includes(r)))) {
      const line = await api(p.ma, '/hang-cho')
      if (line.status === 200 && (line.body.cho as Json[]).some((c) => c.so === so)) { server = p.ma; break }
    }
    if (!server) { waited++; await sleep(1000); continue }
    const called = await api(server, '/hang-cho/goi', { method: 'POST', body: { quay: 'Thử' } })
    const task = called.body.task
    // An old picture can show a number somebody just took: the call then finds nothing or is told to try again.
    if (called.status === 409 || (called.status === 200 && !task)) { waited++; await sleep(1000); continue }
    if (called.status !== 200) { check(at + ': ' + server + ' calls a number', false, [called.status, called.body]); break }
    const detail = await api(server, '/tasks/' + task.taskId)
    const step = detail.body.taskDefinitionKey as string
    const decl = s.steps[step]
    if (task.so === so && n === 1 && !moved && decl && 'from' in decl && task.chuyenToi?.length) {
      const to = task.chuyenToi[0] as string
      const sent = await api(server, '/hang-cho/' + task.taskId + '/chuyen', { method: 'POST', body: { nhom: to } })
      check(at + ': ' + so + ' moves from one line of step ' + step + ' to ' + to, sent.status === 200, [sent.status, sent.body])
      if (sent.status !== 200) break
      moved = { variable: decl.from, to }
      served.push(step + ' moved by ' + server + ' to ' + to)
      continue
    }
    if (task.so === so && moved && decl && 'from' in decl && decl.from === moved.variable) {
      check(at + ': step ' + step + ' is served in the line the number was moved to', holders(moved.to).includes(server), { server, moved })
    }
    const done = await api(server, '/tasks/' + task.taskId, { method: 'POST', body: { values: stepValues(detail.body.form ?? [], n) } })
    if (done.status !== 200) { check(at + ': step ' + step + ' completes', false, [done.status, done.body]); break }
    if (task.so === so) { visited.push(step); served.push(step + ' by ' + server) }
  }
  check(at + ': ' + so + ' ends as done', state === 'xong', { state, visited, waited })
  return { visited, served, moved }
}

for (const s of services) {
  const a = await walk(s, 0), b = await walk(s, 1)
  const all = [...new Set([...a.visited, ...b.visited])].sort(), want = Object.keys(s.steps).sort()
  check(s.cfg!.ma + ': the two walks pass every called step', JSON.stringify(all) === JSON.stringify(want), { visited: [a.visited, b.visited], want })
  notes[s.cfg!.ma] = { first: a.served, last: b.served, moved: b.moved }
}
check('the pack has a public service', services.length > 0)
console.log(JSON.stringify({ pack: process.argv[2], checks, notes }, null, 1))
process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
