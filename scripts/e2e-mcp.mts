// SPDX-License-Identifier: Apache-2.0
// End-to-end check of the MCP door (MCP_ENABLED=1) on a running stack: signs in as client placetflow-mcp (authorization
// code + PKCE through Keycloak's login and consent forms), then checks the door and that its token is refused everywhere
// else. Usage: node --env-file=.env scripts/e2e-mcp.mts [--tools=21]   (PLACETFLOW_URL, MCP_E2E_USER optional)
import { createHash, randomBytes } from 'node:crypto'

const URL_ = (process.env.PLACETFLOW_URL ?? 'http://localhost:9080').replace(/\/$/, '')
const REALM = `${URL_}/auth/realms/placetflow`
const REDIRECT = 'http://127.0.0.1:53682/callback'
const PASSWORD = process.env.DEMO_USER_PASSWORD
const USER = process.env.MCP_E2E_USER ?? (process.env.DEMO_DATA === 'false' ? 'quan.tri'
  : process.env.DEMO_ORG === 'truong' ? '2280600001' : 'nv.mkt')
const TOOLS = Number(process.argv.find((a) => a.startsWith('--tools='))?.slice(8) ?? 21)
if (!PASSWORD) { console.error('DEMO_USER_PASSWORD is not set (use node --env-file=.env)'); process.exit(2) }

type TokenBody = { access_token?: string; refresh_token?: string; refresh_expires_in?: number; error?: string }
type Claims = { aud?: string | string[]; azp?: string; [k: string]: unknown }
type RpcRes = { result?: { tools?: { name: string }[]; content?: { text: string }[]; isError?: boolean }; error?: { message?: string } }

