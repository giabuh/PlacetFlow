// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhoPhieu, phieuDaNho, quenMaXem, quenPhieu } from '../phieu-nho.ts'

const kho = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) }, clear: () => m.clear(), key: () => null, get length() { return m.size } } as Storage }
const SANG = Date.parse('2026-12-07T01:00:00.000Z'), HOM_SAU = Date.parse('2026-12-07T17:30:00.000Z') // 00:30 on the 8th in Vietnam

test('the phone remembers its own number of today, by service', () => {
  const k = kho()
  nhoPhieu(k, 'ho-tich', 'tok-1', SANG)
  nhoPhieu(k, 'tu-phap', 'tok-2', SANG)
  assert.equal(phieuDaNho(k, 'ho-tich', SANG), 'tok-1')
  assert.equal(phieuDaNho(k, 'tu-phap', SANG), 'tok-2')
  assert.equal(phieuDaNho(k, 'khac', SANG), null)
  assert.equal(phieuDaNho(k, 'ho-tich', HOM_SAU), null, 'a number does not carry to the next day')
  quenPhieu(k, 'ho-tich')
  assert.equal(phieuDaNho(k, 'ho-tich', SANG), null)
  assert.equal(phieuDaNho(k, 'tu-phap', SANG), 'tok-2')
})

test('a number the server no longer knows is forgotten under every service', () => {
  const k = kho()
  nhoPhieu(k, 'ho-tich', 'tok-1', SANG)
  nhoPhieu(k, 'tu-phap', 'tok-2', SANG)
  quenMaXem(k, 'tok-1')
  assert.equal(phieuDaNho(k, 'ho-tich', SANG), null)
  assert.equal(phieuDaNho(k, 'tu-phap', SANG), 'tok-2')
  quenMaXem(null, 'tok-2')
})

test('nothing but the status link is kept, and a broken or missing store is harmless', () => {
  const k = kho()
  nhoPhieu(k, 'ho-tich', 'tok-1', SANG)
  assert.deepEqual(JSON.parse(k.getItem('pf-phieu')!), { 'ho-tich': { maXem: 'tok-1', ngay: '2026-12-07' } })
  k.setItem('pf-phieu', 'not json')
  assert.equal(phieuDaNho(k, 'ho-tich', SANG), null)
  nhoPhieu(null, 'ho-tich', 'tok-1', SANG)
  assert.equal(phieuDaNho(null, 'ho-tich', SANG), null)
})
