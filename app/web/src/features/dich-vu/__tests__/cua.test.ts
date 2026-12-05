// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiError } from '../../../core/api-error.ts'
import { cuaCongKhai, cuaDangNhap, goiCongKhai } from '../cua.ts'

// A service whose detail answer carries challenge c1, then c2, ...; the fake solver answers "n:<challenge>" at once.
function gia(traLoi: (path: string, body: unknown, lan: number) => unknown) {
  const goi: { path: string; body: unknown }[] = []
  let chiTiet = 0, gui = 0
  const cua = cuaCongKhai(async (path, body) => {
    goi.push({ path, body })
    if (body === undefined && path === '/dich-vu/ho-tich') return { ma: 'ho-tich', truong: [], thu: { challenge: `c${++chiTiet}`, bits: 4 } }
    return traLoi(path, body, ++gui)
  }, async (challenge) => `n:${challenge}`)
  return { cua, goi, guiDi: () => goi.filter((g) => g.path.endsWith('/phieu')).map((g) => g.body as { values: unknown; thu: { challenge: string; nonce: string } }) }
}

test('taking a number sends the values with the solved challenge of that page', async () => {
  const h = gia(() => ({ so: 'A-001', maXem: 'x'.repeat(22), uuTien: false }))
  await h.cua.chiTiet('ho-tich')
  assert.equal((await h.cua.laySo('ho-tich', { hoTen: 'An' })).so, 'A-001')
  assert.deepEqual(h.guiDi(), [{ values: { hoTen: 'An' }, thu: { challenge: 'c1', nonce: 'n:c1' } }])
})

test('after any refusal the next try carries a new challenge', async () => {
  const h = gia((_p, _b, lan) => { if (lan === 1) throw apiError(400, { code: 'truong:cccd', message: 'Số căn cước cần đủ 12 số' }); return { so: 'A-001', maXem: 'x'.repeat(22), uuTien: false } })
  await h.cua.chiTiet('ho-tich')
  await assert.rejects(h.cua.laySo('ho-tich', { cccd: '1' }), (e: { body?: { code?: string } }) => e.body?.code === 'truong:cccd')
  await h.cua.laySo('ho-tich', { cccd: '079075001234' })
  assert.deepEqual(h.guiDi().map((g) => g.thu.challenge), ['c1', 'c2'])
})

test('an expired challenge is replaced once without a word; a second refusal is shown', async () => {
  const ok = gia((_p, _b, lan) => { if (lan === 1) throw apiError(400, { code: 'thu-lai', message: 'x' }); return { so: 'A-002', maXem: 'y'.repeat(22), uuTien: false } })
  await ok.cua.chiTiet('ho-tich')
  assert.equal((await ok.cua.laySo('ho-tich', {})).so, 'A-002')
  assert.deepEqual(ok.guiDi().map((g) => g.thu.challenge), ['c1', 'c2'])
  const bad = gia(() => { throw apiError(400, { code: 'thu-lai', message: 'x' }) })
  await bad.cua.chiTiet('ho-tich')
  await assert.rejects(bad.cua.laySo('ho-tich', {}), (e: { body?: { code?: string } }) => e.body?.code === 'thu-lai')
  assert.equal(bad.guiDi().length, 2)
})

test('the signed-out caller sends JSON to /public with no Authorization, and turns a refusal into the app error shape', async () => {
  const seen: { url: string; init: RequestInit }[] = []
  const fake = (async (url: string, init: RequestInit = {}) => {
    seen.push({ url, init })
    return url.endsWith('/huy') ? new Response(JSON.stringify({ message: 'Số đã được gọi', code: 'da-goi' }), { status: 409, headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ dichVu: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  const goi = goiCongKhai(fake)
  assert.deepEqual(await goi('/dich-vu'), { dichVu: [] })
  await assert.rejects(goi('/phieu/abc/huy', {}), (e: { status?: number; body?: { code?: string }; message?: string }) => e.status === 409 && e.body?.code === 'da-goi' && e.message === 'Số đã được gọi')
  assert.deepEqual(seen.map((s) => [s.url, s.init.method ?? 'GET']), [['/public/dich-vu', 'GET'], ['/public/phieu/abc/huy', 'POST']])
  assert.ok(!JSON.stringify(seen).toLowerCase().includes('authorization'))
})

test('the signed-in door goes through the app client and never solves anything', async () => {
  const seen: unknown[] = []
  const cua = cuaDangNhap(async <T>(path: string, o?: { method?: string; body?: unknown }) => { seen.push([path, o?.method ?? 'GET', o?.body]); return { so: 'A-003', uuTien: false, daCo: true } as T })
  assert.deepEqual(await cua.laySo('ho-tich', { hoTen: 'An' }), { so: 'A-003', uuTien: false, daCo: true })
  assert.deepEqual(seen, [['/dich-vu/ho-tich/phieu', 'POST', { values: { hoTen: 'An' } }]])
})
