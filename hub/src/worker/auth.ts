// SPDX-License-Identifier: Apache-2.0
import type { ExecutionContext } from '@cloudflare/workers-types'
import { HubError, guardWrite } from './http.ts'
import { upsertUser } from './db.ts'
import type { HubEnv, SessionUser, UpsertUserInput } from './types.ts'

const enc = new TextEncoder()
const b64u = (bytes: ArrayBuffer | Uint8Array): string => btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const hmacKey = (env: Pick<HubEnv, 'SESSION_SECRET'>, usage: KeyUsage): Promise<CryptoKey> => crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [usage])

const MAX_AGE = 604800

function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

export async function sessionCookie(env: Pick<HubEnv, 'SESSION_SECRET'>, user: SessionUser, secure = true): Promise<string> {
  const payload = b64u(enc.encode(JSON.stringify({ id: user.id, login: user.login, exp: Date.now() + MAX_AGE * 1000 })))
  const sig = b64u(await crypto.subtle.sign('HMAC', await hmacKey(env, 'sign'), enc.encode(payload)))
  return `hub_s=${payload}.${sig}; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`
}

export async function sessionOf(req: Request, env: Pick<HubEnv, 'SESSION_SECRET'>): Promise<SessionUser | null> {
  try {
    const [payload, sig] = (cookies(req).hub_s ?? '').split('.')
    if (!payload || !sig) return null
    if (!(await crypto.subtle.verify('HMAC', await hmacKey(env, 'verify'), unb64u(sig), enc.encode(payload)))) return null
    const s = JSON.parse(new TextDecoder().decode(unb64u(payload))) as { id: number; login: string; exp: number }
    return s.exp > Date.now() ? { id: s.id, login: s.login } : null
  } catch { return null }
}

export const isMaintainer = (env: Pick<HubEnv, 'HUB_MAINTAINERS'>, id: number | string): boolean =>
  (env.HUB_MAINTAINERS ?? '').split(',').map((s) => s.trim()).filter(Boolean).includes(String(id))

export async function requireUser(req: Request, env: Pick<HubEnv, 'SESSION_SECRET'>): Promise<SessionUser> {
  const s = await sessionOf(req, env)
  if (!s) throw new HubError(401, 'Hãy đăng nhập bằng GitHub')
  return s
}

export async function requireMaintainer(req: Request, env: Pick<HubEnv, 'SESSION_SECRET' | 'HUB_MAINTAINERS'>): Promise<SessionUser> {
  const s = await requireUser(req, env)
  if (!isMaintainer(env, s.id)) throw new HubError(403, 'Chỉ người duy trì được làm việc này')
  return s
}

const redirect = (location: string, ...cookieList: string[]): Response => {
  const h = new Headers({ location })
  for (const c of cookieList) h.append('set-cookie', c)
  return new Response(null, { status: 302, headers: h })
}
const stateCookie = (v: string, maxAge: number): string => `hub_state=${v}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax; Path=/auth`
const BAD_GITHUB = 'GitHub không trả lời, hãy thử lại'

async function callback(req: Request, env: HubEnv, url: URL): Promise<Response> {
  const state = url.searchParams.get('state')
  if (!state || state !== cookies(req).hub_state) throw new HubError(400, 'Phiên đăng nhập hết hạn, hãy thử lại')
  let user: UpsertUserInput
  try {
    const tok = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: url.searchParams.get('code') }),
    })
    const { access_token } = await tok.json() as { access_token?: string }
    if (!tok.ok || !access_token) throw new Error('no token')
    const res = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${access_token}`, 'user-agent': 'placetflow-hub', accept: 'application/json' } })
    user = await res.json() as UpsertUserInput
    if (!res.ok || !Number.isInteger(user.id) || !user.login) throw new Error('no user')
  } catch (e) {
    console.error(e)
    throw new HubError(502, BAD_GITHUB)
  }
  await upsertUser(env.DB, user)
  return redirect('/', await sessionCookie(env, user), stateCookie('', 0))
}

export function authRoutes(req: Request, env: HubEnv, ctx?: ExecutionContext): Promise<Response | null>
export async function authRoutes(req: Request, env: HubEnv): Promise<Response | null> {
  const url = new URL(req.url)
  if (!url.pathname.startsWith('/auth/')) return null
  const { pathname: p } = url
  if (req.method === 'GET' && p === '/auth/login') {
    const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const to = new URL('https://github.com/login/oauth/authorize')
    to.search = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${url.origin}/auth/callback`, scope: 'read:user', state }) as unknown as string
    return redirect(to.toString(), stateCookie(state, 600))
  }
  if (req.method === 'GET' && p === '/auth/callback') return callback(req, env, url)
  if (req.method === 'POST' && p === '/auth/logout') {
    guardWrite(req)
    return new Response(null, { status: 204, headers: { 'set-cookie': 'hub_s=; Max-Age=0; HttpOnly; Secure; SameSite=Lax; Path=/' } })
  }
  if (req.method === 'GET' && p === '/auth/test') {
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (env.HUB_TEST_LOGIN !== '1' || !local) return null
    const id = Number(url.searchParams.get('id'))
    const login = url.searchParams.get('login')
    if (!Number.isInteger(id) || id <= 0 || !login) throw new HubError(400, 'Yêu cầu không hợp lệ')
    await upsertUser(env.DB, { id, login })
    return redirect('/', await sessionCookie(env, { id, login }, url.protocol === 'https:'))
  }
  return null
}
