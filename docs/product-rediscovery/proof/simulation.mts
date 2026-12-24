// SPDX-License-Identifier: Apache-2.0
// Canvas in the local mock workspace. The API tests cover actual checkpoints and the isolated receiver.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const click = (id: string) => page.locator('#' + id).click()
const dialog = page.getByRole('dialog')
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve/de-nghi-mua-sam')
  await click('c-try')
  await page.locator('[id^=try-run-]').first().click()
  await click('try-inspect')
  await dialog.getByRole('button', { name: /^\d+ Trưởng đơn vị duyệt / }).first().click()
  const option = page.locator('#try-option')
  await option.selectOption('tu-choi')
  await click('try-step')
  await dialog.getByText(/Đã chạy riêng/).waitFor()
  assert.equal(await option.inputValue(), 'tu-choi')
  assert.match(await dialog.innerText(), /Bước này đọc[\s\S]+Bước này ghi thêm[\s\S]+Từ chối/)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#try-visit').waitFor()
  await click('try-continue')
  await dialog.getByText(/Đã đến bước/).waitFor()
  assert.equal(await dialog.evaluate((el: HTMLElement) => el.scrollWidth <= el.clientWidth && el.querySelector('fieldset')!.scrollWidth <= el.clientWidth), true)
  assert.equal(await option.inputValue(), 'tu-choi')
  await option.selectOption('duyet')
  await click('try-continue')
  await dialog.getByText(/Đã đến bước “Đã cấp văn bản”/).waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('try-reset')
  assert.equal(await page.locator('#try-inspect').count(), 0)
  await click('try-all')
  await page.locator('#try-coverage').waitFor()
  assert.deepEqual(errors, [])
  console.log('Single step, alternative decision, continuation, 390px layout, Escape, reset and batch passed.')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-1100))
  throw error
} finally { await browser.close() }
