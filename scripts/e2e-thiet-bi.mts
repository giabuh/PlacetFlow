#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// End to end, real Chromium: device capabilities and passkey approval (spec 2026-11-23-thiet-bi §7).
// Deploys docs/examples/thiet-bi/kiem-tra-hien-truong.bpmn20.xml, then nv.mkt sends it with 2 photos, a location, a drawn
// signature and a scan code; ketoan fills the staff step; tp.mkt registers a passkey and approves (step-up happens).
// Needs the isolated stack: PLACETFLOW_URL=http://localhost:19080 KC_ADMIN_URL=http://127.0.0.1:18082/auth
// and Playwright: PLAYWRIGHT_DIR=<folder holding node_modules/playwright> (default: the global npm root).
// Usage: node scripts/e2e-thiet-bi.mts [screenshots-dir]. Safe to run again: it clears tp.mkt's passkeys first.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'

type PwLocator = {
  count: () => Promise<number>
  click: (opts?: { timeout?: number }) => Promise<void>
  innerText: () => Promise<string>
  boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>
}
type PwResponse = { url: () => string; json: () => Promise<Record<string, unknown>> }
type PwCdpSession = { send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>> }
type PwPage = {
  on(event: 'pageerror', cb: (e: Error) => void): void
  on(event: 'response', cb: (r: PwResponse) => void): void
  goto: (url: string) => Promise<unknown>
  click: (sel: string, opts?: { timeout?: number }) => Promise<void>
  fill: (sel: string, val: string) => Promise<void>
  focus: (sel: string) => Promise<void>
  url: () => string
  innerText: (sel: string) => Promise<string>
  setInputFiles: (sel: string, files: { name: string; mimeType: string; buffer: Buffer }[]) => Promise<void>
  waitForURL: (pred: (u: URL) => boolean, opts?: { timeout?: number }) => Promise<void>
  waitForSelector: (sel: string, opts?: { timeout?: number }) => Promise<unknown>
  waitForLoadState: (state: string) => Promise<void>
  waitForTimeout: (ms: number) => Promise<void>
  waitForFunction: (fn: () => unknown, arg?: unknown, opts?: { timeout?: number }) => Promise<unknown>
  screenshot: (opts: { path: string; fullPage?: boolean; timeout?: number }) => Promise<unknown>
  evaluate<R>(fn: () => R | Promise<R>): Promise<R>
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>
  locator: (sel: string) => PwLocator
  getByRole: (role: string, opts?: { name?: string | RegExp }) => PwLocator
  mouse: { move: (x: number, y: number, opts?: { steps?: number }) => Promise<void>; down: () => Promise<void>; up: () => Promise<void> }
  keyboard: { press: (key: string) => Promise<void> }
}
type PwContext = {
  newPage: () => Promise<PwPage>
  newCDPSession: (page: PwPage) => Promise<PwCdpSession>
  close: () => Promise<void>
}
type PwBrowser = {
  newContext: (opts: Record<string, unknown>) => Promise<PwContext>
  close: () => Promise<void>
}
type PlaywrightModule = { chromium: { launch: (opts?: { args?: string[] }) => Promise<PwBrowser> } }
type TaskRow = { id: string; title: string }
type ProcessItem = { id: string; key: string }
type RequestRow = { title?: string; process_instance_id?: string; processInstanceId?: string }
type SealItem = { seq: number; processInstanceId?: string }
type SealDetail = {
  xacThuc?: { acr?: string }
  thietBi?: { anhHienTruong?: { sha256?: string[] }; viTri?: { kind?: string }; kyTay?: { sha256?: string[] }; maTem?: { value?: string } }
  check?: { bamKhop?: boolean; chuoiKhop?: boolean }
}

