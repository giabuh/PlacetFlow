// SPDX-License-Identifier: Apache-2.0
// Run by applications.sh. The server is the real process (app/server/index.ts), reached over HTTP with signed tokens. Between it and the
// real engine and database stands a small gateway in this file: the routes and service-only rules of platform/apisix/apisix.yaml, a token
// endpoint, and file storage in memory. It can also lose an answer on purpose. What APISIX, Keycloak and SeaweedFS themselves do is not
// covered here.
import assert from 'node:assert/strict'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { openSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import type { CanvasField, CanvasGraph, CanvasNode } from '../../../app/server/canvas/types.ts'
import { graphToPackage } from '../../../app/server/canvas/write.ts'
import { openPackage, pack, unpack } from '../../../app/server/studio/package.ts'
import { applicationTemplates } from '../../../app/server/studio/templates.ts'
import { defaultWorkspace } from '../../../app/server/studio/workspace.ts'
import type { MeasurePage, RecordDetail, RecordPage, WorkspaceSummary, WorkspaceView } from '../../../app/server/workspaces/types.ts'
import { instrumentRepair, instruments } from '../../../app/test/support/instrument-repair.ts'
import { readZip } from '../../../app/web/src/features/canvas/model/zip-read.ts'

const jose = createRequire(new URL('../../../app/package.json', import.meta.url))('jose') as typeof import('../../../app/node_modules/jose')
if (process.argv[2] === 'keys') {
  const { publicKey, privateKey } = await jose.generateKeyPair('RS256', { extractable: true })
  const key = { kid: 'k1', alg: 'RS256', use: 'sig' }
  writeFileSync(process.argv[3] + '/jwks.json', JSON.stringify({ keys: [{ ...await jose.exportJWK(publicKey), ...key }] }))
  writeFileSync(process.argv[3] + '/private.json', JSON.stringify({ ...await jose.exportJWK(privateKey), ...key }))
  process.exit(0)
}
const dir = process.env.STACK_DIR!, stack = process.env.STACK!
const docker = (...a: string[]) => execFileSync('docker', a, { encoding: 'utf8' }).trim()
const inEngineDb = (q: string) => docker('exec', stack + '-db', 'psql', '-U', 'postgres', '-d', 'flowable', '-XAtc', q)
const inAppDb = (q: string) => docker('exec', stack + '-db', 'psql', '-U', 'postgres', '-XAtc', q)
const portOf = (part: string, port: number) => Number(docker('port', stack + '-' + part, port + '/tcp').split('\n')[0].split(':').pop())
const until = async (what: string, ready: () => Promise<boolean>, seconds = 180) => {
  for (let i = 0; i < seconds * 4; i++) { if (await ready().catch(() => false)) return; await sleep(250) }
  throw new Error(what + ' did not become ready')
}

// ---- Tokens, gateway, storage.
const signing = await jose.importJWK(JSON.parse(readFileSync(dir + '/private.json', 'utf8')), 'RS256')
const jwks = readFileSync(dir + '/jwks.json', 'utf8')
const keys = jose.createLocalJWKSet(JSON.parse(jwks))
const ISSUER = 'http://pf.test/auth/realms/placetflow'
const sign = (claims: Record<string, unknown>) => new jose.SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(ISSUER).setIssuedAt().setExpirationTime('2h').sign(signing)
const basic = 'Basic ' + Buffer.from('rest-admin:' + process.env.FLOWABLE_REST_APP_ADMIN_PASSWORD).toString('base64')
const upstream = { flow: portOf('flow', 8080), rest: portOf('rest', 3000) }
type Fault = { on: (method: string, path: string, body: string) => boolean; how: 'lose-answer' | 'unavailable' | 'late'; times: number; hit?: () => void }
const faults: Fault[] = []
// 'late': the caller is told that nobody is there, and the call is kept here until the check sends it on.
const kept: (() => Promise<number>)[] = []
const files = new Map<string, { body: Buffer; type: string; owner?: string }>()
const log: { method: string; path: string; status: number; answer?: string }[] = []

const gateway = http.createServer(async (req, res) => {
  const answer = (status: number, body: unknown, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)) }
  try {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const body = Buffer.concat(chunks), path = req.url!, method = req.method!
    if (path === '/auth/realms/placetflow/protocol/openid-connect/certs') return answer(200, jwks)
    if (path === '/auth/realms/placetflow/protocol/openid-connect/token') {
      const client = new URLSearchParams(body.toString()).get('client_id')!
      return answer(200, { expires_in: 7200, access_token: await sign({ sub: randomUUID(), azp: client, preferred_username: 'service-account-' + client, ...(client === 'placetflow-bff' && { role: 'app_service' }) }) })
    }
    const area = path.split('/')[1]
    const { payload } = await jose.jwtVerify((req.headers.authorization ?? '').replace(/^Bearer /, ''), keys, { issuer: ISSUER }).catch(() => ({ payload: null }))
    if (!payload) return answer(401, { message: 'token' })
    const service = area === 'identity' ? 'placetflow-users' : 'placetflow-bff'
    if (area !== 'data' && (payload.azp !== service || payload.preferred_username !== 'service-account-' + service)) return answer(403, { message: 'reserved for platform services' })
    if (area === 'identity') return answer(200, [])
    if (area === 'storage') {
      const key = path.split('?')[0]
      if (method === 'PUT') { files.set(key, { body, type: String(req.headers['content-type']), owner: req.headers['x-amz-meta-owner'] as string }); return answer(200, '') }
      const f = files.get(key)
      if (!f) return answer(404, '')
      res.writeHead(200, { 'content-type': f.type, 'content-length': f.body.length, ...(f.owner && { 'x-amz-meta-owner': f.owner }) })
      return res.end(f.body)
    }
    const to = { data: [upstream.rest, '/'], workflow: [upstream.flow, '/flowable-rest/service/'], 'workflow-jobs': [upstream.flow, '/flowable-rest/external-job-api/'], 'workflow-dmn': [upstream.flow, '/flowable-rest/dmn-api/'] }[area] as [number, string] | undefined
    if (!to) return answer(404, { message: 'route' })
    const fault = faults.find((f) => f.times > 0 && f.on(method, path, body.toString()))
    if (fault) fault.times--
    if (fault?.how === 'unavailable') { fault.hit?.(); return answer(503, { message: 'down' }) }
    if (fault?.how === 'late') {
      kept.push(async () => (await fetch('http://127.0.0.1:' + to[0] + to[1] + path.slice(area.length + 2), { method, headers: { connection: 'close', 'content-type': 'application/json', authorization: basic }, body })).status)
      return answer(503, { message: 'down' })
    }
    const { host: _h, connection: _c, 'transfer-encoding': _t, ...headers } = req.headers
    const up = http.request({ host: '127.0.0.1', port: to[0], method, path: to[1] + path.slice(area.length + 2), headers: { ...headers, 'content-length': body.length, ...(area !== 'data' && { authorization: basic }) } }, async (r) => {
      const parts: Buffer[] = []
      for await (const c of r) parts.push(c as Buffer)
      const out = Buffer.concat(parts)
      if (area.startsWith('workflow') && !path.startsWith('/workflow-jobs')) log.push({ method, path, status: r.statusCode!, ...(r.statusCode! >= 400 && { answer: out.toString().slice(0, 1500) }) })
      if (fault) { fault.hit?.(); return req.socket.destroy() }
      const { 'transfer-encoding': _x, connection: _y, ...h } = r.headers
      res.writeHead(r.statusCode!, { ...h, 'content-length': out.length })
      res.end(out)
    })
    up.on('error', () => { if (!res.headersSent) answer(502, { message: 'upstream' }) })
    up.end(body)
  } catch (e) { if (!res.headersSent) answer(500, { message: String(e) }) }
})
// Longer than the server under test keeps an idle connection, or a request now and then meets one that is just being closed.
gateway.keepAliveTimeout = 60_000
await new Promise<void>((r) => gateway.listen(0, '127.0.0.1', r))
const GATEWAY = 'http://127.0.0.1:' + (gateway.address() as AddressInfo).port
const service = await sign({ sub: randomUUID(), azp: 'placetflow-bff', preferred_username: 'service-account-placetflow-bff', role: 'app_service' })
// The engine and the data as the server itself reaches them: to look at raw facts, and for what no screen does (suspending a release).
async function raw<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const r = await fetch(GATEWAY + path, { method, headers: { connection: 'close', authorization: 'Bearer ' + service, ...(body !== undefined && { 'content-type': 'application/json' }), prefer: 'return=representation' }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text()
  if (!r.ok) throw new Error(method + ' ' + path + ' -> ' + r.status + ' ' + text.slice(0, 400))
  return (text ? JSON.parse(text) : null) as T
}

// ---- The server process.
let bff: ChildProcess | undefined, port = 0
const freePort = async () => { const s = http.createServer(); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); const { port } = s.address() as AddressInfo; await new Promise((r) => s.close(r)); return port }
async function startServer(): Promise<void> {
  port ||= await freePort()
  bff = await launch(port, '/spool')
}
async function launch(port: number, spool: string): Promise<ChildProcess> {
  const out = openSync(dir + '/server.log', 'a')
  const { PATH, HOME } = process.env
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: new URL('../../../app', import.meta.url), stdio: ['ignore', out, out], env: { PATH, HOME, NODE_ENV: 'production', PORT: String(port), GATEWAY_URL: GATEWAY,
    KEYCLOAK_URL: GATEWAY + '/auth', TOKEN_ISSUER: ISSUER, BFF_CLIENT_SECRET: 'x', USERS_CLIENT_SECRET: 'x', DEMO_DATA: 'false', ORG_NAME: 'Tổ chức thử', LLM_PROVIDER: 'ollama', LLM_URL: 'http://127.0.0.1:9/v1', EMBED_MODEL: '', HOP_DEN_SPOOL_DIR: dir + spool } })
  await until('server', async () => (await fetch('http://127.0.0.1:' + port + '/healthz')).ok)
  return server
}
async function stopServer(signal: 'SIGTERM' | 'SIGKILL', old = bff): Promise<void> {
  if (!old || old.exitCode !== null || old.signalCode !== null) return
  const gone = new Promise((r) => old.once('exit', r)), late = setTimeout(() => old.kill('SIGKILL'), 8000)
  old.kill(signal)
  await gone
  clearTimeout(late)
}
const engineReady = () => until('engine', async () => (await fetch('http://127.0.0.1:' + upstream.flow + '/flowable-rest/service/repository/deployments?size=1', { headers: { authorization: basic } })).ok)

// ---- People and calls.
type User = { name: string; roles: string[] }
const idOf = (name: string) => createHash('sha256').update(name).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5')
const tokens = new Map<string, string>()
async function tokenOf(u: User): Promise<string> {
  const k = JSON.stringify(u)
  if (!tokens.has(k)) tokens.set(k, await sign({ sub: idOf(u.name), azp: 'placetflow-web', role: 'app_user', preferred_username: u.name, name: u.name, realm_access: { roles: u.roles } }))
  return tokens.get(k)!
}
type Answer<T> = { status: number; body: T; text: string }
async function call<T = Record<string, unknown>>(u: User, path: string, payload?: unknown, method = payload === undefined ? 'GET' : 'POST', server = port): Promise<Answer<T>> {
  const r = await fetch('http://127.0.0.1:' + server + '/api' + path, { method, headers: { connection: 'close', authorization: 'Bearer ' + await tokenOf(u), ...(payload !== undefined && { 'content-type': 'application/json' }) }, body: payload === undefined ? undefined : JSON.stringify(payload) })
  const text = await r.text()
  let body: unknown = null
  try { body = JSON.parse(text) } catch { /* a page or a file */ }
  return { status: r.status, text, body: body as T }
}
const ok = <T,>(r: Answer<T>, why = ''): T => { assert.equal(r.status, 200, why + ' ' + r.text.slice(0, 500)); return r.body }

// ---- What the graph says, read without the server's own readers.
type Step = Extract<CanvasNode, { kind: 'staff' | 'approval' }>
type Values = Record<string, string | number>
const isStep = (n: CanvasNode): n is Step => n.kind === 'staff' || n.kind === 'approval'
const fieldsOf = (n: CanvasNode): CanvasField[] => (n.props as { fields?: CanvasField[] }).fields ?? []
const startOf = (g: CanvasGraph) => g.nodes.find((n) => n.kind === 'start')!
const sorted = (l: Iterable<string>) => [...new Set(l)].sort()
function route(g: CanvasGraph, values: Values, decision: string): { steps: Step[]; outcome: string } {
  const steps: Step[] = []
  for (let n: CanvasNode = startOf(g); ;) {
    if (n.kind === 'end') return { steps, outcome: n.props.outcome }
    let port = 'out'
    if (isStep(n)) steps.push(n)
    if (n.kind === 'approval') port = decision
    if (n.kind === 'branch') port = n.props.rows.find((r) => r.when.every((c) => c.op === '>' ? values[c.var] > c.value! : assert.fail(c.op)))?.id ?? 'otherwise'
    const at: CanvasNode = n
    n = g.nodes.find((x) => x.id === g.edges.find((e) => e.source === at.id && e.port === port)!.target)!
  }
}
const reaches = (g: CanvasGraph, from: string, to: string, seen = new Set<string>()): boolean =>
  g.edges.some((e) => e.source === from && !seen.has(e.target) && (e.target === to || reaches(g, e.target, to, seen.add(e.target))))
