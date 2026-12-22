// SPDX-License-Identifier: Apache-2.0
// Exercise real employee actions in the inbox, a single workflow and bookmarked layouts.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const open = (user, path) => page.goto(base + '/?as=' + user + '&instant#/' + path)
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const task = () => button(/Tờ trình mua máy chiếu phòng B2.04.*Xem xét/)
const capture = async (name: string) => {
  if (process.env.CAPTURE_DIR) {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(350)
    await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
  }
}
const dialog = page.getByRole('dialog')
const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  for (const width of [1440,390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await open('ctsv&staff', 'viec')
    const row = page.locator('#open-task-staff-0')
    await row.waitFor()
    await noOverflow()
    await capture('01-hop-viec-' + width)
    // The text itself is clickable. Going back also works without a pointer.
    await row.getByText(/TS-001/).click()
    await page.locator('#f-lop').waitFor()
    await noOverflow()
    await button('Quay lại').click()
    await button(/Tiếp nhận học viên.*2 việc/).click()
    const first = page.locator('[data-job="task-staff-0"]')
    await first.waitFor()
    await noOverflow()
    assert.equal(await page.locator('#work-mode,#work-first,#work-second').count(), 0)
    await capture('02-quy-trinh-' + width)
    await first.focus()
    await page.keyboard.press('Enter')
    await page.locator('#f-lop').waitFor()
    assert.equal(await page.locator('[data-job]').count(), 0)
    await button('Hoàn thành').click()
    await page.locator('#f-lop').fill('K12')
    await page.locator('#f-soBuoi').fill('3')
    await noOverflow()
    await capture('03-xep-lop-' + width)
    await button('Hoàn thành').click()
    await page.locator('[data-job="task-staff-1"]').waitFor()
    assert.equal(await first.count(), 0)
    assert.ok(page.url().includes('mot=tuyen-sinh') && !page.url().includes('viec='))
    await capture('04-da-xong-' + width)
    if (process.env.CAPTURE_DIR) await page.waitForTimeout(4250)
    await page.locator('[data-job="task-staff-1"]').click()
    await page.locator('#f-lop').fill('K13')
    await page.locator('#f-soBuoi').fill('4')
    await button('Hoàn thành').click()
    await page.getByText(/không có việc đang chờ trong quy trình/).waitFor()
    await noOverflow()
    await page.getByRole('heading', { name: 'Tiếp nhận học viên' }).first().waitFor()
    await capture('05-het-viec-' + width)
    for (const kind of ['panel','dialog','page']) {
      await open('tp','bang-cong-viec?kieu=' + kind)
      await task().click()
      await button('Xác nhận').waitFor()
      await noOverflow()
      assert.equal(await dialog.count(), kind === 'dialog' ? 1 : 0)
      if (kind === 'dialog') {
        assert.equal(await page.locator('#app').evaluate(a => a.inert), true)
        await page.keyboard.press('Escape')
      } else {
        const current = page.locator('[data-job][aria-current="true"]')
        assert.equal(await current.count(), kind === 'page' ? 0 : 1)
        if (kind === 'panel' && width > 1100) {
          const row = await current.boundingBox()
          const heading = await page.locator('#work-heading').boundingBox()
          assert.ok(row && heading && row.x + row.width < heading.x)
        }
        await button('Về danh sách').click()
      }
      await task().waitFor()
      assert.ok(page.url().includes('kieu=' + kind))
    }
  }
  await open('ctsv&staff','bang-cong-viec?kieu=dialog')
  await button(/TS-001.*Nhập liệu/).click()
  await dialog.getByRole('button',{ name: /Hoàn thành|Xếp lớp/ }).last().waitFor()
  await page.locator('#f-lop').fill('K12')
  await page.locator('#f-soBuoi').fill('3')
  await button('Hoàn thành').click()
  await page.waitForFunction(() => !location.hash.includes('viec='))
  assert.equal(await button(/TS-001.*Nhập liệu/).count(), 0)
  await button(/TS-002.*Nhập liệu/).waitFor()
  await open('sv','bang-cong-viec?kieu=page')
  await button(/hoãn nghĩa vụ quân sự.*Bổ sung/).click()
  await button('Gửi bổ sung').waitFor()
  await open('sv','bang-cong-viec?mot=duyet-to-trinh&viec=task-tp1')
  await page.getByText(/không còn trong danh sách/).waitFor()
  assert.equal(await page.locator('#work-heading').count(), 0)
  await open('tp','viec/task-tp1')
  await button('Xác nhận').waitFor()
  assert.deepEqual(errors, [])
  console.log('Inbox, focused workflow, completion, page, panel, dialog, narrow layout, role-specific tasks, stale links and inbox detail passed.')
} catch(e) {
  console.error(page.url(),(await page.locator('body').innerText()).slice(-1200))
  throw e
} finally { await browser.close() }
