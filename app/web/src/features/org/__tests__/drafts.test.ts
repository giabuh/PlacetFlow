// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import type { GoiInstallResponse } from '../../../../../server/goi/types.ts'
import type { RoleRow } from '../../../../../server/org/types.ts'
import { cardsOf, drawCard, runQueue, checkCard, canTick, installAll, type DraftDeps, type PackCard } from '../drafts.ts'
import { newGraph } from '../../canvas/model/blocks.ts'

type Body = Record<string, any> // any: a request body is whatever the route was sent; each test reads its own fields
type Call = { path: string; body: Body }
const PENDING: RoleRow[] = [{ ma: 'ke-toan', ten: 'Kế toán' }]
const ok = (part: number) => ({ part, status: 'ok', spec: { name: 'A' }, notes: [], aiCriteria: part === 3 ? [] : undefined })
const http = (status: number, message = 'x', body?: unknown) => Object.assign(new Error(message), { status, body })
// Scripted api: handlers by path, called with the body; every call is recorded.
const fake = (handlers: Record<string, (body: Body, n: number) => unknown>) => {
  const calls: Call[] = []
  const api = async (path: string, opts?: { body?: unknown }) => {
    calls.push({ path, body: opts?.body as Body })
    const n = calls.filter((c) => c.path === path).length
    return handlers[path](opts?.body as Body, n)
  }
  return { calls, api: api as DraftDeps['api'] }
}
const graphOf = (managers: string[] = []) => newGraph({ managers })
const happy = (check: (b: Body) => unknown = () => ({ findings: [], replaces: null })) => ({
  '/admin/builder/suggest': (b: Body) => ok(b.part),
  '/admin/canvas/from-spec': () => ({ graph: graphOf() }),
  '/admin/canvas/check': check,
})
const deps = (api: DraftDeps['api'], more: Partial<DraftDeps> = {}): DraftDeps => ({ api, pendingRoles: PENDING, userRoles: ['hanh-chinh'], catalogRoles: [{ ma: 'hanh-chinh', ten: 'Hành chính', phong_ban: 'hc' }], wait: async () => {}, ...more })
const card = (ten = 'A', status: PackCard['status'] = 'queued'): PackCard => ({ proposal: { ten, lyDo: '', nguoiDuyet: '', moTaVe: `mô tả ${ten} đủ dài` }, status, ticked: false, edited: false })

test('cardsOf queues every suggestion, unticked', () => {
  const cards = cardsOf({ processes: [card().proposal], notes: [] })
  assert.deepEqual(cards.map((c) => [c.status, c.ticked]), [['queued', false]])
})

test('drawCard sends pendingRoles to suggest and check, fills the manager, and a clean check is ready', async () => {
  const { api, calls } = fake(happy())
  const c = card()
  await drawCard(c, deps(api))
  assert.equal(c.status, 'ready')
  assert.ok(canTick(c))
  for (const x of calls.filter((x) => x.path === '/admin/builder/suggest')) assert.deepEqual(x.body.pendingRoles, PENDING)
  assert.deepEqual(calls.map((x) => x.path).slice(-2), ['/admin/canvas/from-spec', '/admin/canvas/check'])
  const check = calls.at(-1)!.body
  assert.deepEqual([check.baseVersion, check.pendingRoles], [null, PENDING])
  assert.deepEqual(c.graph!.process.managers, ['hanh-chinh'])
  assert.equal(calls.find((x) => x.path === '/admin/canvas/from-spec')!.body.spec.name, 'A')
})

test('drawCard: error findings, an existing process and a thrown error each have their status', async () => {
  const err = { severity: 'error', code: 'x', message: 'Thiếu nhóm' }
  const a = card(); await drawCard(a, deps(fake(happy(() => ({ findings: [err], replaces: null }))).api))
  assert.equal(a.status, 'errors'); assert.equal(a.findings!.length, 1); assert.equal(canTick(a), false)
  const b = card(); await drawCard(b, deps(fake(happy(() => ({ findings: [], replaces: { version: 1, running: 0 } }))).api))
  assert.equal(b.status, 'exists')
  const c = card(); await drawCard(c, deps(fake(happy(() => ({ findings: [{ ...err, code: 'key-taken' }], replaces: null }))).api))
  assert.equal(c.status, 'exists')
  const d = card(); await drawCard(d, deps(fake({ ...happy(), '/admin/canvas/from-spec': () => { throw http(500, 'hỏng') } }).api))
  assert.deepEqual([d.status, d.message], ['failed', 'hỏng'])
})

test('drawCard waits 30 s and retries when limited, up to five times, then fails', async () => {
  const waits: number[] = []
  const during: string[] = []
  const c = card()
  const { api } = fake({ ...happy(), '/admin/builder/suggest': (b: Body, n: number) => { if (n === 1) throw http(429, 'bận'); return ok(b.part) } })
  await drawCard(c, deps(api, { wait: async (ms) => { waits.push(ms); during.push(c.status) } }))
  assert.deepEqual([waits, during, c.status], [[30000], ['waiting'], 'ready'])
  const d = card()
  const all = fake({ ...happy(), '/admin/builder/suggest': () => { throw http(429, 'bận') } })
  await drawCard(d, deps(all.api, { wait: async (ms) => { waits.push(ms) } }))
  assert.equal(d.status, 'failed')
  assert.equal(all.calls.filter((x) => x.path === '/admin/builder/suggest').length, 6, 'one try and five retries')
})

