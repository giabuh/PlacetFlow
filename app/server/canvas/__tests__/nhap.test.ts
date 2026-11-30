// SPDX-License-Identifier: Apache-2.0
// The draft store and its routes (server/canvas/nhap.ts) through buildApp, with a gateway that holds the rows in memory and
// the app's own canvas routes behind it. The repair is the real one unless a test swaps deps.repairPart.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import type { ProcessSpec, ProposalPart, RepairPartResult } from '../../builder/types.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { NhapDetailResponse, NhapListResponse, NhapSaveResponse } from '../types.ts'

const ADMIN = { username: 'quan.tri', name: 'Quản Trị', roles: ['quan-tri-quy-trinh'], token: 'user' } as AuthUser
const DAY = 86_400_000
const P1 = { name: 'Đề nghị mua', fields: [{ name: 'Nội dung', type: 'string', required: true }, { name: 'Số tiền', type: 'long', required: true }] }
const P2 = { lookups: [{ view: 'can_bo', from: 'initiator' }], rules: [] }
const P3 = { approvals: [{ name: 'Trưởng đơn vị duyệt', group: ['ban-giam-doc'] }], template: 'phieu-phe-duyet', ai_criteria: ['Có nêu lý do'] }

type DraftStoreRow = {
  id: string
  owner: string
  ten: string
  cap_nhat: string
  noi_dung: { spec?: ProcessSpec; parts?: Record<number, { failed?: boolean; notes?: unknown[]; aiCriteria?: string[]; ghi?: unknown[] }> }
  [key: string]: unknown
}
type RepairFn = typeof import('../../builder/proposal-repair.ts').repairPart

