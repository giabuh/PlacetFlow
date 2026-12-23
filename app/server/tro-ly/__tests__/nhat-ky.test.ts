// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createNhatKy, thongKe, KEEP_DAYS, KENH } from '../nhat-ky.ts'
import type { GwOptions } from '../../infra/platform.ts'

const DAY = 86_400_000

function fakeGw() {
  const calls: Array<{ token: string; path: string; method: string; body: unknown }> = []
  const gw = async (token: string, path: string, opts: GwOptions & { fail?: boolean } = {}) => {
    calls.push({ token, path, method: opts.method ?? 'GET', body: opts.body })
    if (opts.fail) throw new Error('down')
    if (path === '/data/rpc/tro_ly_xem_duoc') return token === 'leader'
    if (path.startsWith('/data/tro_ly_nhat_ky_xem')) return [{ id: 1 }]
    return null
  }
  return { gw, calls }
}

test('a row is written through the SQL function with the service token, and old rows are deleted once a day', async () => {
  const { gw, calls } = fakeGw()
  let t = Date.parse('2026-11-09T00:00:00Z')
  const nk = createNhatKy({ gw, bffToken: async () => 'svc', now: () => t })
  const row = { username: 'nv.mkt', roles: ['nhan-vien'], kenh: 'web', cau_hoi: 'x', cach: 'ai', ket_qua: 'tra-loi' }
  await nk.ghi(row)
  await nk.ghi(row)
  assert.deepEqual(calls.map((c) => [c.token, c.method, c.path.split('?')[0]]), [
    ['svc', 'POST', '/data/rpc/tro_ly_ghi'],
    ['svc', 'DELETE', '/data/tro_ly_nhat_ky'],
    ['svc', 'POST', '/data/rpc/tro_ly_ghi'],
  ])
  assert.deepEqual(calls[0].body, { p: row })
  assert.equal(calls[1].path, `/data/tro_ly_nhat_ky?at=lt.${new Date(t - KEEP_DAYS * DAY).toISOString()}`)
  t += DAY + 1
  await nk.ghi(row)
  assert.equal(calls.at(-1)!.method, 'DELETE', 'the next day deletes again')
})

test('the row names the person as the staff list does; a chat account linked to nobody stays without a name', async () => {
  const { gw, calls } = fakeGw()
  const nk = createNhatKy({ gw, bffToken: async () => 'svc', recordName: async () => 'Hoàng Thu Hà' })
  const row = { username: 'tp.mkt', ho_ten: 'Đỗ Minh Quân', roles: [], kenh: 'web', cau_hoi: 'x', cach: 'ai', ket_qua: 'tra-loi' }
  await nk.ghi(row)
  await nk.ghi({ ...row, ho_ten: '' })
  assert.deepEqual(calls.filter((c) => c.path === '/data/rpc/tro_ly_ghi').map((c) => (c.body as { p: { ho_ten: string } }).p.ho_ten), ['Hoàng Thu Hà', ''])
})

test('a failed write is logged, never thrown: the answer still reaches the person', async () => {
  const warned: Array<string | undefined> = []
  const nk = createNhatKy({ gw: async () => { throw Object.assign(new Error('down'), { detail: 'x' }) }, bffToken: async () => 'svc',
    log: { warn: (o: unknown, m?: string) => warned.push(m) } })
  await nk.ghi({ username: 'a' })
  assert.deepEqual(warned, ['tro ly: log row not written'])
})

test('a failed prune is reported as such: the row itself was written', async () => {
  const warned: Array<string | undefined> = []
  const calls: Array<string | undefined> = []
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    calls.push(opts.method)
    if (opts.method === 'DELETE') throw new Error('down')
    return null
  }
  const nk = createNhatKy({ gw, bffToken: async () => 'svc', log: { warn: (o: unknown, m?: string) => warned.push(m) } })
  await nk.ghi({ username: 'a' })
  assert.deepEqual(calls, ['POST', 'DELETE'])
  assert.deepEqual(warned, ['tro ly: old log rows not deleted'])
})

test('the week reads the command too, so help can be left out of the figures', async () => {
  const { gw, calls } = fakeGw()
  await createNhatKy({ gw, bffToken: async () => 'svc' }).tuan({ token: 'leader' })
  assert.equal(new URL(`http://x${calls[0].path}`).searchParams.get('select'), 'lenh,cach,ket_qua,ms')
})

test("the week's figures leave MCP rows out", async () => {
  const { gw, calls } = fakeGw()
  await createNhatKy({ gw, bffToken: async () => 'svc' }).tuan({ token: 'leader' })
  assert.equal(new URL(`http://x${calls[0].path}`).searchParams.get('kenh'), 'neq.mcp')
})

test('mcp is a channel the log route filters by', () => assert.ok(KENH.includes('mcp')))

test('reading uses the reader own token and only known filters', async () => {
  const { gw, calls } = fakeGw()
  const nk = createNhatKy({ gw, bffToken: async () => 'svc' })
  await nk.doc({ token: 'leader' }, { donVi: 'mkt', kenh: 'web', ketQua: 'khong-du' })
  const url = new URL(`http://x${calls[0].path}`)
  assert.equal(calls[0].token, 'leader')
  assert.equal(url.pathname, '/data/tro_ly_nhat_ky_xem')
  assert.equal(url.searchParams.get('don_vi'), 'cs.{mkt}')
  assert.equal(url.searchParams.get('kenh'), 'eq.web')
  assert.equal(url.searchParams.get('ket_qua'), 'eq.khong-du')
  assert.equal(url.searchParams.get('order'), 'at.desc,id.desc')
  assert.equal(await nk.xemDuoc({ token: 'leader' }), true)
  assert.equal(await nk.xemDuoc({ token: 'staff' }), false)
})

test('the week figures', () => {
  assert.deepEqual(thongKe([]), { tong: 0, theoLuat: null, trungViMs: null, p95Ms: null, chuaTraLoi: 0 })
  const rows = [
    { lenh: 'han-muc', cach: 'luat', ket_qua: 'tra-loi', ms: 10 }, { cach: 'ai', ket_qua: 'tra-loi', ms: 1000 },
    { cach: 'ai', ket_qua: 'khong-du', ms: 2000 }, { cach: 'ai', ket_qua: 'gioi-han', ms: 1 },
    { cach: 'dung-san', ket_qua: 'tra-loi', ms: 3000 },
    { lenh: 'tro-giup', cach: 'luat', ket_qua: 'tra-loi', ms: 0 },
  ]
  // Rule share and times count only questions that got an answer (tra-loi or khong-du), not refusals and not help requests.
  assert.deepEqual(thongKe(rows), { tong: 6, theoLuat: 25, trungViMs: 1500, p95Ms: 3000, chuaTraLoi: 1 })
})
