// SPDX-License-Identifier: Apache-2.0
// Task 11.02 in a real browser: Trang chính, the figures, the quick search and the administration all lead into applications.
// Run beside `npx vite --mode mock` with VITE_PORT, PLAYWRIGHT_PATH, CHROME_PATH and, for pictures, CAPTURE_DIR.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
const url = (as: string, path = '', count?: number) => `http://127.0.0.1:${process.env.VITE_PORT || '5196'}/?as=${as}&instant${count === undefined ? '' : '&ungdung=' + count}#/${path}`

async function at(width: number) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' })
  page.on('pageerror', (e: Error) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  // A new account needs a new document, not only a new hash.
  const open = async (as: string, path = '', count?: number) => { await page.goto('about:blank'); await page.goto(url(as, path, count)) }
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
    await page.getByRole('heading', { level: 1, name: /^Chào / }).waitFor()
    // Work first, then the applications, the one with the most waiting work at the head.
    assert.ok((await page.locator('#needs').boundingBox())!.y < (await page.locator('#apps').boundingBox())!.y)
    assert.ok(numberIn(await page.locator('#apps a').first().innerText()) > 0)
    await shot('home-employee')
    await page.locator('#apps a').first().click()
    await page.waitForURL(/#\/ung-dung\//)

    await open('admin')
    await page.locator('#needs').waitFor()
    assert.equal(await page.locator('#apps').count(), 0)
    await shot('home-no-application')
    await open('nv', 'van-hanh')
    await page.waitForURL(/#\/$/)

    await open('ql', 'tong-quan')
    const running = 'a[aria-label$="mở danh sách"]'
    await page.locator(running).locator('visible=true').first().waitFor()
    await shot('overview')
    // The list behind a result holds that many cases.
    for (const [label, title] of [['Hoàn thành, Nhập kho', 'Hoàn thành · Nhập kho'], ['Hoàn thành, Nghỉ phép', 'Hoàn thành · Nghỉ phép']]) {
      const figure = page.getByRole('button', { name: new RegExp('^' + label) }).locator('visible=true')
      const said = numberIn((await figure.getAttribute('aria-label'))!.split(': ')[1])
      assert.ok(said > 0, label)
      await figure.click()
      const box = page.getByRole('dialog')
      await box.getByText(title).first().waitFor()
      await box.getByRole('listitem').first().waitFor()
      assert.equal(await box.getByRole('list').last().getByRole('listitem').count(), said, label)
      await shot('source-' + (label.endsWith('kho') ? 'nhap-kho' : 'nghi-phep'))
      await box.getByRole('button', { name: 'Đóng' }).last().click()
      await box.waitFor({ state: 'detached' })
    }
    await matches(running)
    await shot('list-running')

    await open('ql', 'van-hanh?quy-trinh=nhap-kho&xem=cot')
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
    await page.getByRole('heading', { name: 'Quản lý quy trình' }).waitFor()
    await page.getByRole('button', { name: /^Thao tác khác với/ }).locator('visible=true').first().waitFor()
    await shot('administration')
    await page.getByRole('button', { name: /^Thao tác khác với/ }).locator('visible=true').first().click()
    await page.getByRole('menuitem', { name: 'Sửa giao diện' }).click()
    await page.waitForURL(/xem=giao-dien/)

    // The same screens for someone with no application, one, and many.
    for (const count of [0, 1, 15]) {
      const seen = (text: string | RegExp) => page.getByText(text).locator('visible=true').first().waitFor()
      await open('nv', '', count)
      if (count) await page.locator('#apps a').first().waitFor()
      else await page.locator('main h2').first().waitFor()
      assert.equal(await page.locator('#apps a').count(), Math.min(count, 8))
      await shot(`home-${count}`)
      await open('ql', 'tong-quan', count)
      await seen(count ? /đang xử lý/i : 'Bạn chưa phụ trách ứng dụng nào')
      await shot(`overview-${count}`)
      await open('ql', 'van-hanh', count)
      await seen(count ? 'Đang xử lý' : 'Bạn chưa theo dõi quy trình nào.')
      await shot(`operations-${count}`)
      await open('ql', 'quan-ly', count)
      await (count ? page.getByRole('button', { name: /^Thao tác khác với/ }).locator('visible=true').first() : page.getByText('Chưa có quy trình nào')).waitFor()
      await shot(`administration-${count}`)
      await open('nv', 'de-nghi', count)
      await page.locator('main h1').waitFor({ state: 'attached' })
      await page.waitForLoadState('networkidle')
      await page.keyboard.press('Control+k')
      await page.getByRole('option').first().waitFor()
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/search-${count}-${width}.png` })
      await page.keyboard.press('Escape')
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Trang chính, figures, quick search and administration lead into applications at 390 and 1440.')
} catch (e) {
  console.error(errors)
  throw e
} finally { await browser.close() }
