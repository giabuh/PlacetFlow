// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDonDep } from '../don-dep.ts'

const DAY = 86_400_000
const OLD = '2026-11-01T00:00:00Z'
function make(opts: { rows?: unknown[]; alive?: string[]; defs?: { id: string; key: string }[]; configs?: Record<string, Record<string, string>>; ended?: Record<string, { id: string; endTime?: string }[]>; failFirstClose?: boolean; failXoa?: string[] } = {}) {
  let failNext = Boolean(opts.failFirstClose)
  const calls: { method: string; path: string; body?: unknown }[] = []
  const closed: [number, string][] = []
  let t = Date.parse('2026-12-07T17:10:00Z')                       // 00:10 on 8 December in Vietnam
  const gw = async (_tok: string | null, path: string, o: { method?: string; body?: unknown } = {}) => {
    calls.push({ method: o.method ?? 'GET', path, body: o.body })
    if (path.startsWith('/workflow/runtime/process-instances/') && (o.method ?? 'GET') === 'GET') {
      if ((opts.alive ?? []).some((id) => path.endsWith(id))) return { id: 'x' }
      throw Object.assign(new Error('404'), { detail: 'GET ' + path + ' -> 404' })
    }
    if (path.startsWith('/workflow/repository/process-definitions?')) return { data: opts.defs ?? [] }
    if (path.startsWith('/workflow/history/historic-process-instances?')) return { data: opts.ended?.[new URLSearchParams(path.split('?')[1]).get('processDefinitionId')!] ?? [] }
    if (path === '/data/rpc/xoa_luu_tru' && opts.failXoa?.includes((o.body as { p: { process_instance_id: string } }).p.process_instance_id)) throw new Error('boom')
    return {}
  }
  const job = createDonDep({ gw: gw as never, bffToken: async () => 'svc', now: () => t, log: { error() {}, info() {} } as never,
    soThuTu: { dangMoTruoc: async () => opts.rows ?? [], dong: async (id: number, k: string) => { if (failNext) { failNext = false; throw new Error('boom') } closed.push([id, k]) } } as never,
    registry: { configOf: async (id: string) => opts.configs?.[id] ?? {} } })
  return { job, calls, closed, tick: (ms: number) => { t += ms } }
}

test('numbers of an earlier day are closed: a running case is ended as expired, an ended one is marked served', async () => {
  const m = make({ rows: [{ id: 1, process_instance_id: 'pi-song' }, { id: 2, process_instance_id: 'pi-xong' }, { id: 3, process_instance_id: null }], alive: ['pi-song'] })
  await m.job.tick()
  assert.deepEqual(m.closed, [[1, 'het-gio'], [2, 'xong'], [3, 'het-gio']])
  assert.deepEqual(m.calls.filter((c) => c.method === 'DELETE').map((c) => c.path), ['/workflow/runtime/process-instances/pi-song?deleteReason=het-gio'])
})

test('it runs once a day, after midnight in Vietnam', async () => {
  const m = make({ rows: [{ id: 1, process_instance_id: null }] })
  await m.job.tick(); await m.job.tick()
  assert.equal(m.closed.length, 1)
  m.tick(DAY); await m.job.tick()
  assert.equal(m.closed.length, 2)
})

test('retention deletes ended cases of processes that set a period, and of no other', async () => {
  const m = make({
    defs: [{ id: 'ho-tich:2:a', key: 'ho-tich' }, { id: 'nghi-phep:1:b', key: 'nghi-phep' }],
    configs: { 'ho-tich:2:a': { luuTru: '30' }, 'nghi-phep:1:b': {} },
    ended: { 'ho-tich:2:a': [{ id: 'pi-cu-1', endTime: OLD }, { id: 'pi-cu-2', endTime: OLD }], 'nghi-phep:1:b': [{ id: 'pi-khac', endTime: OLD }] },
  })
  await m.job.tick()
  const history = m.calls.find((c) => c.path.startsWith('/workflow/history/historic-process-instances?'))!
  const q = new URLSearchParams(history.path.split('?')[1])
  assert.equal(q.get('processDefinitionId'), 'ho-tich:2:a')
  assert.equal(q.get('finishedBefore'), '2026-11-07T17:10:00Z', 'no fraction of a second: Flowable 7.1 answers 400 to one')
  assert.deepEqual(m.calls.filter((c) => c.method === 'DELETE').map((c) => c.path), ['/workflow/history/historic-process-instances/pi-cu-1', '/workflow/history/historic-process-instances/pi-cu-2'])
  assert.deepEqual(m.calls.filter((c) => c.path === '/data/rpc/xoa_luu_tru').map((c) => c.body), [{ p: { process_instance_id: 'pi-cu-1' } }, { p: { process_instance_id: 'pi-cu-2' } }])
  assert.ok(!m.calls.some((c) => c.path.includes('pi-khac')))
})

test('per case: the archive row goes first, then the Flowable history; a failed archive step spares that case; a case newer than the cutoff is never deleted', async () => {
  const m = make({
    defs: [{ id: 'ho-tich:2:a', key: 'ho-tich' }],
    configs: { 'ho-tich:2:a': { luuTru: '30' } },
    failXoa: ['pi-loi'],
    ended: { 'ho-tich:2:a': [{ id: 'pi-1', endTime: OLD }, { id: 'pi-loi', endTime: OLD }, { id: 'pi-2', endTime: OLD }, { id: 'pi-moi', endTime: '2026-12-07T00:00:00Z' }, { id: 'pi-khong-ngay' }] },
  })
  await m.job.tick()
  const steps = m.calls.filter((c) => c.path === '/data/rpc/xoa_luu_tru' || c.method === 'DELETE').map((c) => (c.body ? `xoa:${(c.body as { p: { process_instance_id: string } }).p.process_instance_id}` : `del:${c.path.split('/').pop()}`))
  assert.deepEqual(steps, ['xoa:pi-1', 'del:pi-1', 'xoa:pi-loi', 'xoa:pi-2', 'del:pi-2'])
})

test('each case follows its own version: a version without a period is never touched', async () => {
  const m = make({
    defs: [{ id: 'ho-tich:1:a', key: 'ho-tich' }, { id: 'ho-tich:2:b', key: 'ho-tich' }],
    configs: { 'ho-tich:1:a': {}, 'ho-tich:2:b': { luuTru: '30' } },
    ended: { 'ho-tich:1:a': [{ id: 'pi-v1-cu', endTime: OLD }], 'ho-tich:2:b': [{ id: 'pi-v2-cu', endTime: OLD }] },
  })
  await m.job.tick()
  assert.deepEqual(m.calls.filter((c) => c.method === 'DELETE').map((c) => c.path), ['/workflow/history/historic-process-instances/pi-v2-cu'])
  assert.ok(!m.calls.some((c) => c.path.includes('pi-v1-cu')))
})

test('one failing case does not stop the rest', async () => {
  const m = make({ rows: [{ id: 1, process_instance_id: null }, { id: 2, process_instance_id: null }], failFirstClose: true })
  await m.job.tick()
  assert.deepEqual(m.closed, [[2, 'het-gio']])
})
