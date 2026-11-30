// SPDX-License-Identifier: Apache-2.0
// The MCP door through the real app: absent unless enabled, signed-in by an MCP token, tools run as the person, one log row per call.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resourceOf } from '../auth.ts'
import { harness, tool } from './helper.ts'
import type { OAuthProtectedResourceResponse, ToolKind, ToolResult } from '../types.ts'

const PUBLIC = process.env.PUBLIC_URL ?? 'http://localhost:9080'

test('the door is absent unless enabled', async (t) => {
  const { url } = await harness(t, { mcpEnabled: false })
  const post = await fetch(`${url}/mcp`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })
  assert.equal(post.status, 404)
  assert.equal((await fetch(`${url}/.well-known/oauth-protected-resource`)).status, 404)
  assert.equal((await fetch(`${url}/.well-known/oauth-protected-resource/mcp`)).status, 404)
})

test('metadata names the resource and the realm', async (t) => {
  const { url } = await harness(t)
  for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
    const res = await fetch(`${url}${p}`)
    assert.equal(res.status, 200)
    const m = await res.json() as OAuthProtectedResourceResponse
    assert.equal(m.resource, resourceOf())
    assert.deepEqual(m.authorization_servers, [`${PUBLIC}/auth/realms/placetflow`])
    for (const s of ['openid', 'profile', 'offline_access']) assert.ok(m.scopes_supported.includes(s), s)
  }
})

test('no token: 401 with the challenge', async (t) => {
  const { rpc } = await harness(t)
  const res = await rpc('tools/list', {}, { token: null })
  assert.equal(res.status, 401)
  assert.equal(res.headers.get('www-authenticate'), `Bearer resource_metadata="${PUBLIC}/.well-known/oauth-protected-resource/mcp"`)
})

test('a refused token: 401 with error="invalid_token"', async (t) => {
  const { rpc } = await harness(t)
  const res = await rpc('tools/list', {}, { token: null, headers: { authorization: 'Bearer nonsense' } })
  assert.equal(res.status, 401)
  assert.match(res.headers.get('www-authenticate')!, /error="invalid_token"/)
})

test('tools/list returns each tool with its four annotations', async (t) => {
  const kinds: ToolKind[] = ['read', 'prepare', 'draft', 'confirm']
  const { rpc } = await harness(t, { tools: kinds.map((kind) => tool({ name: kind, kind })) })
  const { tools } = (await rpc('tools/list')).json.result
  const want: Record<string, [boolean, boolean]> = { read: [true, false], prepare: [true, false], draft: [false, false], confirm: [false, true] }
  assert.equal(tools.length, 4)
  for (const x of tools) {
    assert.equal(x.annotations.readOnlyHint, want[x.name][0], x.name)
    assert.equal(x.annotations.destructiveHint, want[x.name][1], x.name)
    assert.equal(x.annotations.openWorldHint, false, x.name)
    assert.equal(typeof x.annotations.idempotentHint, 'boolean', x.name)
  }
})

test('a tool runs as the person and its routes see the exchanged token', async (t) => {
  const { call, verified } = await harness(t, { tools: [tool({ name: 'me', routes: [['GET', '/api/me']], run: async (_a, c) => ({ text: JSON.stringify((await c.get('/api/me')).body) }) })] })
  const res = await call('me')
  assert.equal(res.json.result.content[0].text, JSON.stringify({ username: 'u1', roles: ['nhan-vien'] }))
  assert.ok(verified.includes('Bearer web-u1'))
})

test('each call writes one log row with channel mcp and no arguments', async (t) => {
  const { call, rows, seen } = await harness(t, { tools: [tool({ name: 'hom_nay' })] })
  await call('hom_nay')
  assert.equal(rows().length, 1)
  const r = rows()[0]
  assert.deepEqual([r.kenh, r.kenh_ten, r.lenh, r.cach, r.ket_qua, r.cau_hoi, r.username], ['mcp', '', 'hom_nay', 'luat', 'tra-loi', 'hom_nay', 'u1'])
  assert.equal(seen.find((s) => s[2] === '/data/rpc/tro_ly_ghi')![0], 'service')
})

