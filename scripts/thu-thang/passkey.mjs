// SPDX-License-Identifier: Apache-2.0
// Passkey approvals for the scripted load: a real browser (Playwright, one context at a time) with a CDP virtual
// authenticator, so the web page does the Keycloak step-up itself. Playwright is resolved from PLAYWRIGHT_DIR, never from the repo.
// A user's virtual credential is kept in <out>/passkey/<user>.json between runs (WebAuthn.getCredentials / addCredential).
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DEFAULT_PLAYWRIGHT = '/tmp/claude-1000/-home-giabao-dev-OLP-CORE-DX/7abdb57c-c526-4f35-8333-57ab96ab3f04/scratchpad/drive-thu'
const loadPlaywright = () => createRequire(join(process.env.PLAYWRIGHT_DIR ?? DEFAULT_PLAYWRIGHT, 'package.json'))('playwright')

// Decide one task in the web UI. Returns { status, ms, registered, error? } for the POST /api/tasks/:id the page sent.
// decision: { label (what the select shows), comment }.
export async function decideWithPasskey({ base, user, password, taskId, decision, out, timeout = 60_000 }) {
  const started = Date.now()
  const file = join(out, 'passkey', `${user}.json`)
  const browser = await loadPlaywright().chromium.launch()
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()
    page.setDefaultTimeout(timeout)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
    const known = existsSync(file)
    if (known) for (const credential of JSON.parse(readFileSync(file, 'utf8'))) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential })

    const idle = () => page.waitForLoadState('networkidle').catch(() => {})
    const login = async () => {
      await page.fill('#username', user); await page.fill('#password', password); await page.click('#kc-login'); await idle()
    }
    // The landing page first (signed out), then Keycloak's own form.
    await page.goto(`${base}/`); await idle()
    if (!(await page.locator('#password').count())) {
      const enter = page.getByText('Đăng nhập', { exact: true })
      if (await enter.count()) { await enter.first().click(); await idle() }
    }
    if (await page.locator('#password').count()) await login()

    // First use: register the passkey on the "Passkey của tôi" page (Keycloak required action, then back).
    if (!known) {
      await page.goto(`${base}/#/passkey`); await idle()
      await page.getByRole('button', { name: /Đăng ký (thêm )?passkey/ }).click(); await idle()
      if (await page.locator('#password').count()) await login()
      await page.locator('#registerWebAuthn').click(); await idle()
      // Keycloak may ask for a label before returning.
      const back = page.getByRole('button', { name: /Lưu|Save|Gửi|Submit/ })
      if (!page.url().startsWith(base) && (await back.count())) { await back.first().click(); await idle() }
    }

    // The decision in the UI; a step that needs a passkey sends the browser to Keycloak and the page resumes it on return.
    const posted = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/tasks/${taskId}`)
    await page.goto(`${base}/#/viec/${encodeURIComponent(taskId)}`); await idle()
    await page.locator('#f-decision').click()
    await page.getByRole('option', { name: decision.label, exact: true }).click()
    if (decision.comment && (await page.locator('#f-comment').count())) await page.fill('#f-comment', decision.comment)
    await page.getByRole('button', { name: 'Xác nhận' }).click()
    const button = page.locator('#authenticateWebAuthnButton')
    for (let i = 0; i < 4; i++) {
      const sent = await Promise.race([posted.then(() => true), button.waitFor({ timeout: 20_000 }).then(() => false)]).catch(() => false)
      if (sent) break
      await button.click(); await idle()
    }
    const status = (await posted).status()
    mkdirSync(join(out, 'passkey'), { recursive: true })
    const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId })
    if (credentials.length) writeFileSync(file, JSON.stringify(credentials))
    return { status, ms: Date.now() - started, registered: !known }
  } catch (e) {
    return { status: 0, ms: Date.now() - started, error: String(e.message ?? e).split('\n')[0] }
  } finally {
    await browser.close()
  }
}
