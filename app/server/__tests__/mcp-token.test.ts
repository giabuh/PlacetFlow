// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Through the real app: /api refuses a token issued to the MCP door, and the AI limit counts per person.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../index.ts'

async function harness(t) {
  const gw = async () => { throw new Error('no gateway call expected') }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service',
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header) => { const [, who, azp] = header.split(':'); return { username: who, name: who, roles: ['nhan-vien'], token: 'user', azp } } })
  t.after(() => app.close())
  return (method, url, who, azp = 'placetflow-web', payload) => app.inject({ method, url, headers: { authorization: `Bearer:${who}:${azp}` }, ...(payload && { payload }) })
}

test('/api refuses a token issued to placetflow-mcp', async (t) => {
  const call = await harness(t)
  const res = await call('GET', '/api/me', 'a', 'placetflow-mcp')
  assert.equal(res.statusCode, 403)
  assert.equal(res.json().message, 'Token của cửa MCP không dùng được ở đây')
})

test('/api accepts an exchanged token', async (t) => {
  const call = await harness(t)
  assert.equal((await call('GET', '/api/me', 'a', 'placetflow-bff')).statusCode, 200)
})

test('the AI limit counts per person, not per address', async (t) => {
  const call = await harness(t)
  const draft = (who) => call('POST', '/api/agent/draft', who, 'placetflow-web', {})
  for (let i = 0; i < 10; i++) assert.equal((await draft('a')).statusCode, 400, `call ${i + 1}`)
  assert.equal((await draft('a')).statusCode, 429)
  assert.equal((await draft('b')).statusCode, 400)
})
