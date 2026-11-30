#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Screenshots of the Plugin page, catalog tab, as qt.hethong at 1280 and 390 px, with a real-browser check that the expected text shows.
// Usage: node scripts/e2e-danh-muc-anh.mts <dir> <label> <expected text> [dialog|installed]
// "installed" shoots the Installed tab instead; "dialog" also opens the replace-source dialog of the last "Thay nguồn" row. Needs the isolated stack (PLACETFLOW_URL) and Playwright:
// PLAYWRIGHT_DIR=<folder holding node_modules/playwright> (default: the global npm root). Called by scripts/e2e-danh-muc.sh.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

const [dir, label, expected, mode] = process.argv.slice(2)
if (!dir || !label || !expected) { console.error('Cách dùng: e2e-danh-muc-anh.mts <thư mục> <nhãn> <chữ cần thấy> [dialog|installed]'); process.exit(2) }
const { chromium } = createRequire((process.env.PLAYWRIGHT_DIR ?? execSync('npm root -g').toString().trim()).replace(/\/?$/, '/'))('playwright')
const APP = process.env.PLACETFLOW_URL ?? 'http://localhost:19080'
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
mkdirSync(dir, { recursive: true })

const browser = await chromium.launch()
let failed = 0
try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height } })
    const page = await context.newPage()
    try {
      await page.goto(`${APP}/`)
      await page.click('.top__login', { timeout: 30_000 })
      await page.fill('#username', 'qt.hethong')
      await page.fill('#password', env.DEMO_USER_PASSWORD)
      await page.click('#kc-login')
      await page.waitForURL((u) => u.origin === new URL(APP).origin && !u.pathname.startsWith('/auth/'), { timeout: 30_000 })
      await page.evaluate(() => { location.hash = '#/plugin' })
      if (mode !== 'installed') await page.click('#plugin-tab-catalog', { timeout: 30_000 })
      await page.getByText(expected).locator('visible=true').first().waitFor({ timeout: 30_000 })
      if (mode === 'dialog') {
        await page.getByRole('button', { name: /^Thay nguồn cài đặt của/ }).locator('visible=true').last().click()
        await page.getByText('Thay nguồn cài đặt', { exact: true }).waitFor({ timeout: 30_000 })
      }
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(1000) // the page fades in while it loads
      const file = `${dir}/${label}-${width}.png`
      await page.screenshot({ path: file, timeout: 15_000 })
      console.log(`ok   ${label} ${width}px: thấy "${expected}" -> ${file}`)
    } catch (e) {
      failed++
      console.error(`FAIL ${label} ${width}px: ${e.message.split('\n')[0]}`)
    }
    await context.close()
  }
} finally { await browser.close() }
process.exit(failed ? 1 : 0)