// A step that only a supplement leads to is not "earlier" for someone who looks back: what it wrote may be newer than their work.
const before = (g: CanvasGraph, from: string, to: string) => reaches(g, from, to) &&
  reaches(g, startOf(g).id, from, new Set(g.nodes.filter((n) => n.kind === 'revise').map((n) => n.id)))
// live: an open step also sees what a later one wrote, had the case come back.
function readsAt(g: CanvasGraph, step: Step, live: boolean): string[] {
  const { reads } = step.props
  const offered = [startOf(g), ...g.nodes.filter((n) => isStep(n) && (live || before(g, n.id, step.id)))].flatMap(fieldsOf).map((f) => f.id)
  return sorted([...(reads ? offered.filter((id) => reads.includes(id)) : offered), ...fieldsOf(step).map((f) => f.id)])
}
const fill = (fields: CanvasField[], size: number, tag = ''): Values => Object.fromEntries(fields.filter((f) => !['file', 'photo'].includes(f.type)).map((f) =>
  [f.id, f.type === 'date' ? '2026-12-23' : f.type === 'long' ? size : f.type === 'enum' ? f.values![size % f.values!.length].id : f.id + ' ' + size + (tag && '-' + tag)]))

// ---- Applications.
const report: { name: string; error?: string }[] = []
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try { await fn(); report.push({ name }); console.log('ok   ' + name) } catch (e) {
    faults.length = 0
    const error = [(e as Error).message ?? e, (e as { cause?: { code?: string; message?: string } }).cause?.message ?? ''].join(' ').slice(0, 1200) + (((e as Error).stack ?? '').match(/applications\.mts:\d+/g) ?? []).slice(0, 3).map((l) => ' @' + l.split(':')[1]).join('')
    report.push({ name, error }); console.log('FAIL ' + name + '\n     ' + error.replaceAll('\n', '\n     '))
  }
}
type Draft = { id: string; revision: number; active: number | null; source: { graph: CanvasGraph } & Record<string, unknown> }
type App = { graph: CanvasGraph; draft: Draft; key: string; definition: string; manager: User; sender: User; other: User; stranger: User; handler: (s: Step) => User; left: (s: Step) => User }
const roleRows: string[] = []
async function ensureRoles(roles: string[]) {
  const fresh = roles.filter((r) => !roleRows.includes(r))
  if (fresh.length) await raw('/data/vai_tro', fresh.map((ma) => ({ ma, ten: 'Nhóm ' + ma })))
  roleRows.push(...fresh)
}
async function publish(app: App, graph = app.graph, scope = 'all'): Promise<{ findings: { code: string; level: string }[] }> {
  const at = '/admin/studio/' + app.draft.id
  if (graph !== app.draft.source.graph) app.draft = { ...app.draft, ...ok(await call<Draft>(app.manager, at + '/save', { revision: app.draft.revision, base: app.draft.active, source: { ...app.draft.source, graph } }), 'save') }
  const impact = ok(await call<{ blocked: boolean; scope: string; findings: { code: string; level: string; message: string }[] }>(app.manager, at + '/impact', { revision: app.draft.revision, base: app.draft.active, source: app.draft.source, scope: 'auto' }), 'impact')
  assert.deepEqual([impact.blocked, impact.scope], [false, scope], JSON.stringify(impact.findings))
  const done = ok(await call<{ active: number; definition: string }>(app.manager, at + '/publish', { revision: app.draft.revision, base: app.draft.active, scope }), 'publish')
  Object.assign(app.draft, { active: done.active }); app.definition = done.definition; app.graph = graph
  return impact
}
async function install(slug: string, build: (g: { manager: string; starter: string; steps: string[] }) => CanvasGraph, steps: number): Promise<App> {
  const groups = { manager: slug + '-quan-ly', starter: slug + '-gui', steps: Array.from({ length: steps }, (_, i) => slug + '-nhom-' + i) }
  await ensureRoles([groups.manager, groups.starter, ...groups.steps])
  const graph = build(groups), manager = { name: slug + '.quan-ly', roles: ['quan-tri-quy-trinh', groups.manager] }
  const draft = ok(await call<Draft>(manager, '/admin/studio', { graph, slug: 'ung-dung', version: '1.0.0' }), 'create')
  const app: App = { graph: draft.source.graph, draft, key: 'pfapp-' + draft.id.replaceAll('-', '').slice(0, 16), definition: '', manager, sender: { name: slug + '.gui', roles: [groups.starter] }, other: { name: slug + '.gui-khac', roles: [groups.starter] },
    stranger: { name: 'nguoi-la', roles: ['nhom-la'] }, handler: (s) => ({ name: slug + '.' + s.id, roles: [s.props.groups![0]] }), left: (s) => ({ name: slug + '.' + s.id, roles: [] }) }
  await publish(app)
  return app
}
let sent = 0
async function send(app: App, size: number, more: Values = {}, definition = app.definition, graph = app.graph): Promise<{ id: string; values: Values }> {
  const values = { ...fill(fieldsOf(startOf(graph)), size, 'n' + ++sent), ...more }
  const id = ok(await call<{ process_instance_id: string }>(app.sender, '/requests', { processId: definition, values, requestId: randomUUID() }), 'send').process_instance_id
  await settled(app, id)
  return { id, values }
}
// An automatic step is done by a worker of the server a moment later. Until then the case says so.
const settled = (app: App, id: string) => until('automatic step', async () => ok(await record(app, app.sender, id)).row.step?.id !== 'auto', 30)
const record = (app: App, who: User, id: string) => call<RecordDetail>(who, '/workspaces/' + app.key + '/records/' + id)
const list = (app: App, who: User, query = '') => call<RecordPage>(who, '/workspaces/' + app.key + '/records' + query)
// Takes the open step of a case, checking what its handler reads before and after.
async function act(app: App, id: string, step: Step, size: number, decision: string, graph = app.graph, more: Values = {}): Promise<void> {
  const me = app.handler(step)
  const seen = ok(await record(app, me, id), step.id).row
  assert.deepEqual([seen.step?.id, seen.step?.name, seen.taskId !== null, seen.mine], [step.id, step.name, true, false])
  assert.deepEqual(Object.keys(seen.values).sort(), readsAt(graph, step, true), 'open ' + step.id)
  for (const who of [app.sender, app.stranger, app.manager]) assert.equal((await call(who, '/tasks/' + seen.taskId, { values: {} })).status, 403, who.name)
  ok(await call(me, '/tasks/' + seen.taskId, { values: step.kind === 'approval' ? { decision, ...(decision === 'tu-choi' && { comment: 'Chưa cần đến' }), ...more } : { ...fill(fieldsOf(step), size), ...more } }), step.id)
  const past = ok(await record(app, app.left(step), id), 'past ' + step.id).row
  assert.deepEqual([past.taskId, Object.keys(past.values).sort()], [null, readsAt(graph, step, false)], 'past ' + step.id)
}
const allValues = (g: CanvasGraph, size: number) => fill(g.nodes.flatMap(fieldsOf), size)

async function journey(name: string, app: App): Promise<void> {
  const { graph, sender, manager, other, stranger } = app, all = graph.nodes.filter(isStep), at = '/workspaces/' + app.key
  const cases: { id: string; values: Values; steps: Step[]; outcome: string }[] = []
  await check(name + ': cases go every way, each person sees their part', async () => {
    for (const [size, decision] of [[1, 'duyet'], [9_000_000, 'duyet'], [9_000_000, 'tu-choi']] as const) {
      const { id, values } = await send(app, size), way = route(graph, allValues(graph, size), decision)
      cases.push({ id, values, ...way })
      for (const s of way.steps) await act(app, id, s, size, decision)
      const { row, events } = ok(await record(app, sender, id))
      assert.deepEqual([row.outcome, row.step, row.mine, row.title], [way.outcome, null, true, String(values.title)])
      assert.deepEqual(Object.keys(row.values).sort(), sorted(fieldsOf(startOf(graph)).map((f) => f.id)))
      assert.deepEqual(events.slice(1).filter((e) => all.some((s) => e.text.startsWith(s.name + ':'))).map((e) => all.find((s) => e.text.startsWith(s.name + ':'))!.id), way.steps.map((s) => s.id), 'history in order')
      assert.deepEqual(Object.keys(ok(await record(app, manager, id)).row.values).sort(), sorted(graph.nodes.flatMap(fieldsOf).map((f) => f.id)))
      for (const who of [stranger, other]) assert.equal((await record(app, who, id)).status, 404, who.name)
      ok(await call(sender, '/requests/' + id + '/timeline'), 'timeline')
    }
  })
  await check(name + ': list, counts, search and figures agree', async () => {
    const parked = await send(app, 1), first = route(graph, allValues(graph, 1), 'duyet').steps[0]
    const page = ok(await list(app, manager))
    assert.deepEqual([page.total, page.truncated, page.counts[first.id]], [4, false, 1])
    assert.deepEqual(page.rows.map((r) => r.id), [parked.id, ...cases.map((c) => c.id).reverse()], 'newest first')
    for (const o of ['approved', 'rejected']) assert.equal(page.counts[o], cases.filter((c) => c.outcome === o).length, o)
    const two = ok(await list(app, manager, '?limit=2&offset=1'))
    assert.deepEqual([two.total, two.rows.map((r) => r.id)], [4, page.rows.slice(1, 3).map((r) => r.id)])
    assert.deepEqual(ok(await list(app, sender, '?q=' + encodeURIComponent(String(parked.values.title).toUpperCase()))).rows.map((r) => r.id), [parked.id])
    for (const s of all) assert.equal(ok(await list(app, app.left(s))).total, cases.filter((c) => c.steps.includes(s)).length, s.id)
    const holder = app.handler(first)
    assert.deepEqual(ok(await list(app, holder, '?scope=waiting')).rows.map((r) => r.id), [parked.id])
    assert.equal(ok(await call<WorkspaceSummary[]>(holder, '/workspaces')).find((a) => a.key === app.key)!.waiting, 1)
    const number = fieldsOf(startOf(graph)).find((f) => f.type === 'long')
    const figures = ok(await call<MeasurePage>(manager, at + '/measure?by=stage' + (number ? '&sum=' + number.id : '')))
    assert.deepEqual([figures.count, figures.groups.reduce((n, g) => n + g.count, 0)], [4, 4])
    if (number) assert.equal(figures.sum, [...cases, parked].reduce((n, c) => n + Number(c.values[number.id]), 0))
    assert.equal(ok(await call<MeasurePage>(manager, at + '/measure?by=month')).groups.length, 1)
    assert.deepEqual(ok(await call<MeasurePage>(sender, at + '/measure?by=field&field=title')).groups.map((g) => g.key).sort(), [...cases, parked].map((c) => String(c.values.title)).sort())
    for (const path of ['', '/records', '/measure', '/records/' + parked.id]) assert.equal((await call(stranger, at + path)).status, 404, path)
    assert.deepEqual(ok(await call<WorkspaceSummary[]>(stranger, '/workspaces')), [])
  })
}

