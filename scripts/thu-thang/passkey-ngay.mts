#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// One passkey-confirmed approval per simulated day: quan.tri (not in the staff list) sends a purchase request, which skips the
// unit head and lands on the Ban Giám đốc step (passkey); gd.cuongt decides it in a real browser. Appends to out/ngay-N.jsonl.
// Usage: node passkey-ngay.mts --ngay N [--base URL] [--out <dir>]
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { flags, demoPassword, tinyJpeg } from './lib.mts'
import { decideWithPasskey } from './passkey.mts'

const f = flags(process.argv.slice(2))
const day = Number(f.ngay), base = String(f.base ?? 'http://localhost:19080').replace(/\/$/, ''), out = String(f.out ?? 'out'), password = demoPassword()
if (!Number.isInteger(day) || !password) { console.error('Dùng: node passkey-ngay.mts --ngay N [--base URL] [--out <thư mục>]; cần DEMO_USER_PASSWORD'); process.exit(1) }
mkdirSync(out, { recursive: true })
type CallOpts = { body?: Buffer | Record<string, unknown>; headers?: Record<string, string>; main?: boolean; process?: string }

const logFile = join(out, `ngay-${day}.jsonl`)
const log = (e: Record<string, unknown>): void => appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n')
const tokens: Record<string, string> = {}
const token = async (u: string): Promise<string> => tokens[u] ??= (await (await fetch(`${base}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
  body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: u, password }) })).json() as { access_token: string }).access_token
async function call<T = Record<string, unknown>>(user: string, action: string, method: string, path: string, { body, headers, main, process }: CallOpts = {}): Promise<{ status: number; data: T | null; ok: boolean }> {
  const t0 = Date.now(); let status = 0, data: T | null = null, error: string | null = null
  try {
    const raw = Buffer.isBuffer(body)
    const r = await fetch(`${base}/api${path}`, { method, headers: { authorization: `Bearer ${await token(user)}`, ...(body && !raw && { 'content-type': 'application/json' }), ...headers }, body: body && (raw ? body as BodyInit : JSON.stringify(body)) })
    status = r.status; const text = await r.text()
    try { data = JSON.parse(text) as T } catch { data = text as T }
    if (!r.ok) error = (data as { message?: string } | null)?.message || String(text).slice(0, 200)
  } catch (e) { error = String((e as Error).message ?? e) }
  log({ user, action, method, path: path.split('?')[0], status, ms: Date.now() - t0, error, process, ...(main && { main: true }) })
  return { status, data, ok: status >= 200 && status < 300 }
}
const KEY = 'de-nghi-mua-sam', title = `Mua sắm ngoại lệ của quan.tri - ngày ${day} - ${Date.now()}`
const proc = ((await call<{ id: string; key: string }[]>('quan.tri', 'catalog', 'GET', '/processes')).data ?? []).find((d) => d.key === KEY)
if (!proc) { console.error('quan.tri không thấy quy trình ' + KEY); process.exit(1) }
const up = await call<{ key?: string }>('quan.tri', 'upload', 'POST', '/files', { body: tinyJpeg(title), headers: { 'content-type': 'image/jpeg', 'x-file-name': 'anh.jpg' } })
const sent = await call('quan.tri', 'submit', 'POST', '/requests', { main: true, process: KEY, body: { processId: proc.id, values: { title, muc1: 3000000, muc2: JSON.stringify([up.data?.key]), muc3: 'Mua ngoài danh sách nhân viên' } } })
if (!sent.ok) { console.log(`Ngày ${day}: quan.tri gửi lỗi ${sent.status}`); process.exit(0) }
let task: { id: string; title: string } | undefined
for (let i = 0; i < 120 && !task; i++) { await new Promise((r) => setTimeout(r, 2000)); task = ((await call<{ id: string; title: string }[]>('gd.cuongt', 'approve', 'GET', '/tasks')).data ?? []).find((t) => t.title === title) }
if (!task) { log({ user: 'gd.cuongt', action: 'approve', method: '', path: '', status: 0, ms: 0, error: 'không thấy việc của Ban Giám đốc sau 240 giây', process: KEY, main: true }); process.exit(0) }
const d = await call<{ needsPasskey?: boolean }>('gd.cuongt', 'approve', 'GET', `/tasks/${encodeURIComponent(task.id)}`, { process: KEY })
const r = await decideWithPasskey({ base, user: 'gd.cuongt', password, taskId: task.id, decision: { label: 'Duyệt', comment: 'Đồng ý, đã kiểm tra.' }, out })
log({ user: 'gd.cuongt', action: 'approve', method: 'POST', path: `/tasks/${task.id}`, status: r.status, ms: r.ms, error: r.error ?? (r.status >= 400 ? `HTTP ${r.status}` : null), process: KEY, main: true, passkey: true })
console.log(`Ngày ${day}: passkey ${r.status} (needsPasskey=${d.data?.needsPasskey})`)
