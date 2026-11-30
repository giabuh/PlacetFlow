#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Runs one simulated day through the public API, each person with their own password-grant token (as scripts/e2e*.sh do).
// Usage: node chay-ngay.mts --ngay N [--seed 2411] [--base http://localhost:19080] [--cong-ty <cong-ty.json>] [--out <dir>] [--kho]
// --kho: dry run (no writes): tokens for nv.mkt and tp.mkt, discovery, the plan; nothing is POSTed.
// Exit 0 when the day ran (failed actions are logged); 1 only when the harness itself cannot run.
import { readFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mulberry32, pick, int, flags, demoPassword, tinyJpeg, tinyPng, type Rng } from './lib.mts'
import { planDay, APPROVER_ROLES, type PlanPerson, type TaskHint } from './ke-hoach.mts'

type ReviewAction = 'approve' | 'reject' | 'request-change'
type FormOption = { id: string; name?: string }
type FormField = { id: string; type?: string; writable?: boolean; device?: string; enumValues?: FormOption[] }
type DeviceCtx = { rng: Rng; user: string; upload: (name: string, type: string, bytes: Buffer) => Promise<string>; now?: Date }
type TaskRow = { id: string; createTime: string; processKey?: string; name?: string; ownRequest?: boolean }
type ProcessCatalogItem = { id: string; key: string; fields?: FormField[] }
type TaskDetail = { name: string; mode: string; form: FormField[]; needsPasskey?: boolean }
type RequestRow = { taskId?: string; process_key?: string; process_instance_id: string }
type CallOpts = { body?: Buffer | Record<string, unknown>; headers?: Record<string, string>; main?: boolean; process?: string | null }

const REVIEW_DECISION: Record<ReviewAction, RegExp> = { approve: /^(duyet|dong-y|chap-nhan|ap-dung)$/, reject: /^tu-choi$/, 'request-change': /^bo-sung$/ }
const COMMENTS: Record<ReviewAction, string> = { approve: 'Đồng ý, đã kiểm tra.', reject: 'Không phù hợp với kế hoạch tháng này.', 'request-change': 'Bổ sung thêm thông tin chứng từ.' }

// The value of one device field in the exact shape the server validates (app/server/requests/device.ts).
export async function deviceValue(kind: string, { rng, user, upload, now = new Date() }: DeviceCtx): Promise<string | undefined> {
  if (kind === 'photo') return JSON.stringify([await upload('anh.jpg', 'image/jpeg', tinyJpeg(`${user} ${now.toISOString()} ${rng()}`))])
  if (kind === 'signature') return upload('chu-ky.png', 'image/png', tinyPng())
  if (kind === 'location') {
    // Around Hồ Chí Minh City (10.7769, 106.7009), a few hundred metres.
    const lat = Number((10.7769 + (rng() - 0.5) * 0.01).toFixed(6)), lng = Number((106.7009 + (rng() - 0.5) * 0.01).toFixed(6))
    return JSON.stringify({ lat, lng, acc: int(rng, 5, 60), at: now.toISOString() })
  }
  if (kind === 'scan') return `SP${int(rng, 100000, 999999)}-${int(rng, 10, 99)}`
  return undefined
}

// Values for every writable field of a form: planned ones win, the rest by type. `skip` fields are left to the caller.
export async function fillForm(fields: FormField[], planned: Record<string, string | number> = {}, ctx: DeviceCtx, skip: string[] = []): Promise<Record<string, string | number | undefined>> {
  const values: Record<string, string | number | undefined> = {}
  for (const f of fields.filter((x) => x.writable && !skip.includes(x.id))) {
    if (planned[f.id] !== undefined && !f.device) values[f.id] = planned[f.id]
    else if (f.device) values[f.id] = await deviceValue(f.device, ctx)
    else if (f.type === 'enum') values[f.id] = pick(ctx.rng, f.enumValues ?? [{ id: '' }]).id
    else if (f.id === 'attachment') values[f.id] = await ctx.upload('chung-tu.txt', 'text/plain', Buffer.from(`Chứng từ thử nghiệm của ${ctx.user}`))
    else if (/mst/i.test(f.id)) values[f.id] = String(int(ctx.rng, 1e9, 9.99e9))
    else if (/^(han|ngay)/i.test(f.id)) values[f.id] = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
    else if (f.type === 'long') values[f.id] = int(ctx.rng, 1, 50) * 100000
    else values[f.id] = f.id === 'title' ? `Đề nghị thử nghiệm của ${ctx.user}` : `Nội dung thử nghiệm ${int(ctx.rng, 1, 999)}`
  }
  return values
}