const requireFrom = (dir: string) => createRequire(`${dir.replace(/\/?$/, '/')}`)
const { chromium } = requireFrom(process.env.PLAYWRIGHT_DIR ?? execSync('npm root -g').toString().trim())('playwright') as PlaywrightModule
const APP = process.env.PLACETFLOW_URL ?? 'http://localhost:19080'
const KC = process.env.KC_ADMIN_URL ?? process.env.KEYCLOAK_URL ?? 'http://127.0.0.1:18082/auth'
const env = Object.fromEntries((readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean) as RegExpMatchArray[]).map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
const PASSWORD = env.DEMO_USER_PASSWORD
const SAMPLE = new URL('../docs/examples/thiet-bi/kiem-tra-hien-truong.bpmn20.xml', import.meta.url)
const KEY = 'kiem-tra-hien-truong'
const SHOTS = process.argv[2] ?? `${tmpdir()}/e2e-thiet-bi-shots`
mkdirSync(SHOTS, { recursive: true })
const RUN = `${Date.now()}`.slice(-6)
const TITLE = `Kiểm tra kho ${RUN}`

let failed = 0
const check = (name: string, ok: unknown, detail = ''): void => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`); if (!ok) failed++ }
const text = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 200)

// --- HTTP helpers (a password token is acr "pw"; the browser's passkey token is acr "passkey") ---
async function token(username: string, password = PASSWORD): Promise<string> {
  const res = await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username, password }) })
  const j = await res.json() as { access_token?: string }
  if (!j.access_token) throw new Error(`no token for ${username}: ${text(j)}`)
  return j.access_token
}
async function call<T = Record<string, unknown>>(tok: string, path: string, { method = 'GET', body }: { method?: string; body?: Record<string, unknown> } = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(`${APP}/api${path}`, { method, headers: { Authorization: `Bearer ${tok}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  const raw = await res.text()
  let json: T | null = null
  try { json = JSON.parse(raw) as T } catch { /* not JSON */ }
  return { status: res.status, body: json ?? raw as T }
}
async function dropPasskeys(username: string): Promise<void> {
  const t = (await (await fetch(`${KC}/realms/master/protocol/openid-connect/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: env.KEYCLOAK_ADMIN_PASSWORD }) })).json() as { access_token: string }).access_token
  const h = { Authorization: `Bearer ${t}` }
  const [u] = await (await fetch(`${KC}/admin/realms/placetflow/users?username=${username}&exact=true`, { headers: h })).json() as { id: string }[]
  const creds = await (await fetch(`${KC}/admin/realms/placetflow/users/${u.id}/credentials`, { headers: h })).json() as { id: string; type: string }[]
  for (const c of creds.filter((x) => x.type === 'webauthn-passwordless')) await fetch(`${KC}/admin/realms/placetflow/users/${u.id}/credentials/${c.id}`, { method: 'DELETE', headers: h })
}

// --- browser helpers ---
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
let shotN = 0
const pages: PwPage[] = []
async function session(user: string, { authenticator = false }: { authenticator?: boolean } = {}): Promise<{ context: PwContext; page: PwPage }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ['geolocation', 'camera'], geolocation: { latitude: 21.0285, longitude: 105.8542, accuracy: 20 } })
  const page = await context.newPage()
  pages.push(page)
  page.on('pageerror', (e) => console.log(`  [${user}] page error: ${e.message}`))
  if (authenticator) {
    const cdp = await context.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  }
  await page.goto(`${APP}/`)
  await page.click('.top__login', { timeout: 30_000 })
  await page.fill('#username', user)
  await page.fill('#password', PASSWORD)
  await page.click('#kc-login')
  await page.waitForURL((u) => u.origin === new URL(APP).origin && !u.pathname.startsWith('/auth/'), { timeout: 30_000 })
  await page.waitForSelector('header h1, h1', { timeout: 30_000 })
  return { context, page }
}
const shot = async (page: PwPage, label: string): Promise<string> => { const p = `${SHOTS}/${String(++shotN).padStart(2, '0')}-${label}.png`; await page.screenshot({ path: p, fullPage: false, timeout: 10_000 }); return p }
const go = async (page: PwPage, hash: string): Promise<void> => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForLoadState('networkidle').catch(() => {}) }
const jpeg = (page: PwPage, n: number): Promise<Buffer> => page.evaluate(async (i) => {
  const c = Object.assign(document.createElement('canvas'), { width: 800, height: 600 })
  const x = c.getContext('2d')!
  x.fillStyle = i ? '#2a6' : '#36c'; x.fillRect(0, 0, 800, 600)
  x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText(`Anh ${i} ${Math.random()}`, 40, 300)
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9))
  return Array.from(new Uint8Array(await blob!.arrayBuffer()))
}, n).then((a) => Buffer.from(a))
const taskOf = async (tok: string, title: string): Promise<TaskRow | null> => {
  for (let i = 0; i < 20; i++) {
    const { body } = await call<TaskRow[] | { items?: TaskRow[] }>(tok, '/tasks')
    const list = Array.isArray(body) ? body : body?.items ?? []
    const t = list.find((x) => x.title === title)
    if (t) return t
    await new Promise((r) => setTimeout(r, 500))
  }
  return null
}

try {
  // 1. Deploy the sample (the way scripts/deploy-process.sh does) and clear earlier passkeys of the approver.
  await dropPasskeys('tp.mkt')
  const admin = await token('qt.quytrinh')
  const dep = await call(admin, '/admin/processes', { method: 'POST', body: { files: [{ name: `${KEY}.bpmn20.xml`, content: readFileSync(SAMPLE, 'utf8') }] } })
  check('deploy: the sample process is accepted', dep.status === 200, text(dep.body))
  const nvTok = await token('nv.mkt')
  const cat = await call<ProcessItem[] | { items?: ProcessItem[] }>(nvTok, '/processes')
  const def = (Array.isArray(cat.body) ? cat.body : cat.body?.items ?? []).find((p) => p.key === KEY || String(p.id).startsWith(`${KEY}:`))
  check('catalog: nv.mkt sees the process', Boolean(def), text(cat.body))

  // 2. The requester sends it with 2 photos, a location, a signature and a scan code.
  const nv = await session('nv.mkt')
  const pg = nv.page
  await go(pg, `#/quy-trinh/${def?.key ?? KEY}`)
  await pg.waitForSelector('#f-title', { timeout: 20_000 })
  await pg.fill('#f-title', TITLE)
  await pg.setInputFiles('input[aria-label="Chọn ảnh từ máy"]', [
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await jpeg(pg, 0) }, { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await jpeg(pg, 1) }])
  await pg.waitForFunction(() => document.querySelectorAll('#f-anhHienTruong ~ ul li, li img').length >= 2 || !/Đang xử lý và tải ảnh/.test(document.body.innerText), null, { timeout: 30_000 })
  await pg.waitForFunction(() => document.querySelectorAll('button').length && [...document.querySelectorAll('button')].filter((b) => b.textContent!.includes('Bỏ ảnh')).length === 2, null, { timeout: 30_000 })
    .then(() => check('photo: two JPEGs uploaded through the client', true), () => check('photo: two JPEGs uploaded through the client', false))
  const fake = await pg.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); s.getTracks().forEach((t) => t.stop()); return true } catch (e) { return (e as Error).name } })
  check('camera: the fake device opens (getUserMedia)', fake === true, String(fake))
  await pg.click('#f-viTri')
  await pg.waitForFunction(() => /21\.0285|21,0285/.test(document.body.innerText), null, { timeout: 15_000 })
    .then(() => check('location: the granted position is shown', true), () => check('location: the granted position is shown', false))
  const box = await pg.locator('#f-kyTay').boundingBox()
  await pg.mouse.move(box!.x + 40, box!.y + 40); await pg.mouse.down()
  for (let i = 1; i <= 12; i++) await pg.mouse.move(box!.x + 40 + i * 30, box!.y + 40 + (i % 2) * 50, { steps: 3 })
  await pg.mouse.up()
  await pg.waitForSelector('img[alt="Chữ ký tay đã lưu"]', { timeout: 15_000 })
    .then(() => check('signature: the drawn signature is saved', true), () => check('signature: the drawn signature is saved', false))
  await pg.fill('#f-maTem', 'TEM-2026-0042')
  await shot(pg, 'requester-form')
  await pg.click('button[type=submit]')
  await pg.waitForFunction(() => !location.hash.includes('quy-trinh/'), null, { timeout: 30_000 }).catch(() => {})
  await shot(pg, 'requester-sent')
  const mine = await call<RequestRow[] | { items?: RequestRow[] }>(nvTok, '/requests')
  const row = (Array.isArray(mine.body) ? mine.body : mine.body?.items ?? []).find((r) => r.title === TITLE)
  check('submit: the request exists', Boolean(row), text(mine.body))
  const pid = row?.process_instance_id ?? row?.processInstanceId
  await nv.context.close()

  // 3. Staff step by ketoan.
  const ketoan = await session('ketoan')
  const ketoanTok = await token('ketoan')
  const staff = await taskOf(ketoanTok, TITLE)
  check('staff: the step waits for ketoan', Boolean(staff))
  await go(ketoan.page, `#/viec/${staff!.id}`)
  await ketoan.page.waitForSelector('#f-ghiChuKt', { timeout: 20_000 })
  await ketoan.page.fill('#f-ghiChuKt', 'Đã đối chiếu số liệu')
  await shot(ketoan.page, 'staff-step')
  await ketoan.page.click('button[type=submit]')
  await ketoan.page.waitForFunction(() => !location.hash.includes('viec/'), null, { timeout: 30_000 }).catch(() => {})
  check('staff: the step is done', (await call(ketoanTok, `/tasks/${staff!.id}`)).status !== 200)
  await ketoan.context.close()

  // 4. The approver registers a passkey on /passkey.
  const tp = await session('tp.mkt', { authenticator: true })
  const tpTok = await token('tp.mkt')
  await go(tp.page, '#/passkey')
  await tp.page.waitForSelector('text=Chưa đăng ký passkey', { timeout: 20_000 })
  await shot(tp.page, 'passkey-before')
  await tp.page.getByRole('button', { name: 'Đăng ký passkey' }).click()
  await tp.page.waitForSelector('#registerWebAuthn', { timeout: 20_000 })
  await shot(tp.page, 'passkey-keycloak')
  await tp.page.click('#registerWebAuthn')
  await tp.page.waitForURL((u) => u.origin === new URL(APP).origin && !u.pathname.startsWith('/auth'), { timeout: 30_000 })
  await tp.page.waitForSelector('text=Đã đăng ký passkey', { timeout: 20_000 })
    .then(() => check('passkey: tp.mkt registers one on /passkey', true), () => check('passkey: tp.mkt registers one on /passkey', false))
  await shot(tp.page, 'passkey-after')

  // 5. Guards through the API with a password token (acr pw).
  const review = await taskOf(tpTok, TITLE)
  check('review: the passkey step waits for tp.mkt', Boolean(review))
  const detail = await call<{ needsPasskey?: boolean }>(tpTok, `/tasks/${review!.id}`)
  check('review: the task asks for a passkey (needsPasskey)', detail.body?.needsPasskey === true, text(detail.body?.needsPasskey))
  const viaPw = await call<{ code?: string }>(tpTok, `/tasks/${review!.id}`, { method: 'POST', body: { values: { decision: 'duyet', comment: 'ok' } } })
  check('guard: a password token gets 401 CAN_XAC_THUC_PASSKEY', viaPw.status === 401 && viaPw.body?.code === 'CAN_XAC_THUC_PASSKEY', text(viaPw.body))
  const batch = await call<{ done?: unknown[]; skipped?: { id: string; message: string }[] }>(tpTok, '/tasks/batch', { method: 'POST', body: { ids: [review!.id] } })
  check('guard: batch approval refuses the passkey step', batch.status === 200 && !batch.body.done?.length && batch.body.skipped?.some((s) => s.id === review!.id && /passkey/i.test(s.message)), text(batch.body))

  // 6. The approval in the browser: step-up through Keycloak, then the decision is sent.
  await go(tp.page, `#/viec/${review!.id}`)
  await tp.page.waitForSelector('#f-decision', { timeout: 20_000 })
  tp.page.on('response', async (r) => {
    if (!r.url().includes('/protocol/openid-connect/token')) return
    const t = (await r.json().catch(() => ({})) as { access_token?: string }).access_token
    if (t) { const c = JSON.parse(Buffer.from(t.split('.')[1], 'base64url') as unknown as string) as { acr?: string; auth_time: number }; console.log(`  token refreshed: acr=${c.acr} auth_time age=${Math.round(Date.now() / 1000 - c.auth_time)}s`) }
  })
  const shows = await tp.page.locator('body').innerText()
  check('review: the reviewer sees the requester photos, location and signature', await tp.page.locator('img').count() >= 3 && /21[.,]0285/.test(shows), '')
  await tp.page.focus('#f-decision')
  await tp.page.keyboard.press('Enter') // opens the list on "Duyệt", the first choice
  await tp.page.keyboard.press('Enter')
  await shot(tp.page, 'review-before-confirm')
  await tp.page.getByRole('button', { name: 'Xác nhận' }).click()
  // Keycloak asks for the passkey (the virtual authenticator answers), then the app sends the stored decision.
  for (let i = 0; i < 6 && new URL(tp.page.url()).origin === new URL(APP).origin && tp.page.url().includes('/auth/') === false; i++) {
    if (await tp.page.locator('#authenticateWebAuthnButton').count()) break
    await tp.page.waitForTimeout(500)
  }
  for (let i = 0; i < 4 && tp.page.url().includes('/auth/'); i++) {
    await shot(tp.page, `stepup-keycloak-${i}`)
    console.log(`  step-up page ${i}: ${(await tp.page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 70)}`)
    await tp.page.waitForSelector('#authenticateWebAuthnButton, #password', { timeout: 5_000 }).catch(() => {})
    if (await tp.page.locator('#authenticateWebAuthnButton').count()) await tp.page.click('#authenticateWebAuthnButton')
    else if (await tp.page.locator('#password').count()) { await tp.page.fill('#password', PASSWORD); await tp.page.click('#kc-login') }
    else break
    await tp.page.waitForLoadState('networkidle').catch(() => {})
  }
  await tp.page.waitForFunction(() => !location.hash.includes('viec/') || /Đã xác nhận bằng passkey/.test(document.body.innerText), null, { timeout: 30_000 })
    .then(() => check('approve: the step-up happened and the decision was sent', true), async () => { check('approve: the step-up happened and the decision was sent', false, tp.page.url()); await shot(tp.page, 'approve-stuck') })
  await shot(tp.page, 'approved')
  const after = await call(tpTok, `/tasks/${review!.id}`)
  check('approve: the review task is gone', after.status !== 200, `status ${after.status}`)
  await tp.context.close()

  // 7. The seal in the black box (read with a password token: it only lists the decider's own seals).
  const tpTok2 = await token('tp.mkt')
  const list = await call<{ items?: SealItem[] }>(tpTok2, '/hop-den')
  const item = list.body?.items?.find((x) => x.processInstanceId === pid)
  check('seal: the decision is in the black box', Boolean(item), text(list.body))
  const seal = item && (await call<SealDetail>(tpTok2, `/hop-den/${item.seq}`)).body
  check('seal: xacThuc.acr is passkey', seal?.xacThuc?.acr === 'passkey', text(seal?.xacThuc))
  check('seal: two photo hashes', seal?.thietBi?.anhHienTruong?.sha256?.length === 2 && seal.thietBi.anhHienTruong.sha256.every((h) => /^[0-9a-f]{64}$/.test(h)), text(seal?.thietBi?.anhHienTruong))
  check('seal: location, signature and scan are recorded', seal?.thietBi?.viTri?.kind === 'location' && seal?.thietBi?.kyTay?.sha256?.length === 1 && seal?.thietBi?.maTem?.value === 'TEM-2026-0042', text(seal?.thietBi))
  check('seal: the seal verifies', seal?.check?.bamKhop === true && seal.check.chuoiKhop === true, text(seal?.check))
} catch (e) {
  for (const p of pages) await shot(p, 'failure').catch(() => {})
  check('script ran to the end', false, (e as Error).stack?.split('\n').slice(0, 3).join(' | '))
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} FAILED, screenshots in ${SHOTS}` : `\nall passed, screenshots in ${SHOTS}`)
process.exit(failed ? 1 : 0)
