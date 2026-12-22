// SPDX-License-Identifier: Apache-2.0
// Task 11.02 in a real browser: the portal, the figures, the quick search and the administration all lead into applications.
// Run beside `npx vite --mode mock` with VITE_PORT, PLAYWRIGHT_PATH, CHROME_PATH and, for pictures, CAPTURE_DIR.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
const url = (as: string, path = '') => `http://127.0.0.1:${process.env.VITE_PORT || '5196'}/?as=${as}&instant#/${path}`

async function at(width: number) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
  page.on('pageerror', (e: Error) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  // A new account needs a new document, not only a new hash.
  const open = async (as: string, path = '') => { await page.goto('about:blank'); await page.goto(url(as, path)) }
  const shot = async (name: string) => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} is wider than ${width}px`)
    if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/${name}-${width}.png`, fullPage: true })
  }
  return { page, open, shot }
}
const numberIn = (text: string | null) => Number(/\d+/.exec(text ?? '')?.[0])

try {
  for (const width of [390, 1440]) {
    const { page, open, shot } = await at(width)
    // The list behind a figure holds exactly as many cases as the figure said.
    const matches = async (selector: string) => {
      const link = page.locator(selector).locator('visible=true').first()
      const said = numberIn(await link.innerText())
      await link.click()
      await page.waitForURL(/#\/ung-dung\/[^/?]+\?buoc=/)
      await page.locator('#so-dang-mo').waitFor({ state: 'detached' })
      const total = page.getByRole('status').filter({ hasText: /^\d+ / }).first()
      await total.waitFor()
      assert.equal(numberIn(await total.innerText()), said, selector)
    }

    await open('nv')
    await page.getByRole('heading', { level: 1, name: 'Ứng dụng của bạn' }).waitFor()
    await page.locator('[id^=app-main-]').first().waitFor()
    assert.match(await page.locator('[id^=app-main-]').first().innerText(), /^Xử lý \d+ việc/)
    await shot('portal-employee')
    await page.locator('[id^=app-main-]').first().click()
    await page.waitForURL(/#\/ung-dung\//)

    await open('admin')
    await page.locator('#apps-create').waitFor()
    await shot('portal-empty')
    await open('nv', 'van-hanh')
    await page.waitForURL(/#\/$/)

    await open('ql', 'tong-quan')
    const running = '[aria-label$="mở danh sách"]'
    await page.locator(running).locator('visible=true').first().waitFor()
    await shot('overview')
    await matches(running)
    await shot('list-running')

    await open('ql', 'van-hanh?quy-trinh=nhap-kho')
    await page.locator('#so-dang-mo').waitFor()
    await shot('operations')
    await matches('[id^=so-buoc-]')
    await shot('list-step')

    await open('nv', 'tong-quan')
    await page.keyboard.press('Control+k')
    const search = page.getByRole('combobox', { name: 'Tìm nhanh' })
    await search.fill('tao phieu')
    const first = page.getByRole('option').first()
    await first.waitFor()
    assert.match(await first.innerText(), /^Tạo /)
    await search.fill('bao cao')
    await page.getByRole('option', { name: /Báo cáo/ }).first().waitFor()
    await shot('quick-search')
    await page.keyboard.press('Enter')
    await page.waitForURL(/#\/ung-dung\/nhap-kho\/bao-cao/)

    await open('ql', 'quan-ly')
    await page.getByText('trang tự sắp xếp').locator('visible=true').first().waitFor()
    await shot('administration')
    await page.getByRole('button', { name: /^Giao diện/ }).locator('visible=true').first().click()
    await page.waitForURL(/xem=giao-dien/)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Portal, figures, quick search and administration lead into applications at 390 and 1440.')
} catch (e) {
  console.error(errors)
  throw e
} finally { await browser.close() }
