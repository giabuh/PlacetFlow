// SPDX-License-Identifier: Apache-2.0
// Test harness for the MCP door: the real app with the door on, a fake gateway, fake token checks and a listening port,
// so a test speaks JSON-RPC to it the way a client does.
import type { AddressInfo } from 'node:net'
import type { TestContext } from 'node:test'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import type { McpTool } from '../types.ts'

type HarnessOptions = {
  tools?: McpTool[]
  gw?: (token: string, path: string, opts?: { method?: string; body?: unknown }) => Promise<unknown>
  user?: Partial<AuthUser>
  mcpEnabled?: boolean
  tokenFor?: (sub: string) => Promise<{ access_token: string; expires_in: number }>
  now?: () => number
  azpOf?: (token: string) => string | undefined
}

type RpcResultBody = {
  tools: Array<{ name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean; idempotentHint: boolean } }>
  content: Array<{ type: string; text: string }>
  isError?: boolean
  protocolVersion?: string
  serverInfo: { name: string; version: string }
  instructions: string
}

type RpcReply = {
  status: number
  headers: Headers
  json: { result: RpcResultBody; error?: unknown }
}

export async function harness(t: TestContext, { tools = [], gw, user = {}, mcpEnabled = true, tokenFor, now, azpOf }: HarnessOptions = {}) {
  const seen: Array<[string, string, string, unknown]> = []
  const verified: Array<string | undefined> = []
  const rows = () => seen.filter((s) => s[2] === '/data/rpc/tro_ly_ghi').map((s) => (s[3] as { p: Record<string, unknown> }).p)
  const fakeGw = async (token: string, path: string, opts: { method?: string; body?: unknown } = {}) => {
    seen.push([token, opts.method ?? 'GET', path, opts.body])
    if (path === '/data/rpc/tro_ly_ghi' || path.startsWith('/data/tro_ly_nhat_ky?at=lt.')) return null
    if (gw) return gw(token, path, opts)
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw: fakeGw, bffToken: async () => 'service', mcpEnabled, mcpTools: tools, ...(now && { now }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyMcp: async (header: string | undefined) => {
      const m = /^Bearer mcp-(.+)$/.exec(header ?? '')
      if (!m) throw Object.assign(new HttpError(401, 'x'), { sent: Boolean(header) })
      return { sub: m[1], username: m[1], exp: 9e9 }
    },
    tokenFor: tokenFor ?? (async (sub: string) => ({ access_token: `web-${sub}`, expires_in: 300 })),
    verifyUser: async (header: string | undefined) => {
      verified.push(header)
      const m = /^Bearer web-(.+)$/.exec(header ?? '')
      if (!m) throw new HttpError(401, 'Chưa đăng nhập')
      const azp = azpOf?.(header!.slice(7))
      return { username: m[1], name: 'Long', roles: ['nhan-vien'], token: `web-${m[1]}`, id: m[1], ...(azp && { azp }), ...user } as AuthUser
    } } as unknown as AppDeps)
  t.after(() => app.close())
  await app.listen({ port: 0, host: '127.0.0.1' })
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`
  let id = 0
  const rpc = async (method: string, params: Record<string, unknown> = {}, { token = 'u1', headers = {} }: { token?: string | null; headers?: Record<string, string> } = {}): Promise<RpcReply> => {
    const res = await fetch(`${url}/mcp`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token && { authorization: `Bearer mcp-${token}` }), ...headers } })
    const text = await res.text()
    const data = text.split('\n').filter((l) => l.startsWith('data:')).pop()
    return { status: res.status, headers: res.headers, json: data ? JSON.parse(data.slice(5)) : text.startsWith('{') ? JSON.parse(text) : null }
  }
  const call = (name: string, args: Record<string, unknown> = {}, o?: { token?: string | null; headers?: Record<string, string> }) => rpc('tools/call', { name, arguments: args }, o)
  return { app, url, rpc, call, seen, verified, rows }
}

export const tool = (over: Partial<McpTool> = {}): McpTool => ({ name: 't', title: 'T', description: 'd', input: { type: 'object', properties: {}, additionalProperties: false }, kind: 'read', for: 'anyone', routes: [],
  run: async () => ({ text: 'ok' }), ...over })
