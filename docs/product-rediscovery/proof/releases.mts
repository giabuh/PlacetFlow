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
async function review(blocked: boolean) {
  await click('review')
  await el('result').waitFor()
  assert.equal(await el('publish').isDisabled(), blocked)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
}
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve')
  const creating = process.env.STUDIO_CONNECTED === '1' ? page.waitForResponse(r =>
    r.url().endsWith('/studio-proof/admin/admin/studio') && r.request().method() === 'POST') : null
  await openEarlierVersion(page)
  const id = creating ? (await (await creating).json()).id : null
  await click('roles')
  for (const name of ['manager', 'starter', 'handler']) await el(name).selectOption('ctsv')
  await el('local').check()
  await review(false)
  await click('publish')
  const active = (version: number) => page.getByText('Đang dùng bản ' + version, { exact: true }).waitFor()
  await active(2)
  await click('roles')
  await el('local').uncheck()
  await click('page')
  await el('mobile').selectOption('soBuoi')
  await review(false)
  assert.match(await el('publish').innerText(), /điện thoại/)
  await el('scope').selectOption('all')
  await page.getByText('Chưa đưa vào sử dụng được', { exact: true }).waitFor()
  assert.equal(await el('publish').isDisabled(), true)
  await el('scope').selectOption('mobile')
  await page.getByText('Có thể đưa vào sử dụng', { exact: true }).waitFor()
  await click('publish')
  await active(3)
  await click('roles')
  assert.equal(await el('local').isChecked(), false)
  await click('page')
  await el('heading').fill('Chọn lịch học')
  await review(false)
  assert.match(await el('publish').innerText(), /trang xếp lớp/)
  await click('publish')
  await active(4)
  const resize = (width: number) => page.setViewportSize({ width, height: 844 })
  await resize(390)
  await click('history')
  await click('restore-2')
  assert.equal(await page.evaluate(() => Array.from(document.querySelectorAll('[role=dialog], [role=dialog] > div'))
    .every(el => el.scrollWidth <= el.clientWidth + 1)), true)
  await click('rollback')
  await active(2)
  await click('page')
  assert.equal(await el('heading').inputValue(), 'Chọn lịch học')
  await click('history')
  await click('restore-4')
  await click('rollback')
  await active(4)
  console.log('Scope proposal, blocking full publication, mobile and page releases, history and retained draft passed.')
  if (process.env.STUDIO_CONNECTED === '1') {
    const url = 'http://127.0.0.1:' + process.env.VITE_PORT
    const data = async (path: string, body?: object) => {
      const res = await page.request.fetch(url + '/studio-proof/ctsv' + path, { method: body ? 'POST' : 'GET', data: body })
      assert.ok(res.ok(), await res.text())
      return res.json()
    }
    const form = (await data('/studio')).find(item => item.id === id)
    const enrolled = await data('/studio/' + form.id + '/enroll', { revision: 4, request: crypto.randomUUID(),
      name: 'Anh', fee: 123400, phone: '0900000000', create: true })
    const task = (await data('/tasks')).find(t => t.title.includes(enrolled.id.slice(0, 8)))
    await page.goto(url + '/?as=ctsv&instant#/viec')
    await page.locator('#open-' + task.id).click()
    await page.locator('#f-soBuoi').waitFor()
    const first = () => page.locator('#f-soBuoi,#f-lop').first().getAttribute('id')
    assert.equal(await first(), 'f-soBuoi')
    await page.locator('#f-lop').fill('A1')
    await resize(759)
    assert.equal(await first(), 'f-soBuoi')
    await resize(760)
    await page.waitForFunction(() => document.querySelector('#f-soBuoi,#f-lop')?.id === 'f-lop')
    assert.equal(await page.locator('#f-lop').inputValue(), 'A1')
    console.log('Employee field order follows viewport and retains the typed value.')
  }
  assert.deepEqual(errors, [])
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-850))
  throw error
} finally { await browser.close() }
