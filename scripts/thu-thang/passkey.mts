// SPDX-License-Identifier: Apache-2.0
// Passkey approvals for the scripted load: a real browser (Playwright, one context at a time) with a CDP virtual
// authenticator, so the web page does the Keycloak step-up itself. Playwright is resolved from PLAYWRIGHT_DIR, never from the repo.
// A user's virtual credential is kept in <out>/passkey/<user>.json between runs (WebAuthn.getCredentials / addCredential).
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type PwLocator = {
  count: () => Promise<number>
  first: () => PwLocator
  filter: (opts: { hasText?: string | RegExp }) => PwLocator
  click: (opts?: { timeout?: number }) => Promise<void>
  waitFor: (opts?: { timeout?: number }) => Promise<void>
}
type PwResponse = {
  url: () => string
  status: () => number
  request: () => { method: () => string }
}
type PwCdpSession = {
  send: (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>>
}
type PwPage = {
  setDefaultTimeout: (timeout: number) => void
  waitForLoadState: (state: string) => Promise<void>
  fill: (sel: string, val: string) => Promise<void>
  click: (sel: string) => Promise<void>
  goto: (url: string) => Promise<unknown>
  locator: (sel: string) => PwLocator
  getByText: (text: string, opts?: { exact?: boolean }) => PwLocator
  getByRole: (role: string, opts?: { name?: string | RegExp; exact?: boolean }) => PwLocator
  waitForURL: (pred: (u: URL) => boolean, opts?: { timeout?: number }) => Promise<void>
  waitForResponse: (pred: (r: PwResponse) => boolean) => Promise<PwResponse>
  screenshot: (opts: { path: string }) => Promise<unknown>
}
type PwContext = {
  newPage: () => Promise<PwPage>
  newCDPSession: (page: PwPage) => Promise<PwCdpSession>
}
type PwBrowser = {
  newContext: (opts: { viewport: { width: number; height: number } }) => Promise<PwContext>
  close: () => Promise<void>
}
type PlaywrightModule = { chromium: { launch: () => Promise<PwBrowser> } }

export type PasskeyDecision = { label: string; comment?: string }
export type PasskeyResult = { status: number; ms: number; registered?: boolean; error?: string }

const loadPlaywright = (): PlaywrightModule => {
  if (!process.env.PLAYWRIGHT_DIR) throw new Error('Cần PLAYWRIGHT_DIR: thư mục đã cài playwright (npm i playwright && npx playwright install chromium)')
  return createRequire(join(process.env.PLAYWRIGHT_DIR, 'package.json'))('playwright') as PlaywrightModule
}

// Decide one task in the web UI (without taskId: only register the user's passkey). Returns { status, ms, registered, error? } for the POST /api/tasks/:id the page sent.
// decision: { label (what the select shows), comment }.
export async function decideWithPasskey({ base, user, password, taskId, decision, out, timeout = 60_000 }: {
  base: string; user: string; password: string; taskId?: string; decision: PasskeyDecision; out: string; timeout?: number
}): Promise<PasskeyResult> {
  const started = Date.now()
  const file = join(out, 'passkey', `${user}.json`)
  const browser = await loadPlaywright().chromium.launch()
  let page: PwPage | undefined, save: (() => Promise<void>) | undefined
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    page = await ctx.newPage()
    page.setDefaultTimeout(timeout)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }) as { authenticatorId: string }
    const known = existsSync(file)
    if (known) for (const credential of JSON.parse(readFileSync(file, 'utf8')) as unknown[]) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential })

    const idle = () => page!.waitForLoadState('networkidle').catch(() => {})
    const login = async () => {
      await page!.fill('#username', user); await page!.fill('#password', password); await page!.click('#kc-login'); await idle()
    }
    // The front door first (signed out), then Keycloak's own form.
    await page.goto(`${base}/`); await idle()
    if (!(await page.locator('#password').count())) {
      const enter = page.getByText('Đăng nhập', { exact: true })
      if (await enter.count()) { await enter.first().click(); await idle() }
    }
    if (await page.locator('#password').count()) await login()

    // First use: register the passkey on the "Tài khoản và mật khẩu" page (Keycloak required action, then back).
    if (!known) {
      await page.goto(`${base}/#/tai-khoan`); await idle()
      await page.getByRole('button', { name: /Cài đặt trên máy này|Thêm thiết bị khác/ }).click(); await idle()
      if (await page.locator('#password').count()) await login()
      await page.locator('#registerWebAuthn').click()
      // Keycloak may ask for a label; registration is only done once the browser is back on the app (not under /auth).
      const back = page.getByRole('button', { name: /Lưu|Save|Gửi|Submit/ })
      await page.waitForURL((u) => !u.pathname.startsWith('/auth'), { timeout: 15_000 }).catch(async () => { if (await back.count()) await back.first().click() })
      await page.waitForURL((u) => !u.pathname.startsWith('/auth')); await idle()
    }

    mkdirSync(join(out, 'passkey'), { recursive: true })
    save = async () => {
      const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId }) as { credentials: unknown[] }
      if (credentials.length) writeFileSync(file, JSON.stringify(credentials))
    }
    await save() // keep the new credential even when the decision below fails
    if (!taskId) { return { status: 200, ms: Date.now() - started, registered: !known } }

    // The decision in the UI; a step that needs a passkey sends the browser to Keycloak and the page resumes it on return.
    const posted = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/tasks/${taskId}`)
    await page.goto(`${base}/#/viec/${encodeURIComponent(taskId)}`); await idle()
    await page.locator('[id^="quyet-dinh-"]').filter({ hasText: new RegExp(`^\\s*${decision.label}\\s*$`) }).click()
    // An escalated request (sender not in the staff list) failed its rules: approving it needs a reason, or the rule recheck sends it back.
    if (await page.locator('#f-exceptionNote').count()) await page.fill('#f-exceptionNote', 'Duyệt ngoại lệ: người gửi chưa có trong danh sách nhân viên (thử nghiệm).')
    if (decision.comment && (await page.locator('#f-comment').count())) await page.fill('#f-comment', decision.comment)
    await page.locator('#gui-quyet-dinh').click()
    const button = page.locator('#authenticateWebAuthnButton')
    // One click per attempt: a second click while Keycloak checks the first assertion makes it "invalid". Retry only from the error page.
    const retry = page.getByRole('button', { name: 'Thử lại' })
    for (let i = 0; i < 3; i++) {
      if (await Promise.race([posted.then(() => true), button.waitFor({ timeout: 20_000 }).then(() => false)]).catch(() => false)) break
      await button.click()
      if (await Promise.race([posted.then(() => true), retry.waitFor().then(() => false)]).catch(() => false)) break
      await retry.click()
    }
    const status = (await posted).status()
    await save()
    return { status, ms: Date.now() - started, registered: !known }
  } catch (e) {
    await save?.().catch(() => {}) // Keycloak counts each assertion: keep the authenticator's counter even when the decision failed
    await page?.screenshot({ path: join(out, 'passkey', `${user}-loi.png`) }).catch(() => {})
    return { status: 0, ms: Date.now() - started, error: String((e as Error).message ?? e).split('\n')[0] }
  } finally {
    await browser.close()
  }
}