async function harness(t: TestContext, { user = ADMIN, repairPart }: { user?: AuthUser; repairPart?: RepairFn } = {}) {
  const rows: DraftStoreRow[] = []
  let clock = Date.parse('2026-11-01T00:00:00Z')
  const now = () => clock
  const gw = async (_token: string, path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    const [p, qs = ''] = path.split('?')
    const q = new URLSearchParams(qs)
    if (p === '/data/ban_nhap_quy_trinh') {
      const eq = (k: string) => (q.get(k)?.startsWith('eq.') ? q.get(k)!.slice(3) : undefined)
      let hit = rows.filter((r) => (eq('id') === undefined || r.id === eq('id')) && (eq('owner') === undefined || r.owner === eq('owner')))
      if (q.get('id')?.startsWith('in.(')) hit = rows.filter((r) => q.get('id')!.slice(4, -1).split(',').includes(r.id))
      if (q.get('cap_nhat')?.startsWith('lt.')) hit = rows.filter((r) => Date.parse(r.cap_nhat) < Date.parse(q.get('cap_nhat')!.slice(3)))
      const method = opts.method ?? 'GET'
      if (method === 'POST') { const row = { id: randomUUID(), ...opts.body } as DraftStoreRow; rows.push(row); return [row] }
      if (method === 'PATCH') { hit.forEach((r) => Object.assign(r, opts.body)); return hit }
      if (method === 'DELETE') { for (const r of hit) rows.splice(rows.indexOf(r), 1); return null }
      hit = [...hit].sort((a, b) => Date.parse(b.cap_nhat) - Date.parse(a.cap_nhat))
      return hit.slice(Number(q.get('offset') ?? 0))
    }
    if (p === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (p === '/data/vai_tro') return ['ban-giam-doc', 'phong-dao-tao', 'trong'].map((ma) => ({ ma, ten: `Nhóm ${ma}`, phong_ban: '' }))
    if (p === '/data/ns_don_vi') return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ban-giam-doc' }]
    if (p === '/data/ns_can_bo') return []
    if (p.startsWith('/workflow/repository/process-definitions')) return { total: 0, data: [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async () => ({ status: 200, body: [] })
  const app = await buildApp({ logger: false, gw, idp, bffToken: async () => 'service', verifyUser: async () => user, repairPart, now } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  const send = (phan: unknown, noiDung: unknown, nhap?: string | null) => call('POST', '/api/admin/canvas/nhap', { ...(nhap && { nhap }), phan, noiDung })
  return { app, rows, call, send, tick: (ms: number) => { clock += ms }, set: (ms: number) => { clock = ms }, now }
}
const whole = async (h: Awaited<ReturnType<typeof harness>>) => {
  const a = (await h.send(1, P1)).json() as NhapSaveResponse
  const b = (await h.send(2, P2, a.nhap)).json() as NhapSaveResponse
  const c = (await h.send(3, P3, a.nhap)).json() as NhapSaveResponse
  return { id: a.nhap!, a, b, c }
}

test('part 1 creates a draft and returns the field ids later parts use', async (t) => {
  const h = await harness(t)
  const res = await h.send(1, P1)
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json() as NhapSaveResponse
  assert.match(body.nhap!, /^[0-9a-f-]{36}$/)
  assert.equal(body.ten, 'Đề nghị mua')
  assert.equal(body.phan, 1)
  assert.deepEqual(body.kept.fields.map((f) => f.name), ['Nội dung', 'Số tiền'])
  assert.ok(body.kept.fields.every((f) => f.id && f.type))
  assert.equal(body.failed, false)
  assert.equal(body.complete, false)
  assert.equal(h.rows.length, 1)
  assert.equal(h.rows[0].owner, 'quan.tri')
})

test('part 2 before part 1, or without nhap, is refused', async (t) => {
  const h = await harness(t)
  for (const phan of [2, 3]) {
    const res = await h.send(phan, P2)
    assert.equal(res.statusCode, 400)
    assert.equal((res.json() as { message: string }).message, 'Hãy gửi phần trước đó trước')
  }
  const { nhap } = (await h.send(1, P1)).json() as NhapSaveResponse
  const skip = await h.send(3, P3, nhap)
  assert.equal(skip.statusCode, 400)
  assert.equal((skip.json() as { message: string }).message, 'Hãy gửi phần trước đó trước')
  for (const phan of [0, 4, '1', null]) {
    const bad = await h.send(phan, P1)
    assert.equal(bad.statusCode, 400)
    assert.equal((bad.json() as { message: string }).message, 'Phần không hợp lệ')
  }
})

test('redoing part 1 discards parts 2 and 3 and their notes', async (t) => {
  const h = await harness(t)
  const { id } = await whole(h)
  assert.deepEqual(Object.keys(h.rows[0].noi_dung.parts!), ['1', '2', '3'])
  const again = (await h.send(1, { ...P1, name: 'Đề nghị khác' }, id)).json() as NhapSaveResponse
  assert.equal(again.nhap, id)
  assert.equal(again.complete, false)
  assert.deepEqual(Object.keys(h.rows[0].noi_dung.parts!), ['1'])
  assert.equal(h.rows[0].ten, 'Đề nghị khác')
  assert.equal(h.rows.length, 1)
  assert.equal((await h.send(3, P3, id)).statusCode, 400)
})

test('a part the repair gives up on keeps the draft and says so', async (t) => {
  for (const give of [() => null, () => { throw new Error('boom') }] as (() => RepairPartResult | null)[]) {
    const { repairPart } = await import('../../builder/proposal-repair.ts')
    const h = await harness(t, { repairPart: (part: ProposalPart, ...rest: [unknown, Parameters<RepairFn>[2]]) => (part === 2 ? give() : repairPart(part, ...rest)) })
    const first = (await h.send(1, P1)).json() as NhapSaveResponse
    const before = structuredClone(h.rows[0].noi_dung.spec)
    const res = (await h.send(2, P2, first.nhap)).json() as NhapSaveResponse
    assert.equal(res.failed, true)
    assert.equal(res.nhap, first.nhap)
    assert.deepEqual(res.notes, [{ step: 3, kind: 'fill', code: 'part_failed', params: { part: 2, steps: [3, 4] } }])
    assert.deepEqual(h.rows[0].noi_dung.spec, before)
    assert.equal(h.rows[0].noi_dung.parts![2].failed, true)
  }
})

test('a first part that cannot be used creates no draft', async (t) => {
  const h = await harness(t)
  const res = await h.send(1, 'x')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json() as NhapSaveResponse
  assert.equal(body.nhap, null)
  assert.equal(body.failed, true)
  assert.equal(h.rows.length, 0)
})

test("after part 3 the answer carries the check's findings and the key status", async (t) => {
  const h = await harness(t)
  const { b, c } = await whole(h)
  assert.equal(b.complete, false)
  assert.equal(c.complete, true, JSON.stringify(c))
  assert.ok(Array.isArray(c.findings))
  assert.equal(c.keyStatus, 'new')
  assert.ok(c.steps!.length >= 1 && c.steps!.every((s) => s.id && s.name), JSON.stringify(c.steps))
  assert.deepEqual(c.kept.approvals.map((a) => a.name), ['Trưởng đơn vị duyệt'])
  assert.deepEqual(c.kept.lookups.map((l) => l.view), ['can_bo'])
})

test('a failed part 3 still completes the draft and builds without its blocks', async (t) => {
  const { repairPart } = await import('../../builder/proposal-repair.ts')
  const h = await harness(t, { repairPart: (part: ProposalPart, ...rest: [unknown, Parameters<RepairFn>[2]]) => (part === 3 ? null : repairPart(part, ...rest)) })
  const a = (await h.send(1, P1)).json() as NhapSaveResponse
  await h.send(2, P2, a.nhap)
  const c = (await h.send(3, P3, a.nhap)).json() as NhapSaveResponse
  assert.equal(c.failed, true)
  assert.equal(c.complete, true)
  assert.ok(Array.isArray(c.findings), JSON.stringify(c))
  assert.deepEqual(c.steps, [])
})

test('a 429 or 5xx from the self-call after part 3 gives the generic finding, no steps, and the draft is saved', async (t) => {
  for (const statusCode of [429, 503]) {
    const h = await harness(t)
    const a = (await h.send(1, P1)).json() as NhapSaveResponse
    await h.send(2, P2, a.nhap)
    const real = h.app.inject.bind(h.app);
    (h.app as { inject: unknown }).inject = (o: { url: string }) => (/from-spec|check/.test(o.url) ? Promise.resolve({ statusCode, json: () => ({}) }) : real(o))
    const c = (await h.send(3, P3, a.nhap)).json() as NhapSaveResponse
    assert.deepEqual(c.findings, [{ severity: 'error', message: 'Chưa kiểm tra được bản nháp, hãy gửi lại phần 3 sau ít phút.' }])
    assert.ok(!c.steps?.length, JSON.stringify(c.steps))
    assert.equal(h.rows.length, 1)
  }
})

test("another person's draft is 404 on read, write and delete", async (t) => {
  const h = await harness(t)
  const { id } = await whole(h)
  const other = await harness(t, { user: { ...ADMIN, username: 'khac' } })
  other.rows.push(...structuredClone(h.rows))
  const gone = 'Không tìm thấy bản nháp này'
  for (const res of [await other.call('GET', `/api/admin/canvas/nhap/${id}`), await other.send(1, P1, id), await other.call('DELETE', `/api/admin/canvas/nhap/${id}`),
    await other.call('GET', '/api/admin/canvas/nhap/not-a-uuid'), await other.call('GET', `/api/admin/canvas/nhap/${randomUUID()}`)]) {
    assert.equal(res.statusCode, 404)
    assert.equal((res.json() as { message: string }).message, gone)
  }
  assert.equal(other.rows.length, 1)
})

test("the 21st draft of one person drops their oldest and leaves another person's drafts alone", async (t) => {
  const h = await harness(t)
  const mine: (string | null)[] = []
  for (let i = 0; i < 20; i++) { h.tick(1000); mine.push(((await h.send(1, P1)).json() as NhapSaveResponse).nhap) }
  for (let i = 0; i < 20; i++) h.rows.push({ id: randomUUID(), owner: 'khac', ten: 'x', cap_nhat: new Date(h.now() - 5000).toISOString(), noi_dung: {} })
  assert.equal(h.rows.length, 40)
  h.tick(1000)
  const last = ((await h.send(1, P1)).json() as NhapSaveResponse).nhap
  assert.equal(h.rows.filter((r) => r.owner === 'quan.tri').length, 20)
  assert.equal(h.rows.filter((r) => r.owner === 'khac').length, 20)
  assert.ok(!h.rows.some((r) => r.id === mine[0]))
  assert.ok(h.rows.some((r) => r.id === last))
})

test('drafts untouched for 30 days go', async (t) => {
  const h = await harness(t)
  const old = new Date(h.now() - 31 * DAY).toISOString()
  h.rows.push({ id: randomUUID(), owner: 'khac', ten: 'cũ', cap_nhat: old, noi_dung: {} })
  const fresh = { id: randomUUID(), owner: 'khac', ten: 'mới', cap_nhat: new Date(h.now() - 29 * DAY).toISOString(), noi_dung: {} }
  h.rows.push(fresh)
  await h.send(1, P1)
  assert.deepEqual(h.rows.map((r) => r.ten).sort(), ['mới', 'Đề nghị mua'].sort())
})

test("the list returns only the caller's drafts, newest first", async (t) => {
  const h = await harness(t)
  h.rows.push({ id: randomUUID(), owner: 'khac', ten: 'của người khác', cap_nhat: new Date(h.now()).toISOString(), noi_dung: {} })
  const a = ((await h.send(1, { ...P1, name: 'Một' })).json() as NhapSaveResponse).nhap
  h.tick(1000)
  const b = ((await h.send(1, { ...P1, name: 'Hai' })).json() as NhapSaveResponse).nhap
  const res = await h.call('GET', '/api/admin/canvas/nhap')
  assert.equal(res.statusCode, 200)
  assert.deepEqual((res.json() as NhapListResponse).items.map((i) => [i.id, i.ten]), [[b, 'Hai'], [a, 'Một']])
  assert.ok((res.json() as NhapListResponse).items[0].capNhat)
})

test('only quan-tri-quy-trinh may use the routes', async (t) => {
  const h = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } as AuthUser })
  const id = randomUUID()
  for (const [method, url] of [['POST', '/api/admin/canvas/nhap'], ['GET', '/api/admin/canvas/nhap'], ['GET', `/api/admin/canvas/nhap/${id}`], ['DELETE', `/api/admin/canvas/nhap/${id}`]] as ['GET' | 'POST' | 'DELETE', string][]) {
    const res = await h.call(method, url, method === 'POST' ? { phan: 1, noiDung: P1 } : undefined)
    assert.equal(res.statusCode, 403, url)
    assert.equal((res.json() as { message: string }).message, 'Chỉ quản trị quy trình được dùng chức năng này')
  }
})

test('GET :id returns the notes of all parts in order; DELETE removes the draft', async (t) => {
  const { repairPart } = await import('../../builder/proposal-repair.ts')
  const h = await harness(t, { repairPart: (part: ProposalPart, ...rest: [unknown, Parameters<RepairFn>[2]]) => (part === 2 ? null : repairPart(part, ...rest)) })
  const { id } = await whole(h)
  const body = (await h.call('GET', `/api/admin/canvas/nhap/${id}`)).json() as NhapDetailResponse
  assert.equal(body.spec.name, 'Đề nghị mua')
  assert.ok(body.notes.some((n) => n.code === 'part_failed' && n.params.part === 2))
  const steps = body.notes.map((n) => n.step)
  assert.deepEqual(steps, [...steps].sort((x, y) => x - y))
  assert.deepEqual(body.aiCriteria, ['Có nêu lý do'])
  assert.deepEqual(body.ghi, [])
  assert.deepEqual((await h.call('DELETE', `/api/admin/canvas/nhap/${id}`)).json(), { ok: true })
  assert.equal(h.rows.length, 0)
})

test('the repair gets the process description: part 1 from the sent part, later parts from the draft', async (t) => {
  const { repairPart } = await import('../../builder/proposal-repair.ts')
  const seen: [ProposalPart, string | undefined][] = []
  const h = await harness(t, { repairPart: (part: ProposalPart, args: unknown, opts: Parameters<RepairFn>[2]) => { seen.push([part, opts.description]); return repairPart(part, args, opts) } })
  const first = (await h.send(1, { ...P1, description: 'Xin tạm ứng mua vật tư' })).json() as NhapSaveResponse
  await h.send(2, P2, first.nhap)
  await h.send(3, P3, first.nhap)
  assert.deepEqual(seen, [[1, 'Xin tạm ứng mua vật tư'], [2, 'Xin tạm ứng mua vật tư'], [3, 'Xin tạm ứng mua vật tư']])
})
