// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Test harness for the MCP door: the real app with the door on, a fake gateway, fake token checks and a listening port,
// so a test speaks JSON-RPC to it the way a client does.
import { buildApp } from '../../index.ts'
import { HttpError } from '../../errors.ts'

export async function harness(t, { tools = [], gw, user = {}, mcpEnabled = true, tokenFor, now, azpOf } = {}) {
  const seen = []
  const verified = []
  const rows = () => seen.filter((s) => s[2] === '/data/rpc/tro_ly_ghi').map((s) => s[3].p)
  const fakeGw = async (token, path, opts = {}) => {
    seen.push([token, opts.method ?? 'GET', path, opts.body])
    if (path === '/data/rpc/tro_ly_ghi' || path.startsWith('/data/tro_ly_nhat_ky?at=lt.')) return null
    if (gw) return gw(token, path, opts)
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw: fakeGw, bffToken: async () => 'service', mcpEnabled, mcpTools: tools, ...(now && { now }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyMcp: async (header) => {
      const m = /^Bearer mcp-(.+)$/.exec(header ?? '')
      if (!m) throw Object.assign(new HttpError(401, 'x'), { sent: Boolean(header) })
      return { sub: m[1], username: m[1], exp: 9e9 }
    },
    tokenFor: tokenFor ?? (async (sub) => ({ access_token: `web-${sub}`, expires_in: 300 })),
    verifyUser: async (header) => {
      verified.push(header)
      const m = /^Bearer web-(.+)$/.exec(header ?? '')
      if (!m) throw new HttpError(401, 'Chưa đăng nhập')
      const azp = azpOf?.(header.slice(7))
      return { username: m[1], name: 'Long', roles: ['nhan-vien'], token: `web-${m[1]}`, id: m[1], ...(azp && { azp }), ...user }
    } })
  t.after(() => app.close())
  await app.listen({ port: 0, host: '127.0.0.1' })
  const url = `http://127.0.0.1:${app.server.address().port}`
  let id = 0
  const rpc = async (method, params = {}, { token = 'u1', headers = {} } = {}) => {
    const res = await fetch(`${url}/mcp`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token && { authorization: `Bearer mcp-${token}` }), ...headers } })
    const text = await res.text()
    const data = text.split('\n').filter((l) => l.startsWith('data:')).pop()
    return { status: res.status, headers: res.headers, json: data ? JSON.parse(data.slice(5)) : text.startsWith('{') ? JSON.parse(text) : null }
  }
  const call = (name, args = {}, o) => rpc('tools/call', { name, arguments: args }, o)
  return { app, url, rpc, call, seen, verified, rows }
}

export const tool = (over = {}) => ({ name: 't', title: 'T', description: 'd', input: { type: 'object', properties: {}, additionalProperties: false }, kind: 'read', for: 'anyone', routes: [],
  run: async () => ({ text: 'ok' }), ...over })