let failed = 0
const check = (name: string, pass: unknown, detail: unknown = ''): void => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${pass ? '' : ` (${detail})`}`); if (!pass) failed = 1 }
const b64u = (b: Buffer | string): string => Buffer.from(b).toString('base64url')
const claimsOf = (jwt: string): Claims => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url') as unknown as string) as Claims
const decode = (s: string): string => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x3d;/gi, '=').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

// One browser: a cookie jar and manual redirects. Returns the authorization code, or the form it is stuck on.
const newJar = (): Map<string, string> => new Map()
async function hop(jar: Map<string, string>, url: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const res = await fetch(url, { ...init, redirect: 'manual', headers: { ...init.headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } })
  for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)) }
  return res
}
const form = (html: string, id?: string): { action: string; fields: Record<string, string> } | null => {
  const f = html.match(new RegExp(`<form[^>]*${id ? `id="${id}"` : ''}[^>]*>[\\s\\S]*?</form>`))?.[0]
  if (!f) return null
  const action = decode(f.match(/action="([^"]*)"/)![1])
  const fields: Record<string, string> = {}
  for (const m of f.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) { const n = m[0].match(/name="([^"]*)"/)?.[1]; if (n) fields[n] = decode(m[0].match(/value="([^"]*)"/)?.[1] ?? '') }
  return { action, fields }
}

async function signIn(jar: Map<string, string>, { verifier, challenge, state }: { verifier: string; challenge: string; state: string }, user = USER): Promise<{ code: string; login: boolean; consent: boolean }> {
  const auth = `${REALM}/protocol/openid-connect/auth?` + new URLSearchParams({ client_id: 'placetflow-mcp', response_type: 'code',
    redirect_uri: REDIRECT, scope: 'openid profile offline_access', state, code_challenge: challenge, code_challenge_method: 'S256',
    resource: `${URL_}/mcp` })
  let next = auth, saw = { login: false, consent: false }
  // The one place a callback URL is read: state must match, and an error or a missing code is a clear failure.
  const callback = (url: string) => {
    const q = new URL(url).searchParams
    if (q.get('state') !== state) throw new Error('callback: state mismatch')
    if (q.get('error') || !q.get('code')) throw new Error(`callback: ${q.get('error') ?? 'no code'} ${q.get('error_description') ?? ''}`)
    return { code: q.get('code')!, ...saw }
  }
  for (let i = 0; i < 10; i++) {
    const res = await hop(jar, next)
    const loc = res.headers.get('location')
    if (loc) {
      next = new URL(loc, next).href
      if (next.startsWith(REDIRECT)) return callback(next)
      continue
    }
    const html = await res.text()
    const isConsent = next.includes('execution=OAUTH_GRANT') // the stock consent form has no id
    const login = form(html, 'kc-form-login'), consent = isConsent ? form(html) : null
    const f = login ?? consent
    if (!f) throw new Error(`stuck on ${new URL(next).pathname}${new URL(next).searchParams.has('execution') ? ` (${new URL(next).searchParams.get('execution')})` : ''}, status ${res.status}: not the login or consent form`)
    const body = new URLSearchParams(f.fields)
    if (login) { saw.login = true; body.set('username', user); body.set('password', PASSWORD!) } else { saw.consent = true; body.set('accept', 'Yes') }
    const post = await hop(jar, new URL(f.action, next).href, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body })
    if (!post.headers.get('location')) throw new Error(`${login ? 'login' : 'consent'} form did not redirect (status ${post.status})`)
    next = new URL(post.headers.get('location')!, next).href
    if (next.startsWith(REDIRECT)) return callback(next)
  }
  throw new Error('too many redirects')
}

const tokenReq = (params: Record<string, string>): Promise<{ status: number; body: TokenBody }> => fetch(`${REALM}/protocol/openid-connect/token`, { method: 'POST', body: new URLSearchParams({ client_id: 'placetflow-mcp', ...params }) })
  .then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) as TokenBody }))

const pkce = () => { const verifier = b64u(randomBytes(32)); return { verifier, challenge: b64u(createHash('sha256').update(verifier).digest()), state: b64u(randomBytes(8)) } }

const jar = newJar()
const p1 = pkce()
const s1 = await signIn(jar, p1)
const tok = await tokenReq({ grant_type: 'authorization_code', code: s1.code, redirect_uri: REDIRECT, code_verifier: p1.verifier })
if (!tok.body.access_token) { console.error('FAIL sign-in', tok.status, tok.body.error ?? ''); process.exit(1) }
console.log(`signed in as ${USER} (login form: ${s1.login}, consent form: ${s1.consent})`)
const access = tok.body.access_token
const c = claimsOf(access)
const aud = ([] as string[]).concat(c.aud ?? [])

check('1 token: aud has <url>/mcp, no account; azp placetflow-mcp; no roles', aud.includes(`${URL_}/mcp`) && !aud.includes('account') && c.azp === 'placetflow-mcp' && !('role' in c) && !('roles' in c) && !('realm_access' in c) && !('resource_access' in c),
  JSON.stringify({ aud: c.aud, azp: c.azp, keys: Object.keys(c) }))

const mcp = (body: unknown, token: string | null = access): Promise<Response> => fetch(`${URL_}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })
const rpc = async (body: unknown): Promise<RpcRes> => { const r = await mcp(body); const t = await r.text(); const d = t.match(/^data: (.*)$/m)?.[1] ?? t; return JSON.parse(d) as RpcRes }

const anon = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, null)
check('2 /mcp without a token: 401 with resource_metadata', anon.status === 401 && /resource_metadata=/.test(anon.headers.get('www-authenticate') ?? ''), `${anon.status} ${anon.headers.get('www-authenticate')}`)

const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } } })
const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
const names = list.result?.tools?.map((t) => t.name) ?? []
check(`3 initialize, then tools/list gives ${TOOLS} tools`, !!init.result && names.length === TOOLS, `${names.length}: ${names.join(',')}`)

const hn = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'hom_nay', arguments: {} } })
const text = hn.result?.content?.map((x) => x.text).join('\n') ?? ''
check('4 tools/call hom_nay: no error, text has the username', hn.result && !hn.result.isError && text.includes(USER), hn.error?.message ?? text.slice(0, 120))

