// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROUTES, knownRoute, parseRoute, routeOf } from '../router.ts'

test('parseRoute reads the name, path params and query', () => {
  assert.deepEqual(parseRoute('#/viec?quy-trinh=duyet-to-trinh&ai=hop-le'), { name: 'tasks', params: {}, query: { 'quy-trinh': 'duyet-to-trinh', ai: 'hop-le' } })
  assert.deepEqual(parseRoute('#/viec/abc%2F1'), { name: 'task', params: { id: 'abc/1' }, query: {} })
  assert.deepEqual(parseRoute('#/de-nghi/pi-1'), { name: 'track', params: { id: 'pi-1' }, query: {} })
})

test('making a register and importing into one are not taken for a register or a row', () => {
  assert.equal(parseRoute('#/so-du-lieu/tao').name, 'registerNew')
  assert.equal(parseRoute('#/so-du-lieu/s1/nhap').name, 'registerImport')
  assert.deepEqual(parseRoute('#/so-du-lieu/s1/dong/r1'), { name: 'registerRow', params: { id: 's1', row: 'r1' }, query: {} })
})

test('parseRoute falls back to home', () => {
  assert.deepEqual(parseRoute(''), { name: 'home', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/'), { name: 'home', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/khong-co'), { name: 'home', params: {}, query: {} })
})

test('routeOf builds the hash and encodes params', () => {
  assert.equal(routeOf('task', { id: 'abc/1' }), '#/viec/abc%2F1')
  assert.equal(routeOf('tasks', {}, { 'quy-trinh': 'x', ai: '' }), '#/viec?quy-trinh=x')
})

test('routeOf and parseRoute round-trip', () => {
  for (const h of ['#/tong-quan', '#/quy-trinh/duyet-de-cuong', '#/viec?ai=can-luu-y']) assert.equal(routeOf(...Object.values(parseRoute(h)) as Parameters<typeof routeOf>), h)
})

test('every route round-trips through its own path', () => {
  for (const [name, path] of Object.entries(ROUTES)) {
    const params = Object.fromEntries([...path.matchAll(/:(\w+)/g)].map((m) => [m[1], 'a b/ê']))
    assert.deepEqual(parseRoute(routeOf(name, params)), { name, params, query: {} }, name)
  }
})

test('parseRoute treats a malformed or unusable hash as home', () => {
  const home = { name: 'home', params: {}, query: {} }
  assert.deepEqual(parseRoute('#/viec/%E0%A4%A'), home)
  assert.deepEqual(parseRoute('#/viec/a/b'), home)
  assert.deepEqual(parseRoute(undefined), home)
  assert.deepEqual(parseRoute('#/khong-co?ai=hop-le'), home)
})

test('parseRoute ignores a trailing slash', () => {
  assert.deepEqual(parseRoute('#/viec/'), { name: 'tasks', params: {}, query: {} })
})

test('routeOf refuses an unknown route or a missing param', () => {
  assert.throws(() => routeOf('khong-co'), /route/)
  assert.throws(() => routeOf('task'), /id/)
  assert.throws(() => routeOf('task', { id: '' }), /id/)
})

test('knownRoute tells a page of the app from an address that leads nowhere', () => {
  for (const h of ['', '#', '#/', '#/tong-quan', '#/viec?ai=hop-le', '#/viec/', '#/de-nghi/pi-1', undefined]) assert.equal(knownRoute(h), true, String(h))
  for (const h of ['#/khong-co', '#/khong-co?ai=hop-le', '#/viec/a/b', '#/viec/%E0%A4%A', '#/tong-quan/x']) assert.equal(knownRoute(h), false, h)
})

test('the old form addresses are aliases of the canvas, and links are built to the canvas', () => {
  assert.deepEqual(parseRoute('#/thiet-ke'), { name: 'canvas', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/thiet-ke/de-nghi-mua-sam'), { name: 'canvasOpen', params: { key: 'de-nghi-mua-sam' }, query: {} })
  assert.equal(routeOf('canvasOpen', { key: 'a' }), '#/khung-ve/a')
  assert.equal(knownRoute('#/thiet-ke/a'), true)
})

test('the canvas routes', () => {
  assert.deepEqual(parseRoute('#/khung-ve'), { name: 'canvas', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/khung-ve/de-nghi-mua-sam'), { name: 'canvasOpen', params: { key: 'de-nghi-mua-sam' }, query: {} })
  assert.equal(routeOf('canvasOpen', { key: 'a' }), '#/khung-ve/a')
})

test('the user administration page lives at #/nguoi-dung', () => {
  assert.deepEqual(parseRoute('#/nguoi-dung'), { name: 'users', params: {}, query: {} })
  assert.equal(routeOf('users'), '#/nguoi-dung')
})

test('units and roles pages', () => {
  assert.deepEqual(parseRoute('#/don-vi'), { name: 'units', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/vai-tro'), { name: 'roles', params: {}, query: {} })
  assert.equal(routeOf('units'), '#/don-vi')
  assert.equal(routeOf('roles'), '#/vai-tro')
})

test('the system status page lives at #/he-thong', () => {
  assert.deepEqual(parseRoute('#/he-thong'), { name: 'system', params: {}, query: {} })
  assert.equal(routeOf('system'), '#/he-thong')
})

test('Trang chính lives at #/, and #/ung-dung falls back to home', () => {
  assert.deepEqual(parseRoute('#/'), { name: 'home', params: {}, query: {} })
  assert.deepEqual(parseRoute('#/ung-dung'), { name: 'home', params: {}, query: {} })
  assert.equal(routeOf('home'), '#/')
})

test('the operations board lives at #/van-hanh', () => {
  assert.deepEqual(parseRoute('#/van-hanh?quy-trinh=duyet-to-trinh'), { name: 'operations', params: {}, query: { 'quy-trinh': 'duyet-to-trinh' } })
  assert.equal(routeOf('operations', {}, { 'quy-trinh': 'xac-nhan-sinh-vien' }), '#/van-hanh?quy-trinh=xac-nhan-sinh-vien')
})

test('the kiosk and the counter have their own addresses', () => {
  assert.equal(routeOf('laySo', { ma: 'ho-tich' }), '#/lay-so/ho-tich')
  assert.deepEqual(parseRoute('#/lay-so/ho-tich'), { name: 'laySo', params: { ma: 'ho-tich' }, query: {} })
  assert.equal(routeOf('hangCho'), '#/hang-cho')
})

test('an application, one of its pages and one of its cases have their own address', () => {
  assert.equal(routeOf('app', { key: 'nhap-kho' }), '#/ung-dung/nhap-kho')
  assert.deepEqual(parseRoute('#/ung-dung/nhap-kho/bao-cao?hoSo=pi-1'), { name: 'appPage', params: { key: 'nhap-kho', page: 'bao-cao' }, query: { hoSo: 'pi-1' } })
  assert.deepEqual(parseRoute('#/ung-dung/nhap-kho/ho-so/pi-1'), { name: 'appCase', params: { key: 'nhap-kho', id: 'pi-1' }, query: {} })
  assert.equal(knownRoute('#/ung-dung/nhap-kho/ho-so/pi-1/x'), false)
})