test('runQueue draws in order, skips drawn cards, and stops when not alive', async () => {
  const order: string[] = []
  const { api } = fake({ ...happy(), '/admin/builder/suggest': (b: Body) => { if (b.part === 1) order.push(b.description); return ok(b.part) } })
  const cards = ref([card('A', 'ready'), card('B'), card('C', 'waiting'), card('D', 'failed')])
  await runQueue(cards, deps(api), () => true)
  assert.deepEqual(order, ['mô tả B đủ dài', 'mô tả C đủ dài'])
  assert.deepEqual(cards.value.map((c) => c.status), ['ready', 'ready', 'ready', 'failed'])
  const more = ref([card('E'), card('F')]); let n = 0
  await runQueue(more, deps(api), () => n++ < 1)
  assert.deepEqual(more.value.map((c) => c.status), ['ready', 'queued'])
})

test('checkCard re-checks after an edit and unticks a card that is no longer ready', async () => {
  const c = { ...card(), status: 'ready' as const, ticked: true, graph: graphOf(), edited: true }
  await checkCard(c, deps(fake({ '/admin/canvas/check': () => ({ findings: [{ severity: 'error', code: 'x', message: 'm' }], replaces: null }) }).api))
  assert.deepEqual([c.status, c.ticked], ['errors', false])
})

const ticked = (ten: string) => ({ ...card(ten, 'ready'), ticked: true, graph: graphOf() })
const files = [{ name: 'don-vi.csv', content: '' }]
const installHandlers = (extra: Record<string, (b: Body, n: number) => unknown> = {}) => ({
  '/admin/goi/cai': () => ({ ok: true, done: [], accounts: [] }),
  '/admin/canvas/check': () => ({ findings: [] }),
  '/admin/canvas/deploy': () => ({ key: 'k' }),
  ...extra,
})

test('installAll installs the org first, then deploys only the ticked cards', async () => {
  const { api, calls } = fake(installHandlers())
  const cards = ref([ticked('A'), card('B', 'ready'), ticked('C')])
  const result = ref<GoiInstallResponse | null>(null)
  assert.deepEqual(await installAll({ api, files }, { result, cards }), { installed: 2, total: 2, stopped: false })
  assert.equal(calls[0].path, '/admin/goi/cai')
  assert.deepEqual(calls[0].body, { files })
  assert.deepEqual(cards.value.map((c) => c.status), ['installed', 'ready', 'installed'])
  assert.equal(cards.value[0].key, 'k')
  assert.equal(calls.filter((c) => c.path === '/admin/canvas/deploy').length, 2)
  for (const c of calls.filter((c) => c.path === '/admin/canvas/check')) assert.equal('pendingRoles' in c.body, false)
  assert.equal(calls.filter((c) => c.path === '/admin/canvas/deploy')[0].body.baseVersion, null)
})

test('installAll: a failed org install deploys nothing, an installed org is not installed again', async () => {
  const bad = fake(installHandlers({ '/admin/goi/cai': () => ({ ok: false, done: [], accounts: [] }) }))
  const a = ref([ticked('A')])
  assert.equal((await installAll({ api: bad.api, files }, { result: ref<GoiInstallResponse | null>(null), cards: a })).installed, 0)
  assert.deepEqual(bad.calls.map((c) => c.path), ['/admin/goi/cai'])
  const good = fake(installHandlers())
  await installAll({ api: good.api, files }, { result: ref<GoiInstallResponse | null>({ ok: true, done: [], accounts: [] }), cards: ref([ticked('A')]) })
  assert.equal(good.calls.some((c) => c.path === '/admin/goi/cai'), false)
})

test('installAll: check errors, a 409 and a 429 are told per card; a 429 stops the rest', async () => {
  const c1 = ticked('A'); const c2 = ticked('B'); const c3 = ticked('C'); const c4 = ticked('D')
  const { api } = fake(installHandlers({
    '/admin/canvas/check': (b: Body, n: number) => ({ findings: n === 1 ? [{ severity: 'error', message: 'Thiếu nhóm' }] : [] }),
    '/admin/canvas/deploy': (_b: Body, n: number) => { throw n === 1 ? http(409, 'trùng') : http(429, 'bận') },
  }))
  const out = await installAll({ api, files }, { result: ref<GoiInstallResponse | null>({ ok: true, done: [], accounts: [] }), cards: ref([c1, c2, c3, c4]) })
  assert.deepEqual([c1.status, c1.message], ['install-failed', 'Thiếu nhóm'])
  assert.deepEqual([c2.status, c2.message], ['install-failed', 'Đã có trong hệ thống'])
  assert.deepEqual([c3.status, c4.status], ['ready', 'ready'])
  assert.deepEqual(out, { installed: 0, total: 4, stopped: true })
})

test('an installed card is left as it is by checkCard and drawCard', async () => {
  const { api, calls } = fake(happy())
  const c = card('A', 'installed'); c.ticked = true; c.key = 'a'
  await checkCard(c, deps(api))
  await drawCard(c, deps(api))
  assert.deepEqual([c.status, c.ticked, c.key, calls.length], ['installed', true, 'a', 0])
})
