// SPDX-License-Identifier: Apache-2.0
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
const writes: string[] = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', msg => { if (msg.text().startsWith('[mock] POST')) writes.push(msg.text()) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=ctsv&instant&'
const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  for (const [width, target, expected] of [[390, 'catalog', 'quy-trinh'], [768, 'tasks', 'viec'], [1440, 'workbench', 'bang-cong-viec']] as const) {
    await page.setViewportSize({ width, height: 844 })
    const start = width === 390 ? 'bang-cong-viec?kieu=dialog' : 'viec/task-staff-0'
    await page.goto(base + 'staff&afterSubmit=' + target + '#/' + start)
    if (width === 390) await page.getByRole('button', { name: /TS-001.*Nhập liệu/ }).click()
    const submit = page.getByRole('button', { name: 'Hoàn thành', exact: true })
    await submit.waitFor()
    writes.length = 0
    await noOverflow()
    await submit.click()
    assert.equal(writes.length, 0)
    await page.locator('#f-lop').fill('K12')
    await page.locator('#f-soBuoi').fill('3')
    await submit.click()
    await page.waitForFunction(path => location.hash.split('?')[0] === '#/' + path, expected)
    await submit.waitFor({ state: 'detached' })
    await page.reload({ waitUntil: 'networkidle' })
    await noOverflow()
    assert.equal(writes.filter(w => w.includes('/tasks/task-staff-0')).length, 1)
  }
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto(base + 'dv=cho#/lay-so/ho-tich')
  await page.locator('#cd-cccd').fill('079075001234')
  await page.locator('#cd-hoTen').fill('Trần Thị Bình')
  await page.locator('label:has(input[value="ket-hon"])').click()
  await noOverflow()
  writes.length = 0
  await page.getByRole('button', { name: 'Lấy số thứ tự' }).click()
  await page.locator('[data-so]').waitFor()
  await noOverflow()
  await page.reload({ waitUntil: 'networkidle' })
  assert.equal(await page.locator('#cd-cccd').inputValue(), '')
  assert.equal(writes.length, 1)
  assert.deepEqual(errors, [])
  console.log('Validation, single writes, three destinations, reload and kiosk reset passed.')
} catch (e) {
  console.error(page.url(), writes, errors, (await page.locator('body').innerText()).slice(-800))
  throw e
} finally { await browser.close() }
