// SPDX-License-Identifier: Apache-2.0
// The two settings that used to need JSON: the register each case is saved to, and pages shared as a file. On the Canvas, over
// the in-memory mock, with no register, one and fifty.
//   (cd app && npx vite --mode mock --port 5311 --host 127.0.0.1)
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5311')
async function start(width = 1440, height = 900) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', acceptDownloads: true })
  page.setDefaultTimeout(12000)
  // The dev server reloads the page when anybody saves a file, which loses the draft. It is not told.
  await page.routeWebSocket(() => true, () => {})
  page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
  page.on('console', (m) => { if (m.text().includes('[Vue warn]')) { errors.push(m.text()); console.error(m.text()) } })
  return page
}
let page = await start()
const by = (id: string) => page.locator('#' + id)
const submit = () => page.getByRole('dialog').locator('button[type=submit]')
const capture = async (name: string) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow: ' + name)
  const dialog = page.getByRole('dialog')
  if (await dialog.count()) assert.ok(await dialog.first().evaluate((el) => [...el.children].every((c) => c.scrollWidth <= c.clientWidth)), 'overflow in the dialog: ' + name)
  if (!process.env.CAPTURE_DIR) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
}
const choose = async (id: string, option: string) => { await by(id).click(); await page.getByRole('option', { name: option, exact: true }).click() }
const group = async (id: string) => { await by(id + '-q').click(); await page.keyboard.press('Enter') }
// A fresh application from a template, on its interface side. A new window has no draft left from the one before.
async function draft(template: string, registers: number) {
  await page.close()
  page = await start()
  await page.goto(base + '/?as=admin&instant&so-luong=' + registers + '#/khung-ve')
  await by('start-app-' + template).click()
  await by('app-some').check()
  await group('app-starter')
  await by('app-one-group').check()
  await group('app-shared')
  await submit().click()
  await by('c-view-app').click()
  await by('app-settings').waitFor()
}
const openLink = async () => { await by('app-settings').click(); await by('app-record').scrollIntoViewIfNeeded() }
try {
  // No register: how to make one.
  await draft('nhap-kho', 0)
  await openLink()
  assert.equal(await by('record-new').getAttribute('href'), '#/so-du-lieu')
  await capture('01-chua-co-so')

  // One register: nothing is stored before the code, a required column says so where it is, undo takes back one edit at a time.
  await draft('nhap-kho', 1)
  await openLink()
  await by('record-pick').click()
  await page.getByRole('button', { name: /Hàng trong kho/ }).click()
  await page.getByText('Chưa lưu.').waitFor()
  await capture('02-chon-ma')
  await choose('record-code', 'Mã hàng')
  await by('record-remove').waitFor()
  assert.match(await by('record-column-0').innerText(), /Mã hàng/)
  assert.match(await by('record-column-1').innerText(), /Số lượng dự kiến/)
  await capture('03-da-lien-ket')
  await by('app-settings-done').click()
  await by('c-undo').click()
  await openLink()
  await by('record-pick').waitFor()
  assert.equal(await by('record-code').count(), 0)
  await by('app-settings-done').click()
  await by('c-redo').click()

  // Fifty registers: search, reasons, long names, and an error at its own control that also shows outside the settings.
  await draft('nhap-kho', 50)
  await openLink()
  await by('record-pick').click()
  await capture('04-nhieu-so')
  await by('record-search').fill('vi tri')
  const parent = page.locator('[id^="record-book-"]')
  assert.equal(await parent.count(), 1)
  assert.ok(await parent.isDisabled())
  await by('record-search').fill('phong khac')
  await page.getByText('Bạn không quản lý sổ này.').waitFor()
  await capture('05-so-khong-dung-duoc')
  await by('record-search').fill('khong co')
  await page.getByText('Không có sổ nào khớp').waitFor()
  await by('record-search').fill('vat tu')
  await page.getByRole('button', { name: /Danh mục vật tư/ }).click()
  await choose('record-code', 'Mã hàng')
  assert.match(await by('record-column-1-error').innerText(), /bắt buộc/)
  await capture('06-loi-tai-cot')
  await page.setViewportSize({ width: 820, height: 1100 })
  await by('app-record').scrollIntoViewIfNeeded()
  await capture('07-may-tinh-bang')
  await by('app-settings-done').click()
  await capture('08-bao-ngoai-thiet-lap')
  await by('app-record-open').click()
  await page.waitForFunction(() => document.activeElement?.id === 'app-record')
  await choose('record-column-1', 'Mã hàng')
  await by('record-column-1-error').waitFor({ state: 'detached' })
  await by('record-remove').click()
  await by('record-pick').waitFor()
  await by('app-settings-done').click()
  assert.equal(await by('app-record-open').count(), 0)
  console.log('Register link passed')

  // A page leaves as a file, without what belongs to this application.
  await draft('nhap-kho', 1)
  await by('pb-share').click()
  await capture('09-luu-lam-mau')
  const [file] = await Promise.all([page.waitForEvent('download'), submit().click()])
  assert.equal(file.suggestedFilename(), 'resource.json')
  const saved = readFileSync(await file.path())
  assert.equal(JSON.parse(saved.toString()).kind, 'page')
  await by('pb-page-create').click()
  await by('pb-share').click()
  assert.ok(await submit().isDisabled())
  await capture('10-khong-co-gi-de-chia-se')
  await page.keyboard.press('Escape')

  // A stranger's file, first broken, then one whose fields this workflow does not all have.
  await draft('tuyen-dung', 1)
  await by('pb-use-layout').click()
  await capture('11-chon-tep')
  const give = (body: string | Buffer, name = 'resource.json') => by('pb-layout-file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) })
  await give('{')
  await page.getByText('Tệp bị hỏng').waitFor()
  await give('{"format":"placetflow-resource/2"}')
  await page.getByText('phiên bản PlacetFlow mới hơn').waitFor()
  await capture('12-ban-moi-hon')
  const layout = { format: 'placetflow-resource/1', kind: 'page', id: 'theo-doi', version: '1.2.0', title: 'Theo dõi hằng ngày của toàn bộ các đơn vị trực thuộc', use: 'page', blocks: [
    { id: 'a', type: 'text', text: '<img src=x onerror="window.hit=1"> Xem việc đang chờ trước, rồi mới xem tổng.' },
    { id: 'b', type: 'columns', children: [{ id: 'c', type: 'stats', title: 'Tổng giá trị', measure: { sum: 'gia_tri' } }, { id: 'd', type: 'chart', measure: { by: 'field', field: 'khu_vuc' } }] },
    { id: 'e', type: 'records', view: 'table', fields: { order: ['title', 'khu_vuc'], labels: { khu_vuc: 'Khu vực phụ trách chính của người gửi' } } },
    { id: 'f', type: 'register' }] }
  await give(JSON.stringify(layout))
  await page.getByText('Có trong mẫu').waitFor()
  assert.equal(await page.getByRole('dialog').locator('img').count(), 0)
  await capture('13-ghep-muc')
  const first = by('pb-match-1')
  await first.click()
  await page.getByRole('listbox').getByRole('option').nth(1).click()
  await page.setViewportSize({ width: 820, height: 1100 })
  await capture('14-ghep-muc-may-tinh-bang')
  await page.setViewportSize({ width: 1440, height: 900 })
  await submit().click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('[id^="pb-page-page"][aria-current="page"]').waitFor()
  assert.equal(await page.evaluate(() => (window as unknown as { hit?: number }).hit), undefined)
  await capture('15-trang-moi')
  await by('c-undo').click()
  await page.locator('[id^="pb-page-page"]').waitFor({ state: 'detached' })

  // The page saved above, in another workflow.
  await by('pb-use-layout').click()
  await give(saved)
  await submit().click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('[id^="pb-page-page"][aria-current="page"]').waitFor()
  assert.deepEqual(errors, [])
  console.log('Shared page layouts passed')
} catch (e) {
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/failed.png' })
  throw e
} finally { await browser.close() }