// A workflow with what the templates do not use: a timer, a supplement round, a photo, an attachment, a date kept in a register.
const BOOK_FIELDS = [{ name: 'Nội dung', type: 'text', required: true }, { name: 'Số lượng', type: 'number', required: false }, { name: 'Ngày', type: 'date', required: false }]
function engineProbe(register: string) {
  return ({ manager, starter, steps }: { manager: string; starter: string; steps: string[] }): CanvasGraph => {
    const field = (id: string, name: string, type: CanvasField['type'] = 'string', required = true): CanvasField => ({ id, name, type, required })
    const at = (id: string, name: string, i: number, parts = {}, timer: CanvasNode['timer'] = null) => ({ id, name, position: { x: 300 * i, y: 80 }, size: { w: 240, h: 96 }, doc: '', parts, timer })
    const nodes: CanvasNode[] = [
      { ...at('batDau', 'Mở việc', 0), kind: 'start', props: { fields: [field('title', 'Nội dung'), field('maSo', 'Mã'), field('soLuong', 'Số lượng', 'long'), field('ngay', 'Ngày', 'date'), field('dienGiai', 'Diễn giải', 'string', false), field('attachment', 'Tệp kèm', 'file', false)] } },
      { ...at('sangLoc', 'Kiểm tra tự động', 1), kind: 'screening', props: {} },
      { ...at('xem', 'Xem xét', 1, { gateway: 'xemGw', doneFlow: 'xemDone' }), kind: 'approval', props: { groups: [steps[0]], groupFrom: null, decisions: ['duyet', 'tu-choi', 'bo-sung'], exceptionNote: false, confirm: null } },
      { ...at('themTin', 'Bổ sung thông tin', 2), kind: 'revise', props: { fields: [field('title', 'Nội dung')] } },
      { ...at('soatLai', 'Soát lại', 3), kind: 'staff', props: { groups: [steps[3]], groupFrom: null, fields: [field('loiNhac', 'Lời nhắc')] } },
      { ...at('nhanhTay', 'Xử lý nhanh', 3, {}, { id: 'hetGio', duration: 'PT5M', edge: 'eTimer' }), kind: 'staff', props: { groups: [steps[1]], groupFrom: null, fields: [field('ketQua', 'Kết quả'), field('anh', 'Ảnh', 'photo', false)] } },
      { ...at('chuyenTiep', 'Người trực xử lý', 4), kind: 'staff', props: { groups: [steps[2]], groupFrom: null, fields: [field('ghiNhan', 'Ghi nhận')] } },
      { ...at('end-approved', 'Xong', 5), kind: 'end', props: { outcome: 'approved' } }, { ...at('end-rejected', 'Không làm', 2), kind: 'end', props: { outcome: 'rejected' } },
    ]
    const links = [['e1', 'batDau', 'out', 'sangLoc'], ['e0', 'sangLoc', 'out', 'xem'], ['e2', 'xem', 'duyet', 'nhanhTay'], ['e3', 'xem', 'tu-choi', 'end-rejected'], ['e4', 'xem', 'bo-sung', 'themTin'], ['e5', 'themTin', 'out', 'soatLai'], ['e8', 'soatLai', 'out', 'sangLoc'],
      ['e6', 'nhanhTay', 'out', 'end-approved'], ['eTimer', 'nhanhTay', 'timer', 'chuyenTiep'], ['e7', 'chuyenTiep', 'out', 'end-approved']]
    return { format: 'placetflow-canvas/1', layout: 'di', viewOnly: null, lookups: [], tables: [], screening: { criteria: ['Nội dung trống'], normal: [], fields: ['title'], context: [], attachment: false }, document: null, nodes, notes: [], groups: [], imports: null, dropped: [],
      edges: links.map(([id, source, port, target]) => ({ id, source, port, target, label: '' })),
      process: { key: 'thu-may', keySource: 'imported', name: 'Thử với máy thật', description: '', department: '', managers: [manager], starters: [starter], licence: null, doc: '',
        workspace: { ...defaultWorkspace(), subject: 'Việc', registers: [register], record: { register, code: 'maSo', columns: { 0: 'title', 1: 'soLuong', 2: 'ngay' } } } } }
  }
}
// Small cases go straight to valuing, others are checked first. An answer to a question goes to the check, so the loop has two ways in.
const loop = (drawnBackwards: boolean) => ({ manager, starter, steps }: { manager: string; starter: string; steps: string[] }): CanvasGraph => {
  const field = (id: string, name: string, type: CanvasField['type'] = 'string'): CanvasField => ({ id, name, type, required: true })
  const at = (id: string, name: string, i: number, parts = {}) => ({ id, name, position: { x: 300 * i, y: 80 }, size: { w: 240, h: 96 }, doc: '', parts, timer: null })
  const staff = (id: string, name: string, i: number, f: CanvasField): CanvasNode => ({ ...at(id, name, i + 2), kind: 'staff', props: { groups: [steps[i]], groupFrom: null, fields: [f] } })
  const nodes: CanvasNode[] = [
    { ...at('mo', 'Mở việc', 0), kind: 'start', props: { fields: [field('title', 'Nội dung'), field('soLuong', 'Số lượng', 'long')] } },
    { ...at('lonNho', 'Việc lớn?', 1), kind: 'branch', props: { rows: [{ id: 'lon', when: [{ var: 'soLuong', op: '>', value: 100 }], reason: '' }], otherwise: true } },
    staff('kiem', 'Kiểm tra', 0, field('tinhTrang', 'Tình trạng')), staff('dinhGia', 'Định giá', 1, field('mucGia', 'Mức giá')),
    { ...at('sangLoc', 'Kiểm tra tự động', 4), kind: 'screening', props: {} },
    { ...at('chot', 'Chốt', 5, { gateway: 'chotGw', doneFlow: 'chotDone' }), kind: 'approval', props: { groups: [steps[2]], groupFrom: null, decisions: ['duyet', 'tu-choi', 'bo-sung'], exceptionNote: false, confirm: null } },
    { ...at('traLoi', 'Trả lời', 6), kind: 'revise', props: { fields: [field('title', 'Nội dung')] } },
    { ...at('end-approved', 'Xong', 7), kind: 'end', props: { outcome: 'approved' } }, { ...at('end-rejected', 'Không làm', 6), kind: 'end', props: { outcome: 'rejected' } },
  ]
  const edges = [['mo', 'out', 'lonNho'], ['lonNho', 'lon', 'kiem'], ['lonNho', 'otherwise', 'dinhGia'], ['kiem', 'out', 'dinhGia'], ['dinhGia', 'out', 'sangLoc'], ['sangLoc', 'out', 'chot'],
    ['chot', 'duyet', 'end-approved'], ['chot', 'tu-choi', 'end-rejected'], ['chot', 'bo-sung', 'traLoi'], ['traLoi', 'out', 'kiem']].map(([source, port, target], i) => ({ id: 'e' + i, source, port, target, label: '' }))
  if (drawnBackwards) { nodes.reverse(); edges.reverse() }
  return { format: 'placetflow-canvas/1', layout: 'di', viewOnly: null, lookups: [], tables: [], screening: { criteria: ['Nội dung trống'], normal: [], fields: ['title'], context: [], attachment: false }, document: null, nodes, notes: [], groups: [], imports: null, dropped: [], edges,
    process: { key: 'hai-loi-vao', keySource: 'imported', name: 'Vòng hai lối vào', description: '', department: '', managers: [manager], starters: [starter], licence: null, doc: '', workspace: defaultWorkspace() } }
}
type Row = { id: string; code: string; fields: (string | number)[] }
const rowsOf = async (who: User, book: string) => ok(await call<{ rows: Row[] }>(who, '/registers/' + book)).rows
async function newBook(owner: User, name: string, fields: unknown[]): Promise<string> {
  await ensureRoles(owner.roles.filter((r) => r !== 'quan-tri-quy-trinh'))
  return ok(await call<{ id: string }>(owner, '/registers', { name, fields }), 'register').id
}
const historic = (body: Record<string, unknown>) => raw<{ data: Record<string, any>[]; total: number }>('/workflow/query/historic-process-instances', body) // any: raw engine answers
const refusedByEngine = () => log.filter((l) => l.status >= 400)

