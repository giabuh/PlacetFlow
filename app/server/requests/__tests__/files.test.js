// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.js'

const UUID = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f'

async function fixture(t) {
  const state = { reads: [], stored: [] }
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ username: 'sv1', name: 'An', roles: ['sinh-vien'], token: 'user' }),
    bffToken: async () => 'service',
    gw: async () => assert.fail('no gateway call'),
    putFile: async (key) => { state.stored.push(key) },
    getFile: async (key) => { state.reads.push(key); return new Response('%PDF-test', { headers: { 'Content-Type': 'application/pdf' } }) },
  })
  t.after(() => app.close())
  const get = (url) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer x' } })
  return { app, state, get }
}

test('a file is served only by the key POST /api/files hands out', async (t) => {
  const { state, get } = await fixture(t)
  const ok = await get(`/api/files/${UUID}/don.pdf`)
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(state.reads, [`${UUID}/don.pdf`])

  // Reported 06/11: "." as the id reached certificates under documents/ and listed buckets.
  for (const url of ['/api/files/./documents%2Fabc.pdf', '/api/files/./', '/api/files/%2E%2E/%2E%2E', '/api/files/documents/abc.pdf',
    `/api/files/${UUID}/..`, `/api/files/${UUID}/a%2Fb.pdf`, '/api/files/not-a-uuid/don.pdf']) {
    // inject may normalise "/../" to the SPA page before routing; either way storage is never asked.
    assert.notEqual((await get(url)).body, '%PDF-test', url)
  }
  assert.equal((await get('/api/files/./documents%2Fabc.pdf')).statusCode, 404)
  assert.equal(state.reads.length, 1)
})

test('an upload named only with dots still gets a key that can be downloaded', async (t) => {
  const { app, state } = await fixture(t)
  for (const name of ['..', '', '%2E%2E']) {
    const res = await app.inject({ method: 'POST', url: '/api/files', payload: Buffer.from('x'),
      headers: { authorization: 'Bearer x', 'content-type': 'application/pdf', 'x-file-name': name } })
    assert.equal(res.statusCode, 200, name)
    assert.match(res.json().key, /^[0-9a-f-]{36}\/tep$/, name)
  }
  assert.equal(state.stored.length, 3)
})