test('a log the tool supplies replaces the defaults', async (t) => {
  const { call, rows } = await harness(t, { tools: [tool({ run: async () => ({ text: 'x', log: { cau: 't 12', ket: 'đã duyệt 3' } }) })] })
  await call('t')
  assert.deepEqual([rows()[0].cau_hoi, rows()[0].tra_loi], ['t 12', 'đã duyệt 3'])
})

test('a failed exchange is a tool error, not a 500', async (t) => {
  const { call, rows } = await harness(t, { tools: [tool()], tokenFor: async () => { throw new Error('down') } })
  const res = await call('t')
  assert.equal(res.json.result.isError, true)
  assert.equal(res.json.result.content[0].text, 'Chưa xác nhận được tài khoản của bạn, hãy kết nối lại.')
  assert.equal(rows()[0].ket_qua, 'loi')
})

test('a tool that throws is a tool error with a plain message', async (t) => {
  const { call, rows } = await harness(t, { tools: [tool({ run: async () => { throw new Error('boom secret') } })] })
  const res = await call('t')
  assert.equal(res.json.result.isError, true)
  assert.equal(res.json.result.content[0].text, 'Chưa làm được việc này, hãy thử lại.')
  assert.equal(rows()[0].tra_loi, 'lỗi')
})

test('the log row never holds the result text or an argument', async (t) => {
  const { call, rows } = await harness(t, { tools: [tool({ input: { type: 'object', properties: { x: { type: 'string' } } }, run: async () => ({ text: 'SECRET-RESULT' }) })] })
  await call('t', { x: 'SECRET-ARG' })
  assert.doesNotMatch(JSON.stringify(rows()), /SECRET/)
})

test('arguments that break the tool\'s schema are refused before the tool runs', async (t) => {
  let ran = 0
  const { call } = await harness(t, { tools: [tool({ input: { type: 'object', properties: { n: { type: 'integer' } }, required: ['n'] }, run: async () => (ran++, { text: 'x' }) })] })
  const res = await call('t', { n: 'x' })
  assert.ok(res.json.result?.isError || res.json.error, JSON.stringify(res.json))
  assert.equal(ran, 0)
})

test('a result longer than 8000 characters is cut', async (t) => {
  const { call } = await harness(t, { tools: [tool({ run: async () => ({ text: 'a'.repeat(50_000) }) })] })
  const text = (await call('t')).json.result.content[0].text
  assert.ok(text.length <= 8000)
  assert.ok(text.endsWith('(đã cắt bớt)'))
})

test('the 61st call in a minute is refused and logged as gioi-han', async (t) => {
  const { call, rows } = await harness(t, { tools: [tool()] })
  for (let i = 0; i < 60; i++) assert.equal((await call('t')).status, 200, `call ${i + 1}`)
  assert.equal((await call('t', {}, { token: 'u2' })).status, 200, 'another person is not limited')
  assert.equal((await call('t')).status, 429)
  const last = rows().at(-1)!
  assert.deepEqual([last.ket_qua, last.lenh, last.username], ['gioi-han', 't', 'u1'])
})

test('initialize answers protocol versions 2025-06-18 and 2025-11-25', async (t) => {
  const { rpc } = await harness(t)
  for (const protocolVersion of ['2025-06-18', '2025-11-25']) {
    const res = await rpc('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'test', version: '1' } }, { headers: { 'mcp-protocol-version': protocolVersion } })
    assert.equal(res.json.result.protocolVersion, protocolVersion)
    assert.equal(res.json.result.serverInfo.name, 'placetflow')
    assert.match(res.json.result.instructions, /hom_nay/)
  }
})

test('a tool returning no text gives a plain message, not an internal error', async (t) => {
  const { call } = await harness(t, { tools: [tool({ run: async () => ({}) as ToolResult })] })
  const text = (await call('t')).json.result.content[0].text
  assert.doesNotMatch(text, /Cannot read|undefined|TypeError/)
})

test('a tool returning undefined gives the plain failure text', async (t) => {
  const { call } = await harness(t, { tools: [tool({ run: async () => undefined as unknown as ToolResult })] })
  assert.doesNotMatch((await call('t')).json.result.content[0].text, /Cannot read|undefined|TypeError/)
})
