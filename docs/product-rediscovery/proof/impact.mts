// SPDX-License-Identifier: Apache-2.0
// Drive the ordinary Canvas route, using the in-memory dev:mock workspace.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openEarlierVersion } from './earlier-version.mts'
import { steady } from './steady.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
await steady(page)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const el = (id: string) => page.locator('#studio-' + id)
const click = (id: string) => el(id).click()
const go = async (id: string) => {
  await page.locator('[data-target="' + id + '"]').first().click()
  await page.locator('#studio-' + id + ':focus').waitFor()
}
async function review(blocked: boolean) {
  await click('review')
  await el('result').waitFor()
  assert.equal(await el('publish').isDisabled(), blocked)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
}
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve')
  await openEarlierVersion(page)
  await review(true)
  assert.equal(await page.locator('[data-impact=block] li').count(), 4)
  assert.match(await page.locator('li', { has: page.locator('[data-target=manager]') }).innerText(), /Chưa chọn nhóm/)
  await go('manager')
  for (const name of ['manager', 'starter', 'handler']) await el(name).selectOption('ctsv')
  await el('local').check()
  await review(false)
  await click('publish')
  await page.getByText('Đang dùng bản 2', { exact: true }).waitFor()
  console.log('Initial publication, role guard and navigation passed')
  await el('button').fill('Xác nhận xếp lớp')
  await click('reorder')
  await click('fields')
  await el('field-phone').fill('Số liên hệ')
  await el('field-lop').fill('Lớp đăng ký')
  await el('caption-lop').fill('Nhóm học')
  await click('roles')
  await el('handler').selectOption('giang-vien')
  await el('scope').selectOption('all')
  await review(false)
  assert.equal(await page.locator('[data-impact=automatic] [data-target=field-phone]').count(), 2)
  assert.equal(await page.locator('[data-impact=preserved] [data-target=caption-lop]').count(), 1)
  assert.equal(await page.locator('[data-impact=warning] li').count(), 1)
  const phoneRows = page.locator('[data-impact=automatic] li', { has: page.locator('[data-target=field-phone]') })
  assert.match(await phoneRows.first().innerText(), /Cán bộ Công tác sinh viên/)
  assert.match(await phoneRows.last().innerText(), /Giảng viên/)
  await go('caption-lop')
  assert.equal(await el('caption-lop').inputValue(), 'Nhóm học')
  await review(false)
  await go('button')
  assert.equal(await el('button').inputValue(), 'Xác nhận xếp lớp')
  await review(false)
  await go('field-phone')
  assert.equal(await el('field-phone').inputValue(), 'Số liên hệ')
  await el('caption-lop').fill('')
  await review(false)
  assert.equal(await page.locator('[data-impact=automatic] [data-target=field-lop]').count(), 1)
  await click('publish')
  await page.getByText('Đang dùng bản 3', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Field, action, role and page edits, override removal and second publication passed')
  // The standalone mock deliberately shares no data between browser contexts.
  if (process.env.STUDIO_CONNECTED === '1') {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    await phone.goto('http://127.0.0.1:' + process.env.VITE_PORT + '/?as=ctsv&instant#/viec')
    await phone.getByRole('button', { name: /^Ghi danh học viên/ }).first().click()
    await phone.getByLabel(/Số liên hệ/).fill('0900000000')
    await phone.getByRole('dialog').getByRole('button', { name: 'Tìm học viên' }).click()
    await phone.locator('#enroll-name').waitFor()
    await phone.locator('#enroll-fee').waitFor()
    assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await phone.keyboard.press('Escape')
    await phone.locator('#enroll-phone').waitFor({ state: 'detached' })
    console.log('Active intake labels on mobile and keyboard dismissal passed')
  }
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-850))
  throw error
} finally { await browser.close() }