// accept: json picks the account REST API; without it /account is the (public) console page
const get = (path: string): Promise<number> => fetch(`${URL_}${path}`, { headers: { authorization: `Bearer ${access}`, accept: 'application/json' } }).then((r) => r.status)
const me = await get('/api/me'); check('5 MCP token on /api/me: 403', me === 403, me)
const dr = await get('/data/requests'); check('6 MCP token on /data/requests: 403', dr === 403, dr)
const ac = await get('/auth/realms/placetflow/account'); check('7 MCP token on the account API: 401 or 403', ac === 401 || ac === 403, ac)

const p2 = pkce()
const s2 = await signIn(jar, p2)
check('8 second sign-in in the same jar: the login form again (no SSO shortcut), no second consent', s2.login && !s2.consent, `login=${!!s2.login} consent=${!!s2.consent}`)

const refresh = tok.body.refresh_token!
const rf = await tokenReq({ grant_type: 'refresh_token', refresh_token: refresh })
check('9 refresh token refreshes, refresh_expires_in is 0 (offline)', rf.status === 200 && rf.body.refresh_expires_in === 0, `${rf.status} refresh_expires_in=${rf.body.refresh_expires_in} ${rf.body.error ?? ''}`)

// Remove the grant with the same person's web token (account API); the old refresh token must then be refused.
const web = await fetch(`${REALM}/protocol/openid-connect/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: USER, password: PASSWORD! }) }).then((r) => r.json()) as TokenBody
const del = await fetch(`${REALM}/account/applications/placetflow-mcp/consent`, { method: 'DELETE', headers: { authorization: `Bearer ${web.access_token}`, accept: 'application/json' } })
const after = await tokenReq({ grant_type: 'refresh_token', refresh_token: rf.body.refresh_token ?? refresh })
check('10 after the grant is removed, the refresh token is refused', del.status === 204 && after.status >= 400 && after.body.error === 'invalid_grant', `delete ${del.status}, refresh ${after.status} ${after.body.error ?? ''}`)

// Phase 3: tools/list per demo role, then a web card end to end. Only the business demo pack has these accounts.
if (process.env.DEMO_DATA === 'false' || process.env.DEMO_ORG === 'truong') console.log('skip 11-13: needs the business demo accounts (giamdoc, qt.quytrinh, qt.hethong)')
else {
  const ANYONE = ['hom_nay', 'danh_muc_de_nghi', 'ho_so_cua_toi', 'viec_cho_duyet', 'xem_ho_so', 'van_hanh', 'chuan_bi_gui', 'chuan_bi_duyet', 'chuan_bi_tra_lai', 'chuan_bi_bo_sung', 'xac_nhan',
    'da_duyet_dang_chay', 'van_ban_cua_toi', 'tong_quan', 'bai_hoc_quy_trinh', 'hop_den', 'do_thi', 'nguoi_va_don_vi', 'chuan_bi_van_ban', 'chuan_bi_lien_thong', 'ban_do_lien_thong']
  const PERSONAS = { 'nv.mkt': [], 'tp.mkt': ['nhat_ky_tro_ly', 'ban_tin_rui_ro', 'chuan_bi_nhac_duyet'], giamdoc: ['nhat_ky_tro_ly', 'ban_tin_rui_ro', 'to_chuc_theo_ngay', 'quy_che', 'quy_trinh_quan_tri', 'chuan_bi_nhac_duyet', 'chuan_bi_xu_ly_ban_tin', 'chuan_bi_cau_hinh'],
    'qt.quytrinh': ['danh_muc_thiet_ke', 'soan_quy_trinh', 'chay_thu_quy_trinh', 'to_chuc_theo_ngay', 'quy_che', 'quy_trinh_quan_tri', 'mo_ta_quy_trinh', 'chuan_bi_quy_che', 'chuan_bi_quy_trinh'],
    'qt.hethong': ['nhat_ky_tro_ly', 'ban_tin_rui_ro', 'suc_khoe_he_thong', 'danh_muc_plugin', 'chuan_bi_plugin', 'chuan_bi_to_chuc'] }
  const mcpToken = async (user: string): Promise<string> => { const p = pkce(); const s = await signIn(newJar(), p, user); return (await tokenReq({ grant_type: 'authorization_code', code: s.code, redirect_uri: REDIRECT, code_verifier: p.verifier })).body.access_token! }
  const call = async (token: string, id: number, method: string, params?: unknown): Promise<RpcRes> => { const r = await mcp({ jsonrpc: '2.0', id, method, params }, token); const t = await r.text(); return JSON.parse(t.match(/^data: (.*)$/m)?.[1] ?? t) as RpcRes }
  const tokens: Record<string, string> = {}
  for (const [user, extra] of Object.entries(PERSONAS)) {
    tokens[user] = await mcpToken(user)
    await call(tokens[user], 1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } })
    const got = ((await call(tokens[user], 2, 'tools/list')).result?.tools ?? []).map((t) => t.name).sort()
    const want = [...ANYONE, ...extra].sort()
    check(`11 tools/list for ${user}: ${want.length} tools`, JSON.stringify(got) === JSON.stringify(want),
      `missing ${want.filter((n) => !got.includes(n))} extra ${got.filter((n) => !want.includes(n))}`)
  }

  // One web card: giamdoc prepares an organization word through the door, then confirms it on the web (BFF) with the web token.
  const prep = await call(tokens.giamdoc, 3, 'tools/call', { name: 'chuan_bi_cau_hinh', arguments: { tu: { hoSo: 'hồ sơ e2e' }, lyDo: 'e2e' } })
  const cardText = prep.result?.content?.map((x) => x.text).join('\n') ?? ''
  const cardId = cardText.match(/#\/xac-nhan\/([\w-]+)/)?.[1]
  check('12 chuan_bi_cau_hinh returns a web card link', !!cardId && !prep.result?.isError, cardText.slice(0, 160))
  if (cardId) {
    const confirm = (token: string): Promise<Response> => fetch(`${URL_}/api/the/${cardId}/xac-nhan`, { method: 'POST', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
    // The MCP token goes first: the refusal must leave the card unused for the web confirm that follows.
    const viaMcp = await confirm(tokens.giamdoc)
    check('13a the same confirm with the MCP token: 403', viaMcp.status === 403, viaMcp.status)
    const webTok = (await fetch(`${REALM}/protocol/openid-connect/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: 'giamdoc', password: PASSWORD! }) }).then((r) => r.json()) as TokenBody).access_token!
    const viaWeb = await confirm(webTok)
    const out = await viaWeb.json().catch(() => ({})) as { results?: { status: number }[] }
    check('13b confirm with the person\'s web token: 200, every call 2xx', viaWeb.status === 200 && out.results?.length! > 0 && out.results!.every((r) => r.status >= 200 && r.status < 300), `${viaWeb.status} ${JSON.stringify(out).slice(0, 160)}`)
    // Put the word back the same way, so the run leaves the configuration as it found it.
    const back = await call(tokens.giamdoc, 4, 'tools/call', { name: 'chuan_bi_cau_hinh', arguments: { tu: { hoSo: 'hồ sơ' }, lyDo: 'e2e' } })
    const backId = (back.result?.content?.map((x) => x.text).join('\n') ?? '').match(/#\/xac-nhan\/([\w-]+)/)?.[1]
    const undone = backId && (await fetch(`${URL_}/api/the/${backId}/xac-nhan`, { method: 'POST', headers: { authorization: `Bearer ${webTok}`, accept: 'application/json' } })).status
    check('13c the word is put back', undone === 200, undone)
  }
}

process.exit(failed)
