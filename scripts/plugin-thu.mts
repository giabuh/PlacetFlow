#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Usage: node scripts/plugin-thu.mts <plugin.json> --input '{"id":"giá trị"}' [--operation id] [--config k=v]... [--timeout ms] [--port n]
// A local stand-in for Keycloak's token endpoint and the BFF's /api/plugin/jobs/*: runs the plugin's main.mts (or a plain-JS main.mjs) next to
// plugin.json, hands it one job and checks the answer with the broker's own checkCompletion. Exit 0 = accepted.
import { createServer, type ServerResponse } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { dirname, resolve } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import { checkManifest } from '../app/server/plugins/manifest.ts'
import { resolveOperation } from '../app/server/plugins/operations.ts'
import { checkCompletion } from '../app/server/plugins/broker.ts'
import type { PluginIOItem } from '../app/server/plugins/types.ts'

const args = process.argv.slice(2)
const opt = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1] }
const PORT = Number(opt('--port') ?? process.env.PLUGIN_THU_PORT ?? 18765) // 0 = any free port
const file = args[0]?.startsWith('--') ? undefined : args[0]
const die: (msg: string, code?: number) => never = (msg, code = 1) => { console.error(msg); process.exit(code) }
if (!file) die("Cách dùng: node scripts/plugin-thu.mts <plugin.json> --input '{\"…\":\"…\"}' [--operation id] [--config k=v]... [--timeout ms] [--port n]", 2)

const json = (what: string, text: string): Record<string, unknown> => { try { return JSON.parse(text) as Record<string, unknown> } catch { return die(`${what} không phải JSON hợp lệ`, 2) } }
const manifestFile = resolve(file)
const { manifest, problems } = checkManifest(json(file, readFileSync(manifestFile, 'utf8')))
if (problems.length) die(`Bản kê khai sai:\n${problems.map((p) => `- ${p}`).join('\n')}`)
const operation = opt('--operation')
const pin = operation ? { operation, version: manifest!.version } : {}
const contract = resolveOperation(manifest!, pin) ?? die('Chọn đúng --operation <id> cho plugin nhiều thao tác.', 2)
const inputs = json('--input', opt('--input') ?? '{}')
// Only the config keys the user passes are sent, as in the broker.
const config: Record<string, string> = Object.fromEntries(args.flatMap((a, i) => (a === '--config' ? [(args[i + 1] ?? '').split(/=(.*)/s).slice(0, 2)] : [])))
const timeout = Number(opt('--timeout') ?? 30000)
// Only what the manifest declares reaches the plugin, as in the broker.
const pick = (src: Record<string, unknown>, list: PluginIOItem[]): Record<string, unknown> => Object.fromEntries(list.map((x) => [x.id, src[x.id] ?? null]))
const job = { jobId: 'thu-1', ...pin, config: Object.fromEntries(contract.config.filter((c) => Object.hasOwn(config, c.id)).map((c) => [c.id, c.type === 'long' ? Number(config[c.id]) : config[c.id]])), inputs: pick(inputs, contract.reads) }

let given = false, finished = false
let child: ChildProcess | undefined
const end = (code: number, msg: string): void => { if (finished) return; finished = true; (code ? console.error : console.log)(msg); child?.kill(); server.close(); process.exitCode = code; setTimeout(() => process.exit(code), 50) }
const send = (res: ServerResponse, status: number, body: unknown): void => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const raw = Buffer.concat(chunks).toString()
  const url = new URL(req.url!, 'http://x')
  if (req.method !== 'POST') return send(res, 404, { message: 'not found' })
  if (url.pathname === '/token') return send(res, 200, { access_token: 'thu-token', expires_in: 300, token_type: 'Bearer' })
  if (req.headers.authorization !== 'Bearer thu-token') return send(res, 401, { message: 'no token' })
  if (url.pathname === '/api/plugin/jobs/acquire') {
    if (given) return send(res, 200, { jobs: [] })
    given = true
    return send(res, 200, { jobs: [job] })
  }
  const m = url.pathname.match(/^\/api\/plugin\/jobs\/([^/]+)\/(complete|fail)$/)
  if (!m || decodeURIComponent(m[1]) !== job.jobId) return send(res, 403, { message: 'Việc này không thuộc tiện ích' })
  let body: { message?: string } & Record<string, unknown>
  try { body = JSON.parse(raw) as { message?: string } & Record<string, unknown> } catch { return send(res, 400, { message: 'JSON sai' }) }
  if (m[2] === 'fail') { send(res, 200, { ok: true }); return end(1, `Plugin báo lỗi: ${body?.message}`) }
  const r = checkCompletion(contract, body)
  if (!r.ok) { send(res, 400, { message: r.problems[0] }); return end(1, `Kết quả bị từ chối:\n${r.problems.map((p) => `- ${p}`).join('\n')}`) }
  send(res, 200, { ok: true })
  end(0, `Kết quả được chấp nhận:\n${JSON.stringify(body, null, 2)}`)
})

server.listen(PORT, '127.0.0.1', () => {
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const dir = dirname(manifestFile)
  const entry = existsSync(resolve(dir, 'main.mts')) ? 'main.mts' : 'main.mjs'
  child = spawn(process.execPath, [entry], {
    cwd: dir, stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, PLACETFLOW_URL: base, KEYCLOAK_TOKEN_URL: `${base}/token`, PLUGIN_CLIENT_ID: `plugin-${manifest!.id}`, PLUGIN_CLIENT_SECRET: 'thu' },
  })
  child.on('exit', (code) => end(1, `Plugin dừng sớm (mã ${code}) khi chưa hoàn thành việc`))
  setTimeout(() => end(1, `Quá ${timeout} ms mà plugin chưa hoàn thành việc`), timeout)
})
server.on('error', (e) => die(`Không mở được cổng ${PORT}: ${e.message}`))
