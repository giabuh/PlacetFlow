// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createNhatKy, thongKe, KEEP_DAYS } from '../nhat-ky.js'

const DAY = 86_400_000

function fakeGw() {
  const calls = []
  const gw = async (token, path, opts = {}) => {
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
  assert.equal(calls.at(-1).method, 'DELETE', 'the next day deletes again')
})

test('a failed write is logged, never thrown: the answer still reaches the person', async () => {
  const warned = []
  const nk = createNhatKy({ gw: async () => { throw Object.assign(new Error('down'), { detail: 'x' }) }, bffToken: async () => 'svc',
    log: { warn: (o, m) => warned.push(m) } })
  await nk.ghi({ username: 'a' })
  assert.deepEqual(warned, ['tro ly: log row not written'])
})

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
    { cach: 'luat', ket_qua: 'tra-loi', ms: 10 }, { cach: 'ai', ket_qua: 'tra-loi', ms: 1000 },
    { cach: 'ai', ket_qua: 'khong-du', ms: 2000 }, { cach: 'ai', ket_qua: 'gioi-han', ms: 1 },
    { cach: 'dung-san', ket_qua: 'tra-loi', ms: 3000 },
  ]
  // Rule share and times count only questions that got an answer (tra-loi or khong-du), not refusals.
  assert.deepEqual(thongKe(rows), { tong: 5, theoLuat: 25, trungViMs: 1500, p95Ms: 3000, chuaTraLoi: 1 })
})
