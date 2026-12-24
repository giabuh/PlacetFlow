// SPDX-License-Identifier: Apache-2.0
// One application from its template to a second release and back, on the Canvas over the in-memory mock.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
await steady(page)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const by = (id: string) => page.locator('#' + id)
const button = (name: string) => page.getByRole('button', { name, exact: true })
const submit = () => page.getByRole('dialog').locator('button[type=submit]')
const capture = async (name: string) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow: ' + name)
  if (!process.env.CAPTURE_DIR) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
}
const group = async (id: string) => { await by(id + '-q').click(); await page.keyboard.press('Enter') }
const setting = async (label: string) => {
  await by('app-settings').click()
  await by('app-create').fill(label)
  await by('app-create').press('Tab')
  await page.keyboard.press('Escape')
}
const more = async (item: string) => { await by('c-more').click(); await page.locator('[data-item=' + item + ']').click() }
// What people do next, and nothing left to put into use.
const done = async () => {
  await by('in-use-copy').waitFor()
  await page.getByRole('dialog').getByRole('button', { name: 'Xong', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await by('c-app-publish').isDisabled(), true)
}
const active = (n: number) => page.locator('li', { hasText: 'Đang dùng' }).filter({ hasText: new RegExp('^\\s*Bản ' + n + '\\s') }).waitFor()
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve')
  await by('start-app-nhap-kho').click()
  await by('app-some').check()
  await group('app-starter')
  await by('app-one-group').check()
  await group('app-shared')
  await submit().click()
  await by('c-app-publish').waitFor()
  // The toolbar stays on one row while the draft status shows.
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const row = await by('c-app-publish').evaluate((el) => el.closest('.border-b')!.getBoundingClientRect().height)
    assert.ok(row < 64, 'toolbar wraps at ' + width + ': ' + row)
  }
  await capture('01-ban-nhap')

  await by('c-view-app').click()
  await setting('Nhận hàng')
  // The answer to that change arrives in the middle of this name, and must not take back what is typed.
  await by('pb-page-title').fill('')
  await page.keyboard.type('Kho hàng tổng', { delay: 120 })
  await page.keyboard.press('Tab')
  assert.equal(await by('pb-page-title').inputValue(), 'Kho hàng tổng')
  await by('c-app-publish').click()
  await by('app-report').waitFor()
  // The whole process in sentences and where every case ends, before anybody can send it.
  await page.getByText('Quy trình sẽ chạy như sau').waitFor()
  await page.getByText(/Đã thử \d+ trường hợp, tất cả đều đi tới kết quả/).waitFor()
  await capture('02-lan-dau')
  assert.equal(await by('app-scope-page').count(), 0)
  await submit().click()
  await done()
  assert.match(page.url(), /ung-dung=/)
  console.log('First publication passed')

  await setting('Nhận hàng mới')
  await by('c-app-publish').click()
  await by('app-report').waitFor()
  assert.equal(await by('app-scope-page').isChecked(), true, 'a page-only edit suggests the page scope')
  await by('app-scope-all').click()
  await page.locator('#app-scope-all:checked').waitFor()
  await by('app-scope-page').click()
  await page.locator('#app-scope-page:checked').waitFor()
  await capture('03-chi-giao-dien')
  await submit().click()
  await done()
  await more('history')
  await active(2)
  assert.match(await page.getByRole('dialog').innerText(), /Khác bản trước: đổi giao diện/)
  console.log('Interface-only publication passed')

  await by('app-use-1').click()
  await by('app-use-yes').waitFor()
  await capture('04-dung-lai')
  await by('app-use-yes').click()
  await active(1)
  await capture('05-lich-su')
  await by('app-history-close').click()
  console.log('Rollback passed')

  await more('import')
  await by('imp-pack').click()
  await by('app-pack-version').fill('1.1.0')
  await capture('06-xuat-goi')
  // The text that leaves is read first, then the file is made.
  await submit().click()
  await by('app-pack-text').getByText('Kiểm đếm', { exact: true }).waitFor()
  await capture('06b-noi-dung-goi')
  const [file] = await Promise.all([page.waitForEvent('download'), submit().click()])
  assert.equal(file.suggestedFilename(), 'application.json')
  const made = JSON.parse(readFileSync(await file.path(), 'utf8'))
  assert.deepEqual([made.format, made.id, made.version], ['placetflow-application/3', 'nhap-kho', '1.1.0'])
  console.log('Package export passed')

  const exported = await file.path()

  // Within one mock session: the list of processes knows the application, and its address opens it.
  const id = /ung-dung=([^&]+)/.exec(page.url())![1]
  await page.evaluate(() => { location.hash = '#/viec' })
  await by('c-app-publish').waitFor({ state: 'detached' })
  await page.evaluate(() => { location.hash = '#/khung-ve' })
  await capture('07-bat-dau')
  await by('start-import').click()
  await by('start-install').click()
  await by('install-file').setInputFiles({ name: 'application.json', mimeType: 'application/json', buffer: readFileSync(exported) })
  const next = page.getByRole('dialog').locator('button[type=submit]:enabled')
  await next.click()
  await by('install-shared-q').click()
  await page.keyboard.press('Enter')
  await by('install-fill').click()
  await capture('08-cai-goi')
  await next.click()
  await next.click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await by('c-app-save').click()
  await by('c-more').waitFor()
  assert.ok(!page.url().includes(id), 'an installed package is a new application')
  console.log('Installation as a new draft passed')
  await page.evaluate(() => { location.hash = '#/viec' })
  await by('c-app-save').waitFor({ state: 'detached' })
  await page.evaluate(() => { location.hash = '#/quan-ly' })
  await page.locator(`a[href*="${id}"]`).first().click()
  await by('c-more').waitFor()
  assert.match(page.url(), /ung-dung=/)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => { location.hash = '#/viec' })
  await by('c-more').waitFor({ state: 'detached' })
  await page.evaluate((at) => { location.hash = '#/khung-ve?ung-dung=' + at }, id)
  await page.getByRole('article', { name: /^Bước 2\./ }).waitFor()
  await by('c-view-app').click()
  await by('app-settings').waitFor()
  await page.waitForTimeout(500)
  await capture('09-dien-thoai')
  await page.setViewportSize({ width: 1440, height: 900 })
  console.log('List, address and phone view passed')

  // The exported package comes back as a new draft, whose first publication breaks half way and is then completed.
  await page.goto(page.url().split('?')[0] + '?as=admin&instant&interrupt#/khung-ve')
  await by('start-import').click()
  await by('start-install').click()
  await by('install-file').setInputFiles({ name: 'application.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(made)) })
  await page.getByRole('dialog').getByText('Nhập kho').first().waitFor()
  await capture('09-cai-goi')
  await submit().click()
  // The person who installs has to be in the managing group.
  for (const s of made.slots) {
    await by('install-slot-' + s.id + '-q').fill(s.use.includes('Quản lý') ? 'Công tác' : '')
    await group('install-slot-' + s.id)
  }
  await capture('10-cai-nhom')
  while (await page.getByRole('dialog').count()) { await submit().click(); await page.waitForTimeout(300) }
  await by('c-app-publish').click()
  await by('app-report').waitFor()
  await submit().click()
  await by('app-recover').waitFor()
  await capture('11-dang-do')
  await by('app-recover').click()
  await active(1)
  await by('app-recover').waitFor({ state: 'detached' })
  await capture('12-hoan-tat')
  assert.deepEqual(errors, [])
  console.log('Install and recovery passed')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-850))
  throw error
} finally { await browser.close() }