// ---- The run.
const started = Date.now()
try {
  await engineReady()
  await startServer()
  // THEN=<script>: that script gets this stack instead of the checks below (journeys.mts).
  if (process.env.THEN) {
    const code = await new Promise<number>((r) => spawn(process.execPath, [process.env.THEN!], { stdio: 'inherit',
      env: { ...process.env, APP_URL: 'http://127.0.0.1:' + port, GATEWAY, SERVICE_TOKEN: service } }).once('exit', (c) => r(c ?? 1)))
    await stopServer('SIGTERM')
    process.exit(code)
  }
  // The server deploys its own processes when the platform answers. Nothing below depends on them, but the log should be quiet first.
  await until('platform', async () => readFileSync(dir + '/server.log', 'utf8').includes('"msg"') && (await raw<{ total: number }>('/workflow/repository/process-definitions?size=1')).total > 0)

  // 1. Three templates of three industries, and one application whose light cases skip two steps and whose last step is restricted.
  const templates = new Map(applicationTemplates.map((t) => [t.id, t]))
  const apps: App[] = []
  await check('a first save whose answer was lost, sent again: one application, with what was saved since', async () => {
    await ensureRoles(['dau-quan-ly', 'dau-gui', 'dau-nhom'])
    const graph = templates.get('nhap-kho')!.create({ manager: 'dau-quan-ly', starter: 'dau-gui', steps: ['dau-nhom', 'dau-nhom'] })
    const me: User = { name: 'dau.quan-ly', roles: ['quan-tri-quy-trinh', 'dau-quan-ly'] }, body = { graph, slug: 'ung-dung', version: '1.0.0', id: randomUUID() }
    const mine = async (who: User) => ok(await call<{ id: string }[]>(who, '/admin/studio')).length
    const lost = { times: 1, how: 'lose-answer' as const, on: (method: string, path: string) => method === 'POST' && path.startsWith('/data/studio_app') }
    faults.push(lost)
    assert.ok((await call(me, '/admin/studio', body)).status >= 500)
    assert.equal(lost.times, 0, 'the answer was lost on its way')
    const first = ok(await call<Draft>(me, '/admin/studio', body), 'again')
    const [a, b] = await Promise.all([call<Draft>(me, '/admin/studio', body), call<Draft>(me, '/admin/studio', body)])
    assert.deepEqual([a.body, b.body, await mine(me)], [first, first, 1])
    const edited = structuredClone(first.source); edited.graph.process.name = 'Sửa sau lần gửi đầu'
    ok(await call(me, '/admin/studio/' + first.id + '/save', { revision: first.revision, base: null, source: edited }), 'save')
    const later = ok(await call<Draft>(me, '/admin/studio', body), 'after the save')
    assert.deepEqual([later.id, later.revision, later.source.graph.process.name], [first.id, 2, 'Sửa sau lần gửi đầu'])
    const other: User = { name: 'dau.khac', roles: me.roles }, theirs = ok(await call<Draft>(other, '/admin/studio', body), 'somebody else')
    assert.deepEqual([theirs.id === first.id, await mine(me), await mine(other)], [false, 1, 1])
  })
  for (const id of ['nhap-kho', 'thiet-bi', 'nghi-phep']) await check(id + ': draft, impact, publication', async () => { const t = templates.get(id)!; apps.push(await install('t' + (apps.length + 1), (g) => t.create(g), t.steps.length)) })
  const keeper: User = { name: 't4.quan-ly', roles: ['quan-tri-quy-trinh', 't4-quan-ly'] }
  let shelf = '', repair!: App
  await check('sua-dan: register, draft, impact, publication', async () => {
    shelf = await newBook(keeper, instruments.name, instruments.fields)
    repair = await install('t4', (g) => { const graph = instrumentRepair(g), w = graph.process.workspace!
      return JSON.parse(JSON.stringify(graph).replaceAll(instruments.id, shelf)) as typeof graph & { process: { workspace: typeof w } } }, 4)
    apps.push(repair)
  })
  for (const app of apps) await journey(app.graph.process.name, app)
  // The same application leaves as a file and is installed again for other groups with a register of its own.
  let copy: App | undefined, shelf2 = ''
  await check('from a package: packed, opened from its text, bound to other groups and another register, published', async () => {
    const file = JSON.stringify(pack(repair.draft.source.graph, { id: 'sua-dan', version: '1.0.0', registers: [{ id: shelf, name: instruments.name, fields: instruments.fields }] }))
    for (const local of ['t4-', shelf]) assert.ok(!file.includes(local), 'nothing local in the file: ' + local)
    const read = openPackage(file)
    if ('problems' in read) return assert.fail(read.problems.join('\n'))
    shelf2 = await newBook({ name: 't8.quan-ly', roles: ['quan-tri-quy-trinh', 't8-quan-ly'] }, 'Kệ thứ hai', read.registers[0].fields)
    copy = await install('t8', (g) => unpack(read, { registers: { [read.registers[0].id]: shelf2 }, slots: { [read.graph.process.managers[0]]: g.manager, [read.graph.process.starters[0]]: g.starter,
      ...Object.fromEntries(read.graph.nodes.filter(isStep).map((s, i) => [s.props.groups![0], g.steps[i]])) } }), 4)
    assert.notEqual(copy.key, repair.key)
  })
  if (copy) {
    const app = copy, first = (await rowsOf(keeper, shelf)).length
    await journey('from a package', app)
    await check('from a package: its cases are in its own register, its dates are found and grouped as people read them', async () => {
      const cases = ok(await list(app, app.manager)).rows
      assert.deepEqual((await rowsOf(app.manager, shelf2)).map((r) => r.code).sort(), cases.map((r) => String(r.values.soKhung)).sort())
      assert.equal((await rowsOf(keeper, shelf)).length, first, 'the first register is as it was')
      for (const q of ['23/12/2026', '2026-12-23']) assert.equal(ok(await list(app, app.sender, '?q=' + encodeURIComponent(q))).total, cases.length, q)
      const days = ok(await call<MeasurePage>(app.manager, '/workspaces/' + app.key + '/measure?by=field&field=ngayHen')).groups
      assert.deepEqual(days.map((d) => [d.key, d.name, d.count]), [['2026-12-23', '23/12/2026', cases.length]])
      const start = fieldsOf(startOf(app.graph)), bad = await call(app.sender, '/requests', { processId: app.definition, values: { ...fill(start, 1), soKhung: 'xau', ngayHen: '31/12/2026' }, requestId: randomUUID() })
      assert.equal(bad.status, 400, bad.text)
    })
  }
  await check('Sửa đàn cổ: every case has its own row in the register', async () => {
    const rows = await rowsOf(keeper, shelf)
    assert.equal(rows.length, 4)
    for (const r of rows) assert.match(String(r.fields[0]), /^title /)
    const cases = ok(await call<{ cases: { title: string; endedAt: string | null }[] }>(keeper, '/registers/' + shelf + '/rows/' + rows[0].id + '/cases')).cases
    assert.equal(cases.length, 1)
    assert.ok(cases[0].title && cases[0].endedAt, JSON.stringify(cases))
  })

  // 5. What the restricted step may not see is in no answer its handler can get.
  await check('restricted step: hidden values reach its handler nowhere', async () => {
    const secret = { soKhung: 'KIN-khung-7731', namTuoi: 8801773 }, wood = 'KIN-go-5519'
    const { id } = await send(repair, 9, secret)
    for (const s of route(repair.graph, { ...allValues(repair.graph, 9) }, 'duyet').steps.slice(0, -1)) await act(repair, id, s, 9, 'duyet', repair.graph, s.id === 'vaMat' ? { loaiGo: wood } : s.kind === 'approval' ? { comment: 'KIN-y-kien' } : {})
    const last = repair.graph.nodes.find((n) => n.id === 'lenDay') as Step, me = repair.handler(last)
    const task = ok(await record(repair, me, id)).row.taskId, at = '/workspaces/' + repair.key
    const look = async (who: User, when: string) => {
      const paths = ['/workspaces', at, at + '/records', at + '/records/' + id, at + '/measure', at + '/measure?by=stage', at + '/measure?by=field&field=title', ...['soKhung', 'namTuoi', 'loaiGo'].flatMap((f) => [at + '/measure?by=field&field=' + f, at + '/measure?sum=' + f]),
        '/tasks', '/tasks/' + task, '/tasks/' + task + '/impact', '/tasks/' + task + '/lien-thong', '/tasks/' + task + '/tuong-tu', '/requests', '/requests/' + id + '/timeline', '/handled', '/hop-den', '/registers', '/registers/' + shelf, '/processes', '/overview', '/operations', '/theo-ngay', '/ban-tin']
      for (const path of paths) {
        const r = await call(who, path)
        assert.ok(r.status < 500, when + ' ' + path + ' -> ' + r.status + ' ' + r.text.slice(0, 200))
        for (const s of ['KIN-', '8801773']) assert.ok(!r.text.includes(s), when + ' ' + path + ' shows ' + s)
      }
      for (const q of ['KIN-khung', 'kin-go', '8801773']) assert.equal(ok(await list(repair, who, '?q=' + q)).total, 0, 'search tells of ' + q)
    }
    await look(me, 'open')
    await act(repair, id, last, 9, 'duyet')
    await look(me, 'done'); await look(repair.left(last), 'left')
    assert.equal(ok(await list(repair, repair.manager, '?q=kin-go')).total, 1, 'the manager finds it')
  })

  // 2. What only the real engine shows.
  let probe!: App, book = ''
  const owner: User = { name: 't5.quan-ly', roles: ['quan-tri-quy-trinh', 't5-quan-ly'] }
  await check('thu-may: register with a date, a timer, a supplement round, files', async () => {
    book = await newBook(owner, 'Sổ thử', BOOK_FIELDS)
    probe = await install('t5', engineProbe(book), 4)
    const order = ok(await call<WorkspaceView>(probe.manager, '/workspaces/' + probe.key)).steps.map((s) => s.id)
    assert.deepEqual([...order].sort(), ['chuyenTiep', 'nhanhTay', 'soatLai', 'themTin', 'xem'])
    assert.ok(order.indexOf('xem') < order.indexOf('nhanhTay') && order.indexOf('nhanhTay') < order.indexOf('chuyenTiep'), 'the step after the timer comes after the step it guards: ' + order.join())
  })
  const step = (id: string) => probe.graph.nodes.find((n) => n.id === id) as Step
  const good = (code: string) => ({ maSo: code, ngay: '2026-12-23' })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const upload = async (who: User, name: string, type: string, bytes: Buffer): Promise<string> => {
    const r = await fetch('http://127.0.0.1:' + port + '/api/files', { method: 'POST', headers: { authorization: 'Bearer ' + await tokenOf(who), 'content-type': type, 'x-file-name': name }, body: new Uint8Array(bytes) })
    assert.equal(r.status, 200, await r.clone().text())
    return (await r.json() as { key: string }).key
  }
  let long = ''
  await check('values keep their type and length: long text, number, date, files', async () => {
    long = 'Đoạn văn dài có dấu. '.repeat(95).trim()
    const attachment = await upload(probe.sender, 'bao-gia.pdf', 'application/pdf', Buffer.from('%PDF-1.4\n%%EOF'))
    const { id } = await send(probe, 7, { ...good('A-1'), dienGiai: long, attachment, soLuong: 9007199254740991 })
    const { values } = ok(await record(probe, probe.sender, id)).row
    assert.deepEqual([values.dienGiai, values.soLuong, values.ngay, values.attachment], [long, 9007199254740991, '2026-12-23', 'bao-gia.pdf'])
    const { data: [h] } = await historic({ processInstanceIds: [id], includeProcessVariables: true })
    const type = (n: string) => h.variables.find((v: { name: string }) => v.name === n)?.type // any: raw engine answer
    assert.deepEqual([type('dienGiai'), type('soLuong'), type('ngay'), type('initiator')], ['string', 'long', 'string', 'string'])
    assert.deepEqual((await rowsOf(owner, book)).find((r) => r.code === 'A-1')!.fields.slice(1), [9007199254740991, '2026-12-23'])
    await act(probe, id, step('xem'), 1, 'duyet')
    const me = probe.handler(step('nhanhTay')), taskId = ok(await record(probe, me, id)).row.taskId
    assert.equal((await call(me, '/files/' + attachment + '?task=' + taskId)).status, 200)
    assert.equal((await call(probe.stranger, '/files/' + attachment + '?task=' + taskId)).status, 404)
    ok(await call(me, '/tasks/' + taskId, { values: { ketQua: 'được', anh: JSON.stringify([await upload(me, 'anh.png', 'image/png', png)]) } }), 'photo')
    assert.equal(ok(await record(probe, probe.manager, id)).row.values.anh, 1)
    const bad = await call(probe.sender, '/requests', { processId: probe.definition, values: { ...fill(fieldsOf(startOf(probe.graph)).slice(0, 4), 1), maSo: 'A-xấu', ngay: '2026-02-30' }, requestId: randomUUID() })
    assert.equal(bad.status, 400, bad.text)
    assert.ok(!(await rowsOf(owner, book)).some((r) => r.code === 'A-xấu'), 'a refused value leaves no row')
  })
  await check('supplement rounds with long opinions: the trail outgrows a text column and everyone still finds the case', async () => {
    const { id } = await send(probe, 3, good('A-2')), xem = step('xem'), first: User = { name: 't5.xem-truoc', roles: probe.handler(xem).roles }
    // The same step is done again each round, by someone else: whoever did it first has only the engine's finished task to show for it.
    const again = step('soatLai'), hands = ['mot', 'hai', 'ba'].map((n): User => ({ name: 't5.soat-' + n, roles: probe.handler(again).roles }))
    for (const [round, who] of [first, probe.handler(xem), probe.handler(xem)].entries()) {
      const { taskId } = ok(await record(probe, who, id)).row
      ok(await call(who, '/tasks/' + taskId, { values: { decision: 'bo-sung', comment: long } }), 'ask')
      const mine = ok(await record(probe, probe.sender, id)).row
      assert.deepEqual([mine.step?.id, mine.taskId !== null], ['themTin', true])
      assert.deepEqual(Object.keys(ok(await record(probe, first, id)).row.values).sort(), readsAt(probe.graph, xem, false))
      ok(await call(probe.sender, '/tasks/' + mine.taskId, { values: { title: 'Bổ sung ' + id.slice(0, 4) } }), 'supplement')
      ok(await call(hands[round], '/tasks/' + ok(await record(probe, hands[round], id)).row.taskId, { values: { loiNhac: 'vòng ' + round } }), 'check again')
      await settled(probe, id)
      for (const h of hands.slice(0, round + 1)) {
        assert.deepEqual(Object.keys(ok(await record(probe, { ...h, roles: [] }, id), h.name).row.values).sort(), readsAt(probe.graph, again, false), h.name)
        assert.ok(ok(await list(probe, { ...h, roles: [] })).rows.some((r) => r.id === id), h.name)
      }
    }
    const { data: [h] } = await historic({ processInstanceIds: [id], includeProcessVariables: true })
    const trail = h.variables.find((v: { name: string }) => v.name === 'approvalTrail') // any: raw engine answer
    assert.ok(String(trail?.value).length > 4000, 'the trail is ' + String(trail?.value).length + ' long')
    console.log('     approvalTrail: type ' + trail.type + ', ' + String(trail.value).length + ' characters')
    for (const who of [{ ...first, roles: [] }, probe.left(xem)]) assert.ok(ok(await list(probe, who)).rows.some((r) => r.id === id), who.name + ' keeps the case')
    const events = ok(await record(probe, probe.sender, id)).events
    assert.equal(events.filter((e) => e.text.startsWith('Bổ sung')).length, 3, JSON.stringify(events.map((e) => e.text.slice(0, 40))))
    ok(await call(probe.handler(xem), '/tasks/' + ok(await record(probe, probe.handler(xem), id)).row.taskId, { values: { decision: 'tu-choi', comment: 'dừng' } }), 'refuse')
    assert.equal(ok(await record(probe, probe.sender, id)).row.outcome, 'rejected')
  })
  await check('a timer moves the case on, and nobody is told they did that step', async () => {
    const { id } = await send(probe, 4, good('A-3'))
    await act(probe, id, step('xem'), 1, 'duyet')
    const { data: [job] } = await raw<{ data: { id: string; dueDate: string }[] }>('/workflow/management/timer-jobs?processInstanceId=' + id)
    assert.ok(job && Date.parse(job.dueDate) > Date.now(), 'the timer waits')
    // Its own clock is five minutes; the due time is brought forward, and the engine's executor fires it by itself.
    inEngineDb("update act_ru_timer_job set duedate_ = now() where id_ = '" + job.id + "'")
    const next = step('chuyenTiep')
    await until('timer', async () => ok(await record(probe, probe.handler(next), id)).row.step?.id === next.id, 90)
    const events = ok(await record(probe, probe.manager, id)).events
    assert.ok(!events.some((e) => e.text.startsWith(step('nhanhTay').name)), JSON.stringify(events))
    assert.equal((await record(probe, probe.left(step('nhanhTay')), id)).status, 404)
    await act(probe, id, next, 1, 'duyet')
    assert.equal(ok(await record(probe, probe.sender, id)).row.outcome, 'approved')
  })
  await check('who completed a task is in the history of that task only', async () => {
    const xem = probe.handler(step('xem')), ask = { finished: true, processDefinitionKey: probe.key, taskVariables: [{ name: 'lastCompleter', value: xem.name, operation: 'equals', type: 'string' }], includeTaskLocalVariables: true, sort: 'endTime', order: 'desc', size: 500 }
    const { data, total } = await raw<{ data: { taskDefinitionKey: string; endTime: string; variables: { name: string; scope: string }[] }[]; total: number }>('/workflow/query/historic-task-instances', ask)
    assert.ok(total >= 5 && data.every((t) => t.taskDefinitionKey === 'xem' && t.variables.some((v) => v.name === 'lastCompleter')), JSON.stringify(data[0]))
    const times = data.map((t) => Date.parse(t.endTime))
    assert.deepEqual(times, [...times].sort((a, b) => b - a))
    const page = await historic({ processDefinitionKey: probe.key, includeProcessVariables: true, size: 100 })
    for (const h of page.data) assert.ok(!h.variables.some((v: { name: string }) => v.name === 'lastCompleter'), 'never a variable of the case') // any: raw engine answer
    for (const who of [probe.sender, probe.manager, xem]) for (const path of ['/records', '', '/records/' + page.data[0].id]) assert.ok(!(await call(who, '/workspaces/' + probe.key + path)).text.includes('lastCompleter'), path)
  })
  await check('historic queries: paging, order, and the filters are applied', async () => {
    const all = await historic({ processDefinitionKey: probe.key, includeProcessVariables: true, sort: 'startTime', order: 'desc', size: 500 })
    const seen: string[] = []
    for (let start = 0; start < all.total; start += 2) seen.push(...(await historic({ processDefinitionKey: probe.key, includeProcessVariables: true, sort: 'startTime', order: 'desc', start, size: 2 })).data.map((h) => h.id))
    assert.deepEqual(seen, all.data.map((h) => h.id))
    assert.ok(all.data.every((h) => 'businessKey' in h && 'endTime' in h && 'deleteReason' in h && h.processDefinitionId.startsWith(probe.key + ':')), JSON.stringify({ ...all.data[0], variables: 0 }))
    const nobody = await historic({ variables: [{ value: 'khong-co-ai', operation: 'equals', type: 'string' }] })
    assert.equal(nobody.total, 0)
  })
  await check('a handed-over task opens the case to that person until it is taken back', async () => {
    const helper: User = { name: 'nguoi-duoc-giao', roles: [] }, { id } = await send(probe, 5, good('A-4')), at = '/workspaces/' + probe.key
    const task = ok(await record(probe, probe.handler(step('xem')), id)).row.taskId!, links = '/workflow/runtime/tasks/' + task + '/identitylinks'
    assert.equal((await record(probe, helper, id)).status, 404)
    // The same engine call as POST /api/ban-tin/giao-tam.
    await raw(links, { user: helper.name, type: 'candidate' })
    assert.equal(ok(await record(probe, helper, id)).row.taskId, task)
    assert.deepEqual(ok(await list(probe, helper)).rows.map((r) => r.id), [id])
    assert.deepEqual(ok(await call<{ id: string }[]>(helper, '/tasks')).map((t) => t.id), [task])
    await raw(links + '/users/' + helper.name + '/candidate', undefined, 'DELETE')
    for (const p of ['', '/records', '/records/' + id]) assert.equal((await call(helper, at + p)).status, 404, p)
    await raw(links, { user: helper.name, type: 'candidate' })
    ok(await call(helper, '/tasks/' + task, { values: { decision: 'duyet' } }))
    assert.equal(ok(await record(probe, helper, id)).row.taskId, null, 'who helped may look back')
  })
  for (const [slug, backwards] of [['t6', false], ['t7', true]] as const) await check('a loop with two ways in' + (backwards ? ', drawn backwards' : '') + ': who only checked never reads what was valued', async () => {
    const app = await install(slug, loop(backwards), 3), node = (id: string) => app.graph.nodes.find((n) => n.id === id) as Step
    const { id } = await send(app, 500), at = '/workspaces/' + app.key, hands = ['mot', 'hai'].map((n): User => ({ name: slug + '.kiem-' + n, roles: app.handler(node('kiem')).roles }))
    const turn = async (who: User, values: Values) => { ok(await call(who, '/tasks/' + ok(await record(app, who, id), who.name).row.taskId, { values }), who.name); await settled(app, id) }
    const hidden = async (when: string) => {
      const { row } = ok(await record(app, { ...hands[0], roles: [] }, id), when)
      assert.deepEqual(Object.keys(row.values).sort(), ['soLuong', 'tinhTrang', 'title'], when)
      for (const path of ['', '/records', '/records/' + id]) assert.ok(!(await call({ ...hands[0], roles: [] }, at + path)).text.includes('KIN-gia'), when + path)
      assert.equal(ok(await list(app, { ...hands[0], roles: [] }, '?q=kin-gia')).total, 0, when + ': search')
      assert.equal((await call({ ...hands[0], roles: [] }, at + '/measure?by=field&field=mucGia')).status, 400, when + ': figure')
    }
    await turn(hands[0], { tinhTrang: 'ổn' })
    await turn(app.handler(node('dinhGia')), { mucGia: 'KIN-gia-1' })
    await hidden('valued')
    await turn(app.handler(node('chot')), { decision: 'bo-sung', comment: 'hỏi thêm' })
    await turn(app.sender, { title: 'đã trả lời' })
    await hidden('asked for more')
    await turn(hands[1], { tinhTrang: 'ổn hơn' })
    await turn(app.handler(node('dinhGia')), { mucGia: 'KIN-gia-2' })
    await hidden('second round')
    assert.equal(ok(await record(app, app.left(node('dinhGia')), id)).row.values.tinhTrang, 'ổn hơn', 'who valued reads the check')
    await turn(app.handler(node('chot')), { decision: 'duyet' })
    await hidden('ended')
    assert.equal(ok(await list(app, app.manager, '?q=kin-gia-2')).total, 1)
    // A small case never meets the check.
    const small = await send(app, 1)
    assert.equal(ok(await record(app, app.sender, small.id)).row.step?.id, 'dinhGia')
    assert.equal((await record(app, hands[0], small.id)).status, 404)
  })
  const startOn = (m: string, p: string) => m === 'POST' && p === '/workflow/runtime/process-instances'
  const lookup = (m: string, p: string, b: string) => m === 'POST' && p === '/workflow/query/historic-process-instances' && b.includes('processBusinessKey')
  const submission = (code: string, requestId = randomUUID()) => ({ processId: probe.definition, requestId, values: { ...fill(fieldsOf(startOf(probe.graph)).slice(0, 4), 1), ...good(code) } })
  const runsOf = async (code: string) => (await historic({ processDefinitionKey: probe.key, variables: [{ name: 'maSo', value: code, operation: 'equals', type: 'string' }] })).data
  await check('an answer lost after the start: the case is found by its business key, not started twice', async () => {
    faults.push({ on: startOn, how: 'lose-answer', times: 1 })
    const row = ok(await call<{ process_instance_id: string }>(probe.sender, '/requests', submission('B-1')))
    const runs = await runsOf('B-1')
    assert.deepEqual(runs.map((r) => r.id), [row.process_instance_id])
    assert.match(runs[0].businessKey, /^[0-9a-f-]{36}$/)
    // The lookup fails as well: the sender is told so, and sending the same thing again finds it.
    faults.push({ on: startOn, how: 'lose-answer', times: 1 }, { on: lookup, how: 'unavailable', times: 1 })
    const again = submission('B-2'), unsure = await call<{ code: string }>(probe.sender, '/requests', again)
    assert.deepEqual([unsure.status, unsure.body.code], [502, 'start-uncertain'])
    const found = ok(await call<{ process_instance_id: string }>(probe.sender, '/requests', again))
    assert.deepEqual((await runsOf('B-2')).map((r) => r.id), [found.process_instance_id])
    assert.equal(ok(await call<{ process_instance_id: string }>(probe.sender, '/requests', again)).process_instance_id, found.process_instance_id, 'and a third time')
    assert.ok(faults.every((f) => !f.times)); faults.length = 0
  })
  await check('the server dies between the start and its record: the same submission completes it', async () => {
    let died!: () => void
    const dead = new Promise<void>((r) => { died = r }), body = submission('B-3')
    faults.push({ on: startOn, how: 'lose-answer', times: 1, hit: () => { bff!.kill('SIGKILL'); died() } })
    await assert.rejects(call(probe.sender, '/requests', body))
    await dead; await stopServer('SIGKILL'); faults.length = 0
    assert.equal((await runsOf('B-3')).length, 1)
    await startServer()
    const row = ok(await call<{ process_instance_id: string }>(probe.sender, '/requests', body))
    assert.deepEqual((await runsOf('B-3')).map((r) => r.id), [row.process_instance_id])
    assert.ok(ok(await call<{ process_instance_id: string }[]>(probe.sender, '/requests')).some((r) => r.process_instance_id === row.process_instance_id))
  })
  await check('two people at once with one new code: one row, two cases; one submission sent twice: one case', async () => {
    const both = await Promise.all([call(probe.sender, '/requests', submission('C-1')), call(probe.other, '/requests', submission('c-1'))])
    for (const r of both) ok(r)
    assert.equal((await rowsOf(owner, book)).filter((r) => r.code.toLowerCase() === 'c-1').length, 1)
    assert.equal((await runsOf('C-1')).length + (await runsOf('c-1')).length, 2)
    const same = submission('C-2'), twice = await Promise.all([call<{ code?: string }>(probe.sender, '/requests', same), call<{ code?: string }>(probe.sender, '/requests', same)])
    assert.ok(twice.some((r) => r.status === 200) && twice.every((r) => r.status === 200 || (r.status === 409 && r.body.code === 'start-pending')), twice.map((r) => r.text).join())
    assert.equal((await runsOf('C-2')).length, 1)
  })
  await check('a start the engine refuses leaves no row and no request, and may be sent again', async () => {
    const definition = '/workflow/repository/process-definitions/' + encodeURIComponent(probe.definition), body = submission('D-1'), before = log.length
    await raw(definition, { action: 'suspend', includeProcessInstances: false }, 'PUT')
    const refused = await call(probe.sender, '/requests', body)
    console.log('     engine answer: ' + JSON.stringify(log.slice(before).filter((l) => l.method === 'POST' && l.status >= 400)) + ' -> ' + refused.status + ' ' + refused.text)
    await raw(definition, { action: 'activate', includeProcessInstances: false }, 'PUT')
    assert.ok(refused.status >= 400 && refused.status !== 500, refused.text)
    assert.ok(!(await rowsOf(owner, book)).some((r) => r.code === 'D-1'), 'no row')
    assert.equal((await raw<unknown[]>('/data/register_case?select=id&request=eq.' + body.requestId)).length, 0)
    ok(await call(probe.sender, '/requests', body))
  })
  await check('a case undone while it was being sent is shown to nobody', async () => {
    const wh = apps[0], values = fill(fieldsOf(startOf(wh.graph)), 1, 'hoan-tac')
    faults.push({ on: (m, p) => m === 'POST' && p.startsWith('/data/requests'), how: 'unavailable', times: 1 })
    assert.equal((await call(wh.sender, '/requests', { processId: wh.definition, values })).status, 502)
    faults.length = 0
    const { data } = await historic({ processDefinitionKey: wh.key, variables: [{ name: 'title', value: values.title, operation: 'equals', type: 'string' }] })
    assert.deepEqual(data.map((h) => [h.deleteReason, h.endTime !== null, h.endActivityId]), [['loi', true, null]])
    for (const who of [wh.sender, wh.manager]) { assert.equal(ok(await list(wh, who, '?q=hoan-tac')).total, 0); assert.equal((await record(wh, who, data[0].id)).status, 404) }
  })

  // The same promise for an application that keeps no register: the submission is reserved in SQL 049 and its id is the business key.
  type Sent = { process_instance_id: string; code?: string }
  const plain = () => {
    const app = apps[2], also = apps[0], who: User = { name: app.sender.name, roles: [...app.sender.roles, ...also.sender.roles] }
    const body = (requestId = randomUUID(), to = app) => ({ processId: to.definition, requestId, values: fill(fieldsOf(startOf(to.graph)), 2, 'lai-' + requestId.slice(0, 8)) })
    const held = (request: string, person = who.name) => raw<{ id: string; run: string | null }[]>('/data/request_start?select=id,run&person=eq.' + person + '&request=eq.' + request)
    // What the engine has for a submission, found by its title so that a wrong business key cannot hide a second case.
    const runs = async (b: ReturnType<typeof body>) => (await historic({ variables: [{ name: 'title', value: b.values.title, operation: 'equals', type: 'string' }], size: 100 })).data
    const once = async (b: ReturnType<typeof body>, pid: string) => {
      const [mine] = await held(b.requestId), cases = await runs(b)
      assert.deepEqual(cases.map((h) => [h.id, h.businessKey, h.deleteReason]), [[pid, mine.id, null]])
      assert.deepEqual([mine.run, (await raw<unknown[]>('/data/requests?process_instance_id=eq.' + pid)).length], [pid, 1])
    }
    return { app, also, who, body, held, runs, once, press: (b: object, u = who, server = port) => call<Sent>(u, '/requests', b, 'POST', server) }
  }
  await check('without a register: the same submission twice, by others, for another process, and refused', async () => {
    const { app, also, who, body, held, runs, once, press } = plain()
    const a = body(), first = ok(await press(a)).process_instance_id
    assert.equal(ok(await press(a)).process_instance_id, first); await once(a, first)
    const edited = await press({ ...a, values: { ...a.values, title: 'nội dung khác' } })
    assert.deepEqual([edited.status, edited.body.code, edited.body.process_instance_id], [409, 'record-conflict', first])
    assert.equal((await historic({ variables: [{ name: 'title', value: 'nội dung khác', operation: 'equals', type: 'string' }] })).total, 0); await once(a, first)
    const theirs = await press(a, app.other)
    assert.notEqual(ok(theirs).process_instance_id, first); assert.ok(!theirs.text.includes(first))
    const total = async () => (await historic({ processDefinitionKey: also.key })).total, before = await total(), clash = await press(body(a.requestId, also))
    assert.deepEqual([clash.status, clash.body.code, await total()], [409, 'record-conflict', before])
    const { requestId: _, ...bare } = body(), none = ok(await press(bare)).process_instance_id
    assert.equal((await historic({ processInstanceIds: [none] })).data[0].businessKey, null)
    const definition = '/workflow/repository/process-definitions/' + encodeURIComponent(app.definition), b = body()
    await raw(definition, { action: 'suspend', includeProcessInstances: false }, 'PUT')
    const refused = await press(b)
    await raw(definition, { action: 'activate', includeProcessInstances: false }, 'PUT')
    assert.ok(refused.status >= 400 && refused.body.code !== 'start-uncertain', refused.text)
    assert.deepEqual([await held(b.requestId), await runs(b)], [[], []])
    await once(b, ok(await press(b)).process_instance_id)
  })
  await check('without a register: a lost answer, a server that dies, a start that never arrived', async () => {
    const { body, held, runs, once, press } = plain()
    faults.push({ on: startOn, how: 'lose-answer', times: 1 })
    const a = body(); await once(a, ok(await press(a)).process_instance_id)
    assert.ok(faults.every((f) => !f.times)); faults.length = 0
    let died!: () => void
    const dead = new Promise<void>((r) => { died = r }), b = body()
    faults.push({ on: startOn, how: 'lose-answer', times: 1, hit: () => { bff!.kill('SIGKILL'); died() } })
    await assert.rejects(press(b)); await dead; await stopServer('SIGKILL'); faults.length = 0
    assert.deepEqual([(await runs(b)).length, (await held(b.requestId)).map((h) => h.run)], [1, [null]])
    await startServer()
    await once(b, ok(await press(b)).process_instance_id)
    faults.push({ on: startOn, how: 'unavailable', times: 1 })
    const c = body(), unsure = await press(c), early = await press(c)
    assert.deepEqual([unsure.status, unsure.body.code, early.status, early.body.code, (await runs(c)).length], [502, 'start-uncertain', 409, 'start-pending', 0])
    faults.length = 0
    inAppDb("update api.request_start set attempted_at = now() - interval '11 minutes' where request = '" + c.requestId + "'")
    const late = await Promise.all([press(c), press(c), press(c)])
    assert.ok(late.some((r) => r.status === 200) && late.every((r) => r.status === 200 || r.body.code === 'start-pending'), late.map((r) => r.text).join())
    await once(c, ok(await press(c)).process_instance_id)
  })
  await check('without a register: ten presses at once on two servers, five times: one case each', async () => {
    const { body, once, press } = plain(), second = await freePort(), other = await launch(second, '/spool2')
    const answers = new Map<string, number>()
    try {
      for (let i = 0; i < 5; i++) {
        const b = body(), all = await Promise.all(Array.from({ length: 10 }, (_, k) => press(b, undefined, k % 2 ? second : port)))
        for (const r of all) { const k = r.status + ' ' + (r.body.code ?? ''); answers.set(k, (answers.get(k) ?? 0) + 1) }
        assert.ok(all.every((r) => r.status === 200 || (r.status === 409 && r.body.code === 'start-pending')), all.map((r) => r.status + r.text).join())
        const pid = ok(await press(b, undefined, second)).process_instance_id
        assert.deepEqual([...new Set(all.filter((r) => r.status === 200).map((r) => r.body.process_instance_id))], [pid])
        await once(b, pid)
      }
    } finally { await stopServer('SIGTERM', other) }
    console.log('     answers: ' + [...answers].map(([k, n]) => n + ' x ' + k).join(', '))
  })
  // The form asks what became of a send nobody could confirm. Asking may complete a case, and never starts one.
  for (const linked of [false, true]) await check((linked ? 'with' : 'without') + ' a register: a send nobody confirmed is asked about: it arrived late, or never', async () => {
    const p = plain(), who = linked ? probe.sender : p.who, rival = linked ? probe.other : p.app.other, [table, person] = linked ? ['register_case', 'actor'] : ['request_start', 'person']
    const form = (code: string) => { const b = linked ? submission(code) : p.body(); return { ...b, values: { ...b.values, title: 'hỏi-' + b.requestId } } }
    type Form = ReturnType<typeof form>
    const press = (b: Form) => call<Sent>(who, '/requests', b), ask = (b: Form, u = who) => call<{ state: string; process_instance_id?: string }>(u, '/requests/sent', { requestId: b.requestId })
    const edited = (b: Form): Form => ({ ...b, values: { ...b.values, title: 'sửa-' + b.requestId } })
    const lines = (b: Form) => raw<{ id: string; run: string | null }[]>('/data/' + table + '?select=id,run&' + person + '=eq.' + who.name + '&request=eq.' + b.requestId)
    // Under either title, so that a case with the edited values cannot hide.
    const runs = async (b: Form) => (await Promise.all([b, edited(b)].map(async (x) => (await historic({ variables: [{ name: 'title', value: x.values.title, operation: 'equals', type: 'string' }] })).data))).flat()
    const listed = async (pid: string, u = who) => ok(await call<{ process_instance_id: string }[]>(u, '/requests')).filter((r) => r.process_instance_id === pid).length
    const unsure = async (b: Form, how: Fault['how']) => {
      faults.push({ on: startOn, how, times: 1 })
      const first = await press(b)
      assert.deepEqual([first.status, first.body.code, faults[0].times], [502, 'start-uncertain', 0]); faults.length = 0
      assert.deepEqual(ok(await ask(b)), { state: 'waiting' })
      const other = await press(edited(b))
      assert.deepEqual([other.status, other.body.code, 'process_instance_id' in other.body], [409, 'record-conflict', false], other.text)
      assert.deepEqual(ok(await ask(b, rival)), { state: 'none' }, 'nothing to anybody else')
      assert.deepEqual([(await runs(b)).length, (await lines(b)).map((l) => l.run)], [0, [null]])
    }

    const late = form('H-1')
    await unsure(late, 'late')
    assert.ok([200, 201].includes(await kept.shift()!()), 'the engine takes the start that was on its way')
    const [run] = await runs(late), [line] = await lines(late)
    assert.deepEqual([run.businessKey, await listed(run.id)], [line.id, 0], 'the engine has it, its sender does not know yet')
    for (const r of await Promise.all([ask(late), ask(late), ask(late)])) assert.deepEqual(ok(r), { state: 'received', process_instance_id: run.id })
    assert.deepEqual([await listed(run.id), await listed(run.id, rival), ok(await ask(late, rival)).state], [1, 0, 'none'])
    assert.equal(ok(await press(late)).process_instance_id, run.id)
    const refused = await press(edited(late))
    assert.deepEqual([refused.status, refused.body.code, refused.body.process_instance_id], [409, 'record-conflict', run.id])
    assert.deepEqual((await runs(late)).map((r) => [r.id, r.deleteReason]), [[run.id, null]], 'one case')

    // Let go, the edited values may be sent under a new id or under the old one.
    for (const [code, sameId] of [['H-2', false], ['H-3', true]] as const) {
      const never = form(code)
      await unsure(never, 'unavailable')
      inAppDb('update api.' + table + " set attempted_at = now() - interval '11 minutes' where request = '" + never.requestId + "'")
      assert.deepEqual([ok(await ask(never, rival)).state, (await lines(never)).length], ['none', 1], 'somebody else lets nothing go')
      assert.deepEqual(ok(await ask(never)), { state: 'none' })
      assert.deepEqual([await lines(never), await runs(never)], [[], []])
      if (linked) assert.ok(!(await rowsOf(owner, book)).some((r) => r.code === code), 'the row it had added goes too')
      const fresh: Form = { ...edited(never), requestId: sameId ? never.requestId : randomUUID() }, made = ok(await press(fresh)).process_instance_id
      assert.deepEqual([(await runs(never)).map((r) => [r.id, r.deleteReason]), await listed(made), ok(await ask(never)).state], [[[made, null]], 1, sameId ? 'received' : 'none'])
      if (linked) assert.equal((await rowsOf(owner, book)).filter((r) => r.code === code).length, 1)
    }
  })
  await check('a connection the gateway closes: a read is sent once more and nobody notices, a write is not', async () => {
    const app = apps[0], at = '/workspaces/' + app.key + '/records'
    const query = (m: string, p: string) => m === 'POST' && p === '/workflow/query/historic-process-instances', read = (m: string, p: string) => m === 'GET' && p.startsWith('/workflow/repository/')
    for (const on of [query, read]) { faults.push({ on, how: 'lose-answer', times: 1 }); ok(await call(app.sender, at)); assert.equal(faults[0].times, 0); faults.length = 0 }
    const asked = new Map<string, number>()
    faults.push({ on: (m, p, b) => query(m, p) && !!asked.set(b, (asked.get(b) ?? 0) + 1), how: 'lose-answer', times: 99 })
    assert.ok((await call(app.sender, at)).status >= 500); await sleep(500); faults.length = 0
    assert.ok(asked.size && [...asked.values()].every((n) => n === 2), 'each question twice, not more: ' + [...asked.values()])
    const { id } = await send(app, 1), first = route(app.graph, allValues(app.graph, 1), 'duyet').steps[0], me = app.handler(first), { taskId } = ok(await record(app, me, id)).row
    let writes = 0
    faults.push({ on: (m, p) => m === 'POST' && p === '/workflow/runtime/tasks/' + taskId && ++writes > 0, how: 'lose-answer', times: 9 })
    await call(me, '/tasks/' + taskId, { values: fill(fieldsOf(first), 1) })
    faults.length = 0
    assert.equal(writes, 1)
  })
  await check('two people act on one task at the same moment, 40 times: one does it, the other is told, never "not sure"', async () => {
    const shapes = new Map<string, number>(), wrong: string[] = []
    for (let i = 0; i < 40; i++) {
      // Half of the pairs decide (the case may end or go on), half fill in a staff step.
      const app = i % 2 ? apps[2] : apps[0], first = app.graph.nodes.find((n) => isStep(n)) as Step, { id } = await send(app, 1)
      const task = ok(await record(app, app.handler(first), id)).row.taskId, second: User = { name: 'nguoi-thu-hai', roles: app.handler(first).roles }
      const values = (decision: string) => first.kind === 'approval' ? { decision, ...(decision === 'tu-choi' && { comment: 'Chưa cần đến' }) } : fill(fieldsOf(first), 1), from = log.length
      const both = await Promise.all([call<{ code?: string }>(app.handler(first), '/tasks/' + task, { values: values('duyet') }), call<{ code?: string }>(second, '/tasks/' + task, { values: values(i % 4 === 1 ? 'tu-choi' : 'duyet') })])
      for (const l of log.slice(from)) if (l.method === 'POST' && l.status >= 400) { const k = l.status + ' ' + l.answer!.replace(/\\n/g, ' ').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>').replace(/pfapp-[0-9a-f]+/g, '<app>').slice(0, 900); shapes.set(k, (shapes.get(k) ?? 0) + 1) }
      const won = both.findIndex((r) => r.status === 200), lost = both[1 - won]
      if (won < 0 || lost.status === 200 || ![404, 409].includes(lost.status)) { wrong.push(both.map((r) => r.status + ' ' + r.text).join(' | ')); continue }
      assert.equal((await record(app, { ...(won ? app.handler(first) : second), roles: [] }, id)).status, 404, 'who lost has no part in it')
      assert.equal((await record(app, { ...(won ? second : app.handler(first)), roles: [] }, id)).status, 200, 'who did it does')
    }
    for (const [k, n] of shapes) console.log('     ' + n + ' x ' + k)
    assert.deepEqual(wrong, [])
  })
  await check('a sender takes a request back: its row goes, it reads withdrawn everywhere, and nobody can act on it', async () => {
    type Track = { status: string; canWithdraw: boolean; done: boolean; events: { text: string }[]; resend: object | null }
    const track = async (id: string) => ok(await call<Track>(probe.sender, '/requests/' + id + '/timeline')), takeBack = (id: string, who = probe.sender) => call<{ code?: string }>(who, '/requests/' + id + '/withdraw', {})
    const { id } = await send(probe, 1, good('RUT-1')), task = ok(await record(probe, probe.handler(step('xem')), id)).row.taskId
    assert.ok((await rowsOf(owner, book)).some((r) => r.code === 'RUT-1'))
    assert.equal((await track(id)).canWithdraw, true)
    for (const who of [probe.other, probe.manager, probe.handler(step('xem'))]) assert.equal((await takeBack(id, who)).status, 403, who.name)
    ok(await takeBack(id)); ok(await takeBack(id))
    const now = await track(id)
    assert.deepEqual([now.status, now.done, now.canWithdraw, now.events.at(-1)!.text, now.resend !== null], ['Đã rút lại', true, false, 'Rút lại đề nghị', true])
    assert.ok(!(await rowsOf(owner, book)).some((r) => r.code === 'RUT-1'), 'the row only it added is gone')
    const page = ok(await list(probe, probe.manager, '?stage=withdrawn'))
    assert.deepEqual([page.rows.map((r) => [r.id, r.outcome, r.ending]), page.counts.withdrawn], [[[id, 'withdrawn', 'Đã rút lại']], 1])
    const late = await call<{ code?: string; message: string }>(probe.handler(step('xem')), '/tasks/' + task, { values: { decision: 'duyet' } })
    assert.deepEqual([late.status, late.body.code], [404, 'CASE_WITHDRAWN'], late.text)
    assert.equal((await call<{ code?: string }>(probe.stranger, '/tasks/' + task, { values: {} })).body.code, 'TASK_CLOSED', 'a stranger learns nothing')
    // The row of somebody else's case stays, and so does the request in its history.
    const kept = await send(probe, 1, good('RUT-2')), shared = ok(await call<{ process_instance_id: string }>(probe.other, '/requests', submission('RUT-2'))).process_instance_id
    ok(await takeBack(shared, probe.other))
    assert.ok((await rowsOf(owner, book)).some((r) => r.code === 'RUT-2'))
    // A decision makes it too late, a call for more information too, also once it is answered.
    await act(probe, kept.id, step('xem'), 1, 'bo-sung', probe.graph, { comment: 'Thiếu' })
    assert.deepEqual([(await track(kept.id)).canWithdraw, (await takeBack(kept.id)).body.code], [false, 'withdraw-late'])
    assert.equal(inEngineDb("select count(*) from act_ru_execution where suspension_state_=2"), '0', 'nothing is left suspended')
    assert.equal(inEngineDb("select count(*) from act_ru_variable where name_='lastWithdrawer'"), '0', 'nor marked')
    // An operator's suspension is no withdrawal: it stands, and the case can be taken back once it runs again.
    const held = (await send(probe, 1, good('RUT-3'))).id, at = '/workflow/runtime/process-instances/' + held
    await raw(at, { action: 'suspend' }, 'PUT')
    assert.deepEqual([(await takeBack(held)).body.code, (await raw<{ suspended: boolean }>(at)).suspended], ['withdraw-paused', true])
    await raw(at, { action: 'activate' }, 'PUT')
    ok(await takeBack(held))
  })
  await check('a sender takes a request back while somebody acts on it, 40 times: one of them wins, the other is told', async () => {
    const wrong: string[] = [], won = { sender: 0, handler: 0 }
    for (let i = 0; i < 40; i++) {
      const app = i % 2 ? apps[2] : apps[0], first = app.graph.nodes.find((n) => isStep(n)) as Step, { id } = await send(app, 1), me = app.handler(first)
      const task = ok(await record(app, me, id)).row.taskId, values = first.kind === 'approval' ? { decision: 'duyet' } : fill(fieldsOf(first), 1)
      const acts = async () => { await sleep(i % 8 * 6); return call<{ code?: string }>(me, '/tasks/' + task, { values }) }
      const [back, act] = await Promise.all([call<{ code?: string }>(app.sender, '/requests/' + id + '/withdraw', {}), acts()])
      const { row } = ok(await record(app, app.sender, id)), done = (await historic({ processInstanceIds: [id] })).data[0]
      const right = back.status === 200 ? act.body?.code === 'CASE_WITHDRAWN' && row.outcome === 'withdrawn' && done.deleteReason === 'rut-lai'
        : act.status === 200 && back.body.code === 'withdraw-late' && row.outcome !== 'withdrawn'
      if (!right) wrong.push(i + ': ' + [back, act].map((r) => r.status + ' ' + r.text).join(' | ') + ' -> ' + row.outcome)
      won[back.status === 200 ? 'sender' : 'handler']++
      // Whoever won: a case that runs on takes the next step.
      if (row.outcome === 'open') assert.equal((await raw<{ suspended: boolean }>('/workflow/runtime/process-instances/' + id)).suspended, false)
    }
    assert.equal(inEngineDb("select count(*) from act_ru_variable where name_='lastWithdrawer'"), '0', 'a withdrawal that came too late leaves no mark')
    console.log('     the sender ' + won.sender + ' times, the handler ' + won.handler + ' times')
    assert.deepEqual(wrong, [])
  })
  await check('the server dies while a request is being taken back: the next press finishes it, or whoever acts on the step', async () => {
    for (const next of ['sender', 'handler']) {
      const app = apps[0], first = app.graph.nodes.find((n) => isStep(n)) as Step, { id } = await send(app, 1), task = ok(await record(app, app.handler(first), id)).row.taskId
      let died!: () => void
      const dead = new Promise<void>((r) => { died = r })
      faults.push({ on: (m, p) => m === 'POST' && p === '/data/rpc/register_withdraw', how: 'unavailable', times: 1, hit: () => { bff!.kill('SIGKILL'); died() } })
      await assert.rejects(call(app.sender, '/requests/' + id + '/withdraw', {}))
      await dead; await stopServer('SIGKILL'); faults.length = 0
      await startServer()
      if (next === 'sender') ok(await call(app.sender, '/requests/' + id + '/withdraw', {}))
      else assert.equal((await call<{ code?: string }>(app.handler(first), '/tasks/' + task, { values: fill(fieldsOf(first), 1) })).body.code, 'CASE_WITHDRAWN')
      assert.equal(ok(await record(app, app.sender, id)).row.outcome, 'withdrawn', next)
    }
  })
  await check('more cases and values than one answer of the engine: nothing is dropped in silence', async () => {
    const app = apps[0], old = await send(app, 1), first = app.graph.nodes.find(isStep)!
    // Started in the engine itself, as 2,100 submissions would leave them, each with the many variables a real workflow collects.
    const start = (i: number) => raw('/workflow/runtime/process-instances', { processDefinitionId: app.definition, variables: [...Object.entries(fill(fieldsOf(startOf(app.graph)), 3, 'x' + i)).map(([name, value]) => ({ name, value, type: typeof value === 'number' ? 'long' : 'string' })),
      { name: 'initiator', type: 'string', value: i < 600 ? 'gui-nhieu' : 'dong-nghiep' }, ...Array.from({ length: 45 }, (_, k) => ({ name: 'phu' + k, type: 'string', value: 'v' + k }))] })
    for (let i = 0; i < 2100; i += 30) await Promise.all(Array.from({ length: 30 }, (_, k) => start(i + k)))
    const timed = async <T,>(what: string, f: () => Promise<Answer<T>>) => { const t = Date.now(), r = ok(await f(), what); console.log('     ' + what + ': ' + (Date.now() - t) + ' ms'); return r }
    const whole = (rows: RecordPage['rows']) => assert.equal(rows.filter((r) => !r.values.title || r.values.quantity === null).length, 0, 'cases without their values')
    const many: User = { name: 'gui-nhieu', roles: app.sender.roles }
    const mine = await timed('600 of 2,100 cases, their sender', () => list(app, many, '?limit=2000'))
    assert.deepEqual([mine.total, mine.rows.length, mine.truncated, mine.counts[first.id], mine.counts.auto], [600, 600, false, 600, undefined]); whole(mine.rows)
    const all = await timed('the newest 2,000, a manager', () => list(app, app.manager, '?limit=2000'))
    assert.deepEqual([all.total, all.truncated], [2000, true]); whole(all.rows)
    // Which ones are left out: the oldest. And what pages would have done, since several cases share a start time.
    const ask = { processDefinitionKey: app.key, includeProcessVariables: true, sort: 'startTime', order: 'desc' }, engine = await historic({ ...ask, size: 5000 }), times = engine.data.map((h) => Date.parse(h.startTime))
    assert.deepEqual(times, times.toSorted((a, b) => b - a), 'the engine answers newest first')
    assert.ok(Math.min(...all.rows.map((r) => Date.parse(r.startedAt))) >= times[1999] && !all.rows.some((r) => r.id === old.id), 'the newest are kept')
    const paged = new Set<string>()
    for (let start = 0; start < engine.total; start += 100) for (const h of (await historic({ ...ask, start, size: 100 })).data) paged.add(h.id)
    console.log('     read by pages of 100: ' + paged.size + ' different cases of ' + engine.total + '; ' + (times.length - new Set(times).size) + ' share a start time with another')
    const sum = await timed('a figure over them', () => call<MeasurePage>(app.manager, '/workspaces/' + app.key + '/measure?by=stage&sum=quantity'))
    assert.deepEqual([sum.count, sum.sum], [2000, 6000])
    const own = await timed('the list of someone with a few', () => list(app, app.sender))
    assert.equal(own.rows.find((r) => r.id === old.id)?.step?.id, first.id, 'the oldest open case still names its step')
    await timed('the inbox of a group with 2,100 tasks', () => call(app.handler(first), '/tasks'))
    await timed('the applications of that group', () => call(app.handler(first), '/workspaces'))
  })

  // 3 and 4. One open case through everything that can happen around it.
  await check('an open case through an upgrade, a layout release, a rollback, a suspension, a role change and two restarts', async () => {
    const app = apps[1], old = app.graph, oldDefinition = app.definition, { id } = await send(app, 1)
    const way = route(old, allValues(old, 1), 'duyet').steps
    const steady = async (why: string) => {
      const mine = ok(await record(app, app.sender, id), why)
      assert.deepEqual([mine.row.outcome, mine.row.mine], ['open', true], why)
      assert.ok(ok(await list(app, app.sender), why).rows.some((r) => r.id === id), why)
      assert.ok(ok(await list(app, app.manager), why).rows.some((r) => r.id === id), why)
      const handler = way.find((s) => s.id === mine.row.step!.id)!
      const inbox = ok(await list(app, app.handler(handler), '?scope=waiting'), why).rows
      assert.ok(inbox.some((r) => r.id === id && r.taskId), why + ': the handler has the task')
      assert.equal((await record(app, app.stranger, id)).status, 404, why)
      assert.equal((await historic({ processInstanceIds: [id] })).data[0].processDefinitionId, oldDefinition, why)
    }
    await steady('before')
    await act(app, id, way[0], 1, 'duyet')
    const next = structuredClone(old)
    fieldsOf(startOf(next)).push({ id: 'soDienThoai', name: 'Số liên hệ', type: 'string', required: true })
    await publish(app, next)
    const second = app.definition
    assert.notEqual(second, oldDefinition)
    await steady('upgrade')
    assert.equal((await call(app.sender, '/requests', { processId: oldDefinition, values: {} })).status, 409)
    const layout = structuredClone(next)
    Object.assign(layout.process.workspace!, { palette: 'indigo', view: 'board' })
    await publish(app, layout, 'page')
    await steady('layout')
    assert.equal(ok(await call<WorkspaceView>(app.sender, '/workspaces/' + app.key)).palette, 'indigo')
    const back = ok(await call<{ active: number; definition: string; revision: number }>(app.manager, '/admin/studio/' + app.draft.id + '/rollback', { revision: app.draft.revision, base: app.draft.active, target: 1 }), 'rollback')
    Object.assign(app.draft, { active: back.active, revision: back.revision })
    assert.equal(back.definition, oldDefinition)
    await steady('rollback')
    const fresh = await send(app, 1, {}, oldDefinition, old)
    assert.equal((await call(app.sender, '/requests', { processId: second, values: {} })).status, 409)
    const definition = '/workflow/repository/process-definitions/' + encodeURIComponent(oldDefinition)
    await raw(definition, { action: 'suspend', includeProcessInstances: false }, 'PUT')
    await steady('suspended')
    const view = ok(await call<WorkspaceView>(app.sender, '/workspaces/' + app.key))
    assert.deepEqual([view.canStart, view.pages.some((p) => p.kind === 'create')], [false, false])
    assert.equal((await call(app.other, '/workspaces/' + app.key)).status, 404)
    await act(app, id, way[1], 1, 'duyet', old)
    await steady('worked on while suspended')
    // The group changes hands while the case waits.
    const last = way[2], leaver = app.handler(last), comer: User = { name: 'nguoi-moi', roles: leaver.roles }
    assert.equal((await record(app, { ...leaver, roles: [] }, id)).status, 404, 'never did a step, left the group')
    assert.ok(ok(await record(app, comer, id)).row.taskId, 'joined the group')
    docker('restart', stack + '-flow')
    upstream.flow = portOf('flow', 8080)
    await engineReady()
    await steady('engine restarted')
    await stopServer('SIGTERM'); await startServer()
    await steady('server restarted')
    await act(app, id, last, 1, 'duyet', old)
    assert.deepEqual([ok(await record(app, app.sender, id)).row.outcome, (await historic({ processInstanceIds: [id] })).data[0].processDefinitionId], ['approved', oldDefinition])
    await raw(definition, { action: 'activate', includeProcessInstances: false }, 'PUT')
    assert.equal(ok(await call<WorkspaceView>(app.other, '/workspaces/' + app.key)).canStart, true)
    assert.equal(ok(await record(app, app.sender, fresh.id)).row.outcome, 'open')
  })
  // A paper is issued only behind an approval that approved. Three files that say so and do otherwise in the engine, and one that keeps to it.
  await check('an uploaded file that issues a paper past its approval is refused, the same file put right is taken', async () => {
    await ensureRoles(['tai-quan-ly', 'tai-duyet'])
    const admin: User = { name: 'tai.quan-ly', roles: ['quan-tri-quy-trinh', 'tai-quan-ly'] }
    const answers = (rights = '') => '<extensionElements><flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"' + rights + '>' +
      [['duyet', 'Duyệt'], ['tu-choi', 'Từ chối'], ['bo-sung', 'Yêu cầu bổ sung']].map(([id, name]) => '<flowable:value id="' + id + '" name="' + name + '"/>').join('') + '</flowable:formProperty></extensionElements>'
    const approval = (id: string, name: string, more = '', rights = '') => '<userTask id="' + id + '" name="' + name + '" flowable:candidateGroups="tai-duyet"' + more + '>' + answers(rights) + '</userTask>'
    const flow = (id: string, from: string, to: string, when = '') => '<sequenceFlow id="' + id + '" sourceRef="' + from + '" targetRef="' + to + '"' +
      (when ? '><conditionExpression xsi:type="tFormalExpression">${' + when + '}</conditionExpression></sequenceFlow>' : '/>')
    const yes = "decision == 'duyet'", no = "decision != 'duyet'"
    const file = (key: string, steps: string) => ({ files: [{ name: key + '.bpmn20.xml', content: '<?xml version="1.0" encoding="UTF-8"?><definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t"><process id="' + key + '" name="Thử tải lên" isExecutable="true" flowable:candidateStarterGroups="tai-quan-ly">' +
      [['quanLyNhom', 'tai-quan-ly'], ['documentTemplate', 'phieu-xac-nhan-chung']].map(([id, value]) => '<dataObject id="' + id + '" name="' + id + '" itemSubjectRef="xsd:string"><extensionElements><flowable:value>' + value + '</flowable:value></extensionElements></dataObject>').join('') +
      '<startEvent id="start"><extensionElements><flowable:formProperty id="title" name="Nội dung" type="string" required="true"/></extensionElements></startEvent>' + steps +
      '<serviceTask id="cap" name="Cấp phiếu" flowable:type="external-worker" flowable:topic="issue-document"/>' + flow('z', 'cap', 'end-approved') + '<endEvent id="end-approved" name="Xong"/><endEvent id="end-rejected" name="Không duyệt"/></process></definitions>' }] })
    const wrong = {
      // The engine takes a default flow without looking at its condition.
      'tai-mac-dinh': flow('a', 'start', 'mot') + approval('mot', 'Duyệt một', ' default="b"') + flow('b', 'mot', 'cap', yes) + flow('c', 'mot', 'end-rejected', "decision == 'tu-choi'"),
      // The second step only shows the decision, so a refusal passes through it to the paper.
      'tai-chi-doc': flow('a', 'start', 'mot') + approval('mot', 'Duyệt một') + '<exclusiveGateway id="re" default="c"/>' + flow('r', 'mot', 're') + flow('b', 're', 'cap', yes) + flow('c', 're', 'hai') +
        approval('hai', 'Xem lại', '', ' writable="false"') + flow('d', 'hai', 'cap'),
      // The step after the approval asks for the decision again without showing it, so nobody sees what is answered there.
      'tai-an': flow('a', 'start', 'mot') + approval('mot', 'Duyệt một') + '<exclusiveGateway id="re" default="c"/>' + flow('r', 'mot', 're') + flow('b', 're', 'hai', yes) + flow('c', 're', 'end-rejected') +
        approval('hai', 'Xem lại', '', ' writable="true" readable="false"') + flow('d', 'hai', 'cap'),
      // Two approvals side by side share one answer: a yes to the second can let the refusal of the first by.
      'tai-hai-duong': flow('a', 'start', 'mot') + approval('mot', 'Duyệt một') + '<exclusiveGateway id="re" default="c"/>' + flow('r', 'mot', 're') + flow('b', 're', 'cap', yes) + flow('c', 're', 'end-rejected') +
        flow('d', 'start', 'hai') + approval('hai', 'Duyệt hai') + flow('e', 'hai', 'end-rejected'),
    }
    const right = flow('a', 'start', 'mot') + approval('mot', 'Duyệt một') + '<exclusiveGateway id="re" default="c"/>' + flow('r', 'mot', 're') + flow('b', 're', 'cap', yes) + flow('c', 're', 'end-rejected')
    const deployed = async (key: string) => (await raw<{ total: number }>('/workflow/repository/process-definitions?key=' + key)).total
    const got: Record<string, unknown[]> = {}
    for (const [key, steps] of Object.entries(wrong)) {
      const r = await call<{ message?: string }>(admin, '/admin/processes', file(key, steps))
      got[key] = [r.status, await deployed(key)]
      console.log('     ' + key + ': ' + r.status + ' ' + (r.body?.message ?? r.text.slice(0, 200)))
    }
    assert.deepEqual(got, Object.fromEntries(Object.keys(wrong).map((k) => [k, [400, 0]])))
    ok(await call(admin, '/admin/processes', file('tai-dung', right)), 'the right one')
    assert.equal(await deployed('tai-dung'), 1)
  })
  await check('the file of a deployed process: downloaded with its table, taken again unchanged, and nobody but its managers learns of it', async () => {
    await ensureRoles(['tai-quan-ly', 'tai-duyet'])
    const admin: User = { name: 'tai.quan-ly', roles: ['quan-tri-quy-trinh', 'tai-quan-ly'] }
    const at = '/admin/processes/tai-bang/file', sources = {}
    const drawn = JSON.parse(readFileSync(new URL('../../../app/server/canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
    Object.assign(drawn.process, { key: 'tai-bang', managers: ['tai-quan-ly'], starters: ['tai-duyet'] })
    for (const n of drawn.nodes) if (n.kind === 'approval') n.props.groups = ['tai-duyet']
    drawn.lookups = []; drawn.nodes = drawn.nodes.filter((n) => n.id !== 'lookup1')
    drawn.edges = drawn.edges.filter((e) => e.source !== 'lookup1').map((e) => (e.target === 'lookup1' ? { ...e, target: 'rule1' } : e))
    Object.assign(drawn.tables[0]!, { inputs: [{ var: 'soTien', type: 'number', label: 'Số tiền' }] }); drawn.tables[0]!.rows[0]!.cells = ['> 1000']
    const made = graphToPackage(drawn, { sources }), sent = [{ name: 'tai-bang.bpmn20.xml', content: made.bpmn }, ...Object.entries(made.dmns).map(([name, content]) => ({ name: 'tai-bang.' + name + '.dmn', content }))]
    assert.equal(sent.length, 2, 'one table')
    ok(await call(admin, '/admin/processes', { files: sent }), 'first upload')
    const fetched = async () => {
      const r = await fetch('http://127.0.0.1:' + port + '/api' + at, { headers: { connection: 'close', authorization: 'Bearer ' + await tokenOf(admin) } })
      const bytes = new Uint8Array(await r.arrayBuffer())
      // Never drawn by the browser: a download without a type of its own (infra/stored-file.ts).
      assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('content-disposition'), r.headers.get('cache-control')], [200, 'application/octet-stream', "attachment; filename*=UTF-8''tai-bang.zip", 'no-store'])
      return readZip(bytes)
    }
    const versions = async () => (await raw<{ total: number }>('/workflow/repository/process-definitions?key=tai-bang')).total
    const files = await fetched()
    assert.deepEqual(files.map((f) => f.name).sort(), sent.map((f) => f.name).sort())
    assert.ok(files.every((f) => !/__[0-9a-f]{32}/.test(f.content)), 'the keys of the engine are not in it')
    assert.equal(await versions(), 1, 'reading changes nothing')
    const again = ok(await call<{ unchanged?: boolean }>(admin, '/admin/processes', { files }), 'uploaded as it was downloaded'), after = await versions()
    console.log('     uploaded as downloaded: unchanged ' + (again.unchanged ?? false) + ', versions ' + after)
    assert.deepEqual(await fetched(), files, 'the same file comes back')
    assert.equal(ok(await call<{ unchanged?: boolean }>(admin, '/admin/processes', { files }), 'and once more').unchanged, true)
    assert.equal(await versions(), after)
    // It still runs, with its table: a case passes the rule and waits for the approval.
    const sender: User = { name: 'tai.gui', roles: ['tai-duyet'] }, [now] = (await raw<{ data: { id: string }[] }>('/workflow/repository/process-definitions?key=tai-bang&latest=true')).data
    const { process_instance_id: id } = ok(await call<{ process_instance_id: string }>(sender, '/requests', { processId: now.id, requestId: randomUUID(), values: { title: 'Thử', soTien: 5000 } }))
    await until('the approval', async () => (await raw<{ data: { taskDefinitionKey: string }[] }>('/workflow/runtime/tasks?processInstanceId=' + id)).data[0]?.taskDefinitionKey === 'approval1', 60)
    for (const who of [probe.stranger, { name: 'tai.khac', roles: ['quan-tri-quy-trinh', 'nhom-la'] }, { name: 'tai.thuong', roles: ['tai-quan-ly'] }]) {
      const no = await call(who, at), none = await call(who, '/admin/processes/khong-co/file')
      assert.deepEqual([no.status, no.text], [404, none.text], who.name + ' cannot tell it from one that does not exist')
    }
  })
  await check('an application whose first publication never finished: the engine has it, its manager gets no file until it is finished', async () => {
    await ensureRoles(['do-quan-ly', 'do-gui', 'do-nhom'])
    const me: User = { name: 'do.quan-ly', roles: ['quan-tri-quy-trinh', 'do-quan-ly'] }, t = templates.get('nghi-phep')!
    const graph = t.create({ manager: 'do-quan-ly', starter: 'do-gui', steps: t.steps.map(() => 'do-nhom') })
    const draft = ok(await call<Draft>(me, '/admin/studio', { graph, slug: 'ung-dung', version: '1.0.0' }), 'create'), key = 'pfapp-' + draft.id.replaceAll('-', '').slice(0, 16)
    faults.push({ on: (m, p) => m === 'POST' && p === '/data/rpc/studio_switch', how: 'unavailable', times: 1 })
    assert.ok((await call(me, '/admin/studio/' + draft.id + '/publish', { revision: draft.revision, base: null, scope: 'all' })).status >= 500)
    assert.equal(faults[0].times, 0, 'stopped after the deployment'); faults.length = 0
    assert.equal((await raw<{ total: number }>('/workflow/repository/process-definitions?key=' + key)).total, 1, 'the engine has it')
    const file = '/admin/processes/' + key + '/file', none = await call(me, '/admin/processes/khong-co/file'), held = await call(me, file)
    assert.deepEqual([held.status, held.text], [404, none.text])
    const { pending, active } = ok(await call<{ active: number | null; pending: { token: string } }>(me, '/admin/studio/' + draft.id + '/releases'))
    assert.equal(active, null)
    ok(await call(me, '/admin/studio/' + draft.id + '/recover', { revision: draft.revision, token: pending.token }), 'finished')
    assert.equal((await call(me, file)).status, 200, 'in use now')
    assert.equal((await call(probe.stranger, file)).status, 404)
  })
  await check('the catalog names every process someone may start, 120 of one name', async () => {
    const ids = Array.from({ length: 120 }, (_, i) => 'nhieu-' + i), form = new FormData()
    form.set('file', new Blob([`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="t">${ids.map((id) => `<process id="${id}" name="Việc trùng tên" isExecutable="true" flowable:candidateStarterGroups="nhieu-viec"><startEvent id="a-${id}"/><sequenceFlow id="f-${id}" sourceRef="a-${id}" targetRef="b-${id}"/><endEvent id="b-${id}"/></process>`).join('')}</definitions>`]), 'nhieu.bpmn20.xml')
    const r = await fetch(GATEWAY + '/workflow/repository/deployments', { method: 'POST', headers: { connection: 'close', authorization: 'Bearer ' + service }, body: form })
    assert.ok(r.ok, await r.text())
    const shown = ok(await call<{ key: string }[]>({ name: 'nhieu.viec', roles: ['nhieu-viec'] }, '/processes'))
    assert.deepEqual(shown.map((p) => p.key).sort(), ids.sort())
  })
} finally {
  await stopServer('SIGTERM').catch(() => undefined)
  gateway.close(); gateway.closeAllConnections()
}
const errors = readFileSync(dir + '/server.log', 'utf8').split('\n').filter((l) => l.includes('"level":50')).map((l) => { try { const o = JSON.parse(l); return [o.msg, o.detail ?? o.err?.detail ?? o.err?.message].filter(Boolean).join(': ').slice(0, 260) } catch { return l.slice(0, 260) } })
console.log('\nserver errors, by kind:'); for (const [k, n] of Map.groupBy(errors, (e) => e.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>'))) console.log('  ' + n.length + ' x ' + k)
console.log('engine refusals, by kind:'); for (const [k, n] of Map.groupBy(refusedByEngine().map((l) => l.method + ' ' + l.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>').slice(0, 110) + ' -> ' + l.status + ' ' + (l.answer ?? '').slice(0, 120).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>')), (e) => e)) console.log('  ' + n.length + ' x ' + k)
const failed = report.filter((r) => r.error)
console.log('\n' + (report.length - failed.length) + ' of ' + report.length + ' passed in ' + Math.round((Date.now() - started) / 1000) + ' s')
process.exit(failed.length ? 1 : 0)
