// SPDX-License-Identifier: Apache-2.0
// The inbox, the catalog, my requests and tracking lead into applications, and stay as they were for a plain process.
// Run against the mock: (cd app && npx vite --mode mock --port 5196), then node with PLAYWRIGHT_PATH, CHROME_PATH and VITE_PORT.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const open = async (user: string, path: string) => { await page.goto('about:blank'); await page.goto(base + '/?as=' + user + '&instant#/' + path) }
const at = (pattern: RegExp) => page.waitForFunction((source: string) => new RegExp(source).test(location.hash), pattern.source)
const check = async (name: string) => {
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows')
  if (process.env.CAPTURE_DIR) { await page.waitForTimeout(350); await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png', fullPage: true }) }
}
try {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })

    // Inbox: narrowed to one application, a task opened and left returns to the same list.
    await open('nv', 'viec')
    await page.locator('.task-open').first().waitFor()
    await check('everyday-inbox-' + width)
    await open('nv', 'viec?quy-trinh=nhap-kho')
    const row = page.locator('.task-open').first()
    await row.waitFor()
    assert.equal(await page.locator('#open-app').getAttribute('href'), '#/ung-dung/nhap-kho')
    await check('everyday-inbox-app-' + width)
    await row.focus()
    await page.keyboard.press('Enter')
    await at(/^#\/viec\/wt-/)
    await page.getByRole('button', { name: 'Quay lại', exact: true }).first().click()
    await at(/^#\/viec\?quy-trinh=nhap-kho$/)
    await page.locator('#open-app').click()
    await at(/^#\/ung-dung\/nhap-kho$/)

    // Catalog: the application first, its own create label second.
    await open('nv', 'quy-trinh')
    await page.locator('#app-nhap-kho').waitFor()
    await check('everyday-catalog-' + width)
    await page.locator('#create-nhap-kho').click()
    await at(/^#\/ung-dung\/nhap-kho\/create$/)
    await open('nv', 'quy-trinh')
    await page.locator('#app-nhap-kho').click()
    await at(/^#\/ung-dung\/nhap-kho$/)

    // My requests: one application, its record page, and tracking still there.
    await open('nv', 'de-nghi?quy-trinh=nhap-kho')
    await page.locator('[id^="case-nhap-kho-"]').first().waitFor()
    assert.equal(await page.locator('[id^="case-"]').count(), await page.locator('[id^="case-nhap-kho-"]').count())
    await check('everyday-mine-' + width)
    await page.locator('[id^="track-nhap-kho-"]').first().click()
    await page.locator('#track-open-app').waitFor()
    await check('everyday-track-' + width)
    await page.locator('#track-open-app').click()
    await at(/^#\/ung-dung\/nhap-kho\/ho-so\/nhap-kho-/)
    await open('nv', 'de-nghi?quy-trinh=nhap-kho')
    await page.locator('[id^="case-nhap-kho-"]').first().click()
    await at(/^#\/ung-dung\/nhap-kho\/ho-so\/nhap-kho-/)

    // The focused list of one application.
    await open('nv', 'bang-cong-viec?mot=nhap-kho')
    await page.locator('#open-app').waitFor()
    await check('everyday-workbench-' + width)
    await open('nv&empty=1', 'viec?quy-trinh=nhap-kho')
    await page.getByText(/Không tìm thấy việc phù hợp/).waitFor() // this mock account has no process either, so no application is known
    await check('everyday-empty-' + width)

    // A process that declares no workspace: no trace of applications.
    await open('sv', 'de-nghi')
    await page.locator('[id^="case-"]').first().waitFor()
    assert.equal(await page.locator('#mine-app').count(), 0)
    await page.locator('[id^="case-"]').first().click()
    await at(/^#\/de-nghi\//)
    await page.getByText(/Lịch sử xử lý/).waitFor()
    assert.equal(await page.locator('#track-open-app').count(), 0)
    await open('sv', 'quy-trinh')
    await page.locator('[id^="create-"]').first().waitFor()
    assert.equal(await page.locator('[id^="app-"]').count(), 0)
    await check('everyday-plain-' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Inbox, catalog, my requests, tracking and the focused list follow the application; a plain process is unchanged.')
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(-900))
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/everyday-error.png' })
  throw e
} finally { await browser.close() }
