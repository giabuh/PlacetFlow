// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { publicOrg, servesSample } from '../public.ts'

const config = { orgName: 'CÔNG TY A', phone: '0236 3841 000', terms: { hoSo: 'hồ sơ' }, printNationalHeader: true }

test('publicOrg names the running sample only on a demo deployment', () => {
  assert.deepEqual(publicOrg(config, { demoData: true, demoOrg: 'doanh-nghiep' }), { orgName: 'CÔNG TY A', phone: '0236 3841 000', terms: { hoSo: 'hồ sơ' }, mau: 'doanh-nghiep' })
  assert.equal(publicOrg(config, { demoData: true, demoOrg: 'truong' }).mau, 'truong')
  assert.equal(publicOrg(config, { demoData: false, demoOrg: 'doanh-nghiep' }).mau, null)
})

test('GET /public/to-chuc answers without a token and leaks no other setting', async (t) => {
  const { buildApp } = await import('../../index.ts')
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', gw: async () => [{ ten_to_chuc: 'TRƯỜNG B', thuat_ngu: {}, in_quoc_hieu: false }] as never })
  t.after(() => app.close())
  const res = await app.inject({ method: 'GET', url: '/public/to-chuc' })
  assert.equal(res.statusCode, 200)
  const body = res.json()
  assert.deepEqual(Object.keys(body).sort(), ['mau', 'orgName', 'phone', 'terms'])
  assert.equal(typeof body.orgName, 'string')
  assert.equal(typeof body.terms.hoSo, 'string')
})

test('GET /public/to-chuc still answers when the settings read fails', async (t) => {
  const { buildApp } = await import('../../index.ts')
  const app = await buildApp({ logger: false, bffToken: async () => { throw new Error('down') }, gw: async () => { throw new Error('down') } })
  t.after(() => app.close())
  const res = await app.inject({ method: 'GET', url: '/public/to-chuc' })
  assert.equal(res.statusCode, 200)
  assert.equal(typeof res.json().terms.hoSo, 'string')
})

test('servesSample hides only the landing sample file, and only without demo data', () => {
  assert.equal(servesSample('/landing/mau.json', true), true)
  assert.equal(servesSample('/landing/mau.json', false), false)
  assert.equal(servesSample('/landing/anh-tong-quan.png', false), true)
  assert.equal(servesSample('/api/config', false), true)
})