// Which inbox task a hint points at: filter by `match` (process key or step name), order, then wrap `nth` into the list.
export function chooseTask(tasks: TaskRow[], hint: TaskHint = {}): TaskRow | null {
  let list = tasks.filter((t) => !t.ownRequest)
  if (hint.match) { const re = new RegExp(hint.match, 'i'); list = list.filter((t) => re.test(`${t.processKey ?? ''} ${t.name ?? ''}`)) }
  list.sort((a, b) => Date.parse(a.createTime) - Date.parse(b.createTime))
  if (hint.order === 'newest') list.reverse()
  return list.length ? list[(hint.nth ?? 0) % list.length] : null
}

// The decision option of a review form for an action, or undefined when the step has none.
export const decisionOption = (form: FormField[], kind: ReviewAction): FormOption | undefined => (form.find((p) => p.id === 'decision')?.enumValues ?? []).find((e) => REVIEW_DECISION[kind].test(e.id))

async function main(): Promise<number> {
  const f = flags(process.argv.slice(2))
  const day = Number(f.ngay)
  if (!Number.isInteger(day) || day < 1) { console.error('Dùng: node chay-ngay.mts --ngay N [--seed 2411] [--base URL] [--cong-ty <tệp>] [--out <thư mục>] [--kho]'); return 1 }
  const seed = Number(f.seed ?? 2411), dry = f.kho === true
  const base = String(f.base ?? process.env.PLACETFLOW_URL ?? 'http://localhost:19080').replace(/\/$/, '')
  const out = String(f.out ?? 'out')
  const password = demoPassword()
  if (!password) { console.error('Thiếu DEMO_USER_PASSWORD (biến môi trường hoặc .env)'); return 1 }
  let people: PlanPerson[]
  if (dry) people = [{ username: 'nv.mkt', role: 'nhan-vien' }, { username: 'tp.mkt', role: 'truong-phong' }]
  else {
    try { people = (JSON.parse(readFileSync(String(f['cong-ty'] ?? join(out, 'cong-ty.json')), 'utf8')) as { people: PlanPerson[] }).people } catch (e) { console.error(`Không đọc được tệp công ty: ${(e as Error).message}`); return 1 }
  }
  mkdirSync(out, { recursive: true })
  const logFile = join(out, dry ? `ngay-${day}-kho.jsonl` : `ngay-${day}.jsonl`)
  const log = (e: Record<string, unknown>): void => appendFileSync(logFile, JSON.stringify(e) + '\n')

  const tokens = new Map<string, string | null>()
  async function token(user: string): Promise<string | null> {
    if (tokens.has(user)) return tokens.get(user)!
    const t0 = Date.now()
    let status = 0, error: string | null = null, value: string | null = null
    try {
      const r = await fetch(`${base}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
        body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password }) })
      status = r.status
      if (r.ok) value = (await r.json() as { access_token: string }).access_token
      else error = `token ${r.status}`
    } catch (e) { error = String((e as Error).message ?? e) }
    log({ at: new Date().toISOString(), user, action: 'token', method: 'POST', path: '/auth/realms/placetflow/protocol/openid-connect/token', status, ms: Date.now() - t0, error })
    tokens.set(user, value)
    return value
  }

  // One API call: timed, logged without body or query. `main` marks the call that decides an action.
  async function call<T = unknown>(user: string, action: string, method: string, path: string, { body, headers = {}, main = false, process: proc = null }: CallOpts = {}): Promise<{ status: number; data: T; error: string | null; ok: boolean }> {
    const t0 = Date.now()
    let status = 0, data = null as T, error: string | null = null
    try {
      const tk = await token(user)
      if (!tk) throw new Error('không có token')
      const isRaw = Buffer.isBuffer(body)
      const r = await fetch(`${base}/api${path}`, { method, headers: { authorization: `Bearer ${tk}`, ...(body !== undefined && !isRaw && { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : isRaw ? body as BodyInit : JSON.stringify(body) })
      status = r.status
      const text = await r.text()
      try { data = text ? JSON.parse(text) : null as T } catch { data = text as T }
      if (!r.ok) error = (typeof data === 'object' && (data as { message?: string } | null)?.message) || (typeof data === 'object' && (data as { error?: string } | null)?.error) || String(text).slice(0, 200) || `HTTP ${r.status}`
    } catch (e) { error = String((e as Error).message ?? e) }
    log({ at: new Date().toISOString(), user, action, method, path: path.split('?')[0], status, ms: Date.now() - t0, error, process: proc, ...(main && { main: true }) })
    return { status, data, error, ok: status >= 200 && status < 300 }
  }
  const skip = (user: string, action: string, why: string, proc: string | null = null): void => log({ at: new Date().toISOString(), user, action, method: '', path: '', status: 0, ms: 0, error: `bỏ qua: ${why}`, process: proc, main: true })

  // Discovery: the processes each kind of person can start, merged by key (a plan needs one list for everybody).
  const catalog = new Map<string, ProcessCatalogItem[]>() // user -> processes
  const loadCatalog = async (user: string): Promise<ProcessCatalogItem[]> => {
    if (!catalog.has(user)) { const r = await call<ProcessCatalogItem[]>(user, 'catalog', 'GET', '/processes'); catalog.set(user, r.ok ? r.data : []) }
    return catalog.get(user)!
  }
  const sample = dry ? people : [...new Map(people.map((p) => [p.role, p])).values()]
  const known = new Map<string, ProcessCatalogItem>()
  for (const p of sample) for (const d of await loadCatalog(p.username)) if (!known.has(d.key)) known.set(d.key, d)
  if (!people.some((p) => tokens.get(p.username))) { console.error('Không lấy được token của ai'); return 1 }
  const processes = [...known.values()].map((d) => ({ key: d.key, fields: (d.fields ?? []).filter((x) => x.writable).map(({ id, type, device }) => ({ id, type, ...(device && { device }) })) }))
  const plan = planDay({ seed, day, people, processes })

  if (dry) {
    console.log(`Chạy khô ngày ${day} (không ghi): ${[...tokens.entries()].map(([u, t]) => `${u}:${t ? 'token ok' : 'KHÔNG có token'}`).join(', ')}`)
    console.log(`Quy trình thấy được (${processes.length}): ${processes.map((p) => `${p.key}[${p.fields.map((x) => x.device ? `${x.id}:${x.device}` : x.id).join(',')}]`).join('; ') || '(không có)'}`)
    for (const p of people) {
      const r = await call<TaskRow[]>(p.username, 'tasks', 'GET', '/tasks')
      const list = r.ok ? r.data : []
      const first = chooseTask(list, { order: 'oldest', nth: 0 })
      let detail = ''
      if (first) { const d = await call<TaskDetail>(p.username, 'task-detail', 'GET', `/tasks/${encodeURIComponent(first.id)}`); detail = d.ok ? ` | việc cũ nhất: mode=${d.data.mode}, quyết định=[${(d.data.form.find((x) => x.id === 'decision')?.enumValues ?? []).map((e) => e.id).join(',')}], needsPasskey=${d.data.needsPasskey === true}` : ` | chi tiết lỗi ${d.status}` }
      console.log(`  ${p.username} (${p.role}): hộp việc ${list.length} việc${detail}`)
    }
    console.log(`Kế hoạch (kho) ngày ${day}: ${plan.length} việc: ${plan.map((a) => `${a.user}:${a.kind}${a.process ? `(${a.process})` : ''}`).join(', ')}`)
    console.log(`Nhật ký: ${logFile}`)
    return 0
  }

  const rngOf = (i: number): Rng => mulberry32(seed * 1000 + day + i * 7919)
  const byUser = Map.groupBy(plan.map((a, i) => ({ ...a, i })), (a) => a.user)
  for (const [user, actions] of byUser) {
    const upload = async (name: string, type: string, bytes: Buffer): Promise<string> => {
      const r = await call<{ key: string }>(user, 'upload', 'POST', '/files', { body: bytes, headers: { 'content-type': type, 'x-file-name': encodeURIComponent(name) } })
      if (!r.ok) throw new Error(`tải tệp lỗi ${r.status}`)
      return r.data.key
    }
    for (const a of actions) {
      const ctx = { rng: rngOf(a.i), user, upload }
      try {
        if (a.kind === 'submit') {
          const proc = (await loadCatalog(user)).find((d) => d.key === a.process)
          if (!proc) { skip(user, a.kind, 'không được bắt đầu quy trình này', a.process); continue }
          const values = await fillForm(proc.fields!, a.values, ctx)
          await call(user, a.kind, 'POST', '/requests', { body: { processId: proc.id, values }, main: true, process: a.process })
        } else if (a.kind in REVIEW_DECISION) {
          const tasks = await call<TaskRow[]>(user, a.kind, 'GET', '/tasks')
          const task = tasks.ok ? chooseTask(tasks.data, a.taskHint) : null
          if (!task) { skip(user, a.kind, tasks.ok ? 'không có việc phù hợp trong hộp việc' : 'không đọc được hộp việc'); continue }
          const d = await call<TaskDetail>(user, a.kind, 'GET', `/tasks/${encodeURIComponent(task.id)}`, { process: task.processKey })
          if (!d.ok) continue
          const option = d.data.mode === 'review' ? decisionOption(d.data.form, a.kind as ReviewAction) : null
          if (!option) { skip(user, a.kind, `bước "${d.data.name}" không có lựa chọn này`, task.processKey); continue }
          const values: Record<string, string | number | undefined> = { ...(await fillForm(d.data.form, {}, ctx, ['decision'])), decision: option.id }
          if (d.data.form.some((p) => p.id === 'comment' && p.writable)) values.comment = COMMENTS[a.kind as ReviewAction]
          if (d.data.needsPasskey) {
            const { decideWithPasskey } = await import('./passkey.mts')
            const r = await decideWithPasskey({ base, user, password, taskId: task.id, decision: { label: option.name!, comment: values.comment as string | undefined }, out })
            log({ at: new Date().toISOString(), user, action: a.kind, method: 'POST', path: `/tasks/${task.id}`, status: r.status, ms: r.ms, error: r.error ?? (r.status >= 400 ? `HTTP ${r.status}` : null), process: task.processKey, main: true, passkey: true })
          } else await call(user, a.kind, 'POST', `/tasks/${encodeURIComponent(task.id)}`, { body: { values }, main: true, process: task.processKey })
        } else if (a.kind === 'revise') {
          const mine = await call<RequestRow[]>(user, a.kind, 'GET', '/requests')
          const row = mine.ok ? mine.data.find((r) => r.taskId) : null
          if (!row) { skip(user, a.kind, 'không có đề nghị nào đang chờ bổ sung'); continue }
          const d = await call<TaskDetail>(user, a.kind, 'GET', `/tasks/${encodeURIComponent(row.taskId!)}`, { process: row.process_key })
          if (!d.ok) continue
          const values = await fillForm(d.data.form, {}, ctx)
          await call(user, a.kind, 'POST', `/tasks/${encodeURIComponent(row.taskId!)}`, { body: { values }, main: true, process: row.process_key })
        } else { // comment: follow a request of one's own (the API has no free comment; this is the read a person does while waiting)
          const mine = await call<RequestRow[]>(user, a.kind, 'GET', '/requests')
          const row = mine.ok && mine.data.length ? pick(ctx.rng, mine.data) : null
          if (!row) { skip(user, a.kind, 'chưa có đề nghị nào để theo dõi'); continue }
          await call(user, a.kind, 'GET', `/requests/${encodeURIComponent(row.process_instance_id)}/timeline`, { main: true, process: row.process_key })
        }
      } catch (e) {
        log({ at: new Date().toISOString(), user, action: a.kind, method: '', path: '', status: 0, ms: 0, error: String((e as Error).message ?? e), process: a.process ?? null, main: true })
      }
    }
  }
  console.log(`Ngày ${day}: ${plan.length} việc của ${byUser.size} người -> ${logFile}`)
  return 0
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(await main())
