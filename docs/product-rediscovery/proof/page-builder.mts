// SPDX-License-Identifier: Apache-2.0
// Edit the pages of an application with the pointer, the keyboard and a finger, on the development host of the page builder.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/dev/page-builder.html'
type Block = { id: string; title?: string; action?: unknown; children?: Block[]; fields?: unknown }
// The page's own handle (app/web/dev/page-builder.ts), read inside evaluate and waitForFunction.
declare const builder: { workspace: { pages: { id: string; blocks: Block[] }[]; workflows: string[] }; edits: number }
const outline = (blocks: Block[]): string => blocks.map((b) => b.id + (b.children ? '(' + outline(b.children) + ')' : '')).join(' ')
async function start(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', ...options })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[Vue warn]')) { errors.push(m.text()); console.error(m.text()) } })
  return page
}
let page = await start()
const stored = async (id = 'home') => (await page.evaluate(() => builder.workspace.pages)).find((p) => p.id === id)
const shape = async (id = 'home') => outline((await stored(id)).blocks)
const edits = () => page.evaluate(() => builder.edits)
const by = (id: string) => page.locator('#' + id)
const box = async (id: string) => (await page.locator('[data-block="' + id + '"]').boundingBox())!
const focused = () => page.evaluate(() => document.activeElement?.id)
const capture = async (name: string) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows')
  if (!process.env.CAPTURE_DIR) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
}
// Press on a source, travel in steps, stop over a point; the caller lets go.
async function carry(from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 12 })
}
const middle = async (id: string) => { const b = (await by(id).boundingBox())!; return { x: b.x + 40, y: b.y + b.height / 2 } }
try {
  await page.goto(base)
  await by('pb-page-home').waitFor()
  assert.equal(await page.getByText('Tự sinh', { exact: true }).count(), 5)

  // Library to page, with the line in view; one drop is one change.
  await by('pb-tab-library').click()
  let tasks = await box('tasks')
  await carry(await middle('pb-add-section'), { x: tasks.x + 60, y: tasks.y + 14 })
  await page.locator('[data-drop-line]').waitFor()
  await capture('01-keo-tu-thu-vien')
  await page.mouse.up()
  await page.locator('[data-block="section"]').waitFor()
  assert.equal(await shape(), 'stats section() tasks records')
  assert.equal(await edits(), 1)

  // Into the empty container, then a block already on the page beside it.
  const section = await box('section')
  await carry(await middle('pb-add-text'), { x: section.x + 200, y: section.y + section.height / 2 })
  await page.mouse.up()
  await page.locator('[data-block="text"]').waitFor()
  assert.equal(await shape(), 'stats section(text) tasks records')
  const stats = await box('stats')
  const text = await box('text')
  await carry({ x: stats.x + 300, y: stats.y + 40 }, { x: text.x + 200, y: text.y + text.height - 7 })
  await page.mouse.up()
  await page.waitForFunction(() => builder.edits === 3)
  assert.equal(await shape(), 'section(text stats) tasks records')

  // Escape leaves everything as it was.
  tasks = await box('tasks')
  await carry(await middle('pb-add-divider'), { x: tasks.x + 60, y: tasks.y + 14 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.equal(await page.locator('[data-drop-line]').count(), 0)
  assert.equal(await edits(), 3)

  // Holding a block near the lower edge scrolls the page.
  const scrolled = () => page.locator('section[aria-label="Xem trang"] .overflow-auto').evaluate((el) => el.scrollTop)
  const view = (await page.locator('section[aria-label="Xem trang"] .overflow-auto').boundingBox())!
  await carry(await middle('pb-add-divider'), { x: view.x + 200, y: view.y + view.height - 8 })
  await page.waitForFunction(() => document.querySelector('section[aria-label="Xem trang"] .overflow-auto')!.scrollTop > 40)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.ok(await scrolled() > 40)

  // The keyboard alone: select, reorder, leave and enter a container, copy, remove. Focus follows the block.
  await by('pb-block-tasks').focus()
  await page.keyboard.press('Alt+ArrowDown')
  await page.waitForFunction(() => document.activeElement?.id === 'pb-block-tasks')
  assert.equal(await shape(), 'section(text stats) records tasks')
  assert.match(await page.locator('[aria-live]').first().innerText(), /Việc cần làm, vị trí 3 trên 3/)
  await page.keyboard.press('Alt+ArrowUp')
  await page.keyboard.press('Alt+ArrowRight')
  await page.waitForFunction(() => document.activeElement?.id === 'pb-block-tasks')
  assert.equal(await shape(), 'section(text stats tasks) records')
  await page.keyboard.press('Alt+ArrowLeft')
  await page.keyboard.press('Control+d')
  await page.waitForFunction(() => document.activeElement?.id === 'pb-block-tasks-2')
  assert.equal(await shape(), 'section(text stats) tasks tasks-2 records')
  await page.keyboard.press('Delete')
  await page.waitForFunction(() => document.activeElement?.id === 'pb-block-records')
  assert.equal(await shape(), 'section(text stats) tasks records')
  await page.keyboard.press('ArrowUp')
  await page.waitForFunction(() => document.activeElement?.id === 'pb-block-tasks')
  await page.keyboard.press('Enter')
  assert.equal(await focused(), 'pb-title')
  await capture('02-ban-phim')

  // Typing is one change, saved when another block is pressed.
  let before = await edits()
  await page.keyboard.type('Cần kiểm đếm')
  assert.equal(await edits(), before)
  const list = await box('records')
  await page.mouse.click(list.x + 30, list.y + 30)
  await page.waitForFunction((n) => builder.edits === n, before + 1)
  assert.equal((await stored()).blocks[1].title, 'Cần kiểm đếm')
  assert.equal(await by('pb-block-records').getAttribute('aria-current'), 'true')

  // The structure list takes the same drops.
  await by('pb-tab-tree').click()
  const row = (await by('pb-row-records').boundingBox())!
  const top = (await by('pb-row-section').boundingBox())!
  await carry({ x: row.x + 60, y: row.y + 18 }, { x: top.x + 60, y: top.y + 4 })
  await capture('03-cau-truc')
  await page.mouse.up()
  await page.waitForFunction((n) => builder.edits === n, before + 2)
  assert.equal(await shape(), 'records section(text stats) tasks')

  // The keys work from a row of the list as well, and stay there.
  await by('pb-row-tasks').focus()
  await page.keyboard.press('Alt+ArrowUp')
  await page.waitForFunction((n) => builder.edits === n && document.activeElement?.id === 'pb-row-tasks', before + 3)
  assert.equal(await shape(), 'records tasks section(text stats)')

  // A field is moved, renamed and hidden on top of the workflow; the page shows it at once.
  await by('pb-tab-pages').click()
  await by('pb-page-step-stage2').click()
  await page.locator('[data-block="summary"]').click({ position: { x: 200, y: 30 } })
  const grip = (await page.locator('[data-field="counted"] .cursor-grab').boundingBox())!
  const first = (await page.locator('[data-field="title"]').boundingBox())!
  await carry({ x: grip.x + 10, y: grip.y + 16 }, { x: grip.x + 10, y: first.y + 4 })
  await page.mouse.up()
  await by('pb-field-sku').fill('Mã')
  await by('pb-field-quantity-hide').click()
  await page.waitForFunction(() => !document.querySelector('[data-block="summary"]')!.textContent!.includes('Số lượng dự kiến'))
  assert.deepEqual((await stored('step-stage2')).blocks[0].fields, { order: ['counted'], hide: ['quantity'], labels: { sku: 'Mã' } })
  await capture('04-an-truong')
  await by('pb-field-sku').fill('${execution}')
  await by('pb-field-sku').blur()
  await by('pb-problem').waitFor()
  assert.equal(await by('pb-field-sku').inputValue(), 'Mã')

  // The real layout on each device.
  const wide = await box('summary')
  await by('pb-device-tablet').click()
  await by('pb-device-phone').click()
  await page.waitForTimeout(100)
  const narrow = await box('summary')
  assert.ok(narrow.width < 390 && wide.width > 600)
  await capture('05-dien-thoai')

  // Back to the generated page, and the parent's undo brings the edits back.
  await by('pb-to-page').click()
  await by('pb-reset').click()
  await page.waitForFunction(() => !builder.workspace.pages.some((p) => p.id === 'step-stage2'))
  await by('dev-undo').click()
  assert.ok(await stored('step-stage2'))

  // Columns sit side by side; a block behind a closed tab is opened from the structure list.
  await page.goto(base)
  await by('pb-tab-library').click()
  for (const id of ['columns', 'heading', 'text']) { await by('pb-add-' + id).click(); await page.locator('[data-block="' + id + '"]').waitFor() }
  assert.equal(await shape(), 'stats tasks records columns(heading text)')
  const [left, right] = [await box('heading'), await box('text')]
  assert.ok(left.x + left.width <= right.x)
  await carry({ x: left.x + 30, y: left.y + 14 }, { x: right.x + right.width - 30, y: right.y + 12 })
  await capture('11-cot')
  await page.mouse.up()
  await page.waitForFunction(() => builder.edits === 4)
  assert.equal(await shape(), 'stats tasks records columns(text heading)')
  await by('pb-block-columns').focus()
  await page.keyboard.press('Escape')
  await by('pb-add-end').click()
  await by('pb-add-tabs').click()
  await page.locator('[data-block="tabs"]').waitFor()
  await by('pb-inside-tabs').click()
  await by('pb-add-section').click()
  await page.locator('[data-block="section"]').waitFor()
  await by('pb-after').click()
  await by('pb-add-divider').click()
  await page.locator('[data-block="divider"]').waitFor()
  await page.locator('[data-block="section"]').waitFor({ state: 'hidden' })
  // A drop beside the open tab counts the closed one too.
  const divider = await box('divider')
  await carry(await middle('pb-add-text'), { x: divider.x + 300, y: divider.y + divider.height - 6 })
  await capture('13-canh-the-dang-mo')
  await page.mouse.up()
  await page.waitForFunction(() => builder.edits === 8)
  assert.equal(await shape(), 'stats tasks records columns(text heading) tabs(section() divider text-2)')
  await by('pb-tab-tree').click()
  await by('pb-row-section').click()
  await page.locator('[data-block="section"]').waitFor()
  assert.equal(await by('pb-block-section').getAttribute('aria-current'), 'true')
  await capture('12-the-chuyen')

  // A button starts a linked workflow and fills in its form, which is read when it is needed.
  await page.goto(base + '?as=admin')
  await by('pb-page-step-stage2').click()
  await by('pb-tab-library').click()
  await by('pb-add-button').click()
  await by('pb-action').click()
  await page.getByRole('option', { name: /^Bắt đầu/ }).click()
  await by('pb-workflow').click()
  await page.getByRole('option', { name: 'Bàn giao' }).click()
  await by('pb-map-title').click()
  await page.getByRole('option', { name: 'Mã hàng' }).click()
  await capture('14-goi-quy-trinh')
  assert.deepEqual((await stored('step-stage2')).blocks.at(-1).action, { kind: 'start', workflow: 'de-nghi-mua-sam', map: { title: 'sku' } })

  // Findings, repair and a page whose step is gone.
  await page.goto(base + '?state=broken')
  await by('pb-findings').waitFor()
  await capture('06-can-sua')
  await by('pb-repair').click()
  await page.waitForFunction(() => !builder.workspace.pages.some((p) => p.id === 'step-gone'))
  await page.getByRole('button', { name: 'Chọn thao tác cho nút.' }).click()
  await by('pb-action').click()
  await page.getByRole('option', { name: 'Mở một trang' }).click()
  await by('pb-findings').waitFor({ state: 'detached' })
  await page.goto(base + '?state=no-step')
  await page.getByText('chưa có bước nào do người xử lý').waitFor()
  await page.goto(base + '?state=readonly')
  await by('pb-block-stats').focus()
  await page.keyboard.press('Delete')
  await capture('07-chi-xem')
  assert.equal(await edits(), 0)

  // Inside the old look of the Canvas the page keeps the look employees see.
  await page.goto(base + '?legacy')
  await by('pb-page-home').waitFor()
  assert.match(await page.locator('[data-block="stats"]').evaluate((el) => getComputedStyle(el).fontFamily), /Be Vietnam Pro/)
  await page.close()

  // A phone with a finger: add with the button, move with the buttons and with the grip.
  page = await start({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await page.goto(base)
  await by('pb-add-end').tap()
  await capture('08-them-khoi-390')
  await by('pb-add-heading').tap()
  await page.locator('[data-block="heading"]').waitFor()
  assert.equal(await shape(), 'stats tasks records heading')
  await by('pb-up').tap()
  await page.waitForFunction(() => builder.edits === 2)
  assert.equal(await shape(), 'stats tasks heading records')
  await capture('09-xem-trang-390')
  await page.locator('section[aria-label="Xem trang"] .overflow-auto').evaluate((el) => { el.scrollTop = 0 })
  const handle = (await by('pb-block-heading').boundingBox())!
  const above = await box('tasks')
  const touch = await page.context().newCDPSession(page)
  const point = (x: number, y: number) => [{ x, y }]
  const from = { x: handle.x + 20, y: handle.y + 12 }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from.x, from.y) })
  for (let i = 1; i <= 10; i++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(from.x, from.y + (above.y + 20 - from.y) * i / 10) })
  await page.locator('[data-drop-line]').waitFor()
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForFunction(() => builder.edits === 3)
  assert.equal(await shape(), 'stats heading tasks records')
  // Chrome ignores a tap that starts while it still settles the fling of the last touch.
  await page.waitForTimeout(500)
  await by('pb-settings').tap()
  await by('pb-title').fill('Lô hàng hôm nay')
  await by('pb-title').blur()
  await capture('10-cai-dat-390')
  await by('pb-pane-page').tap()
  await page.getByRole('heading', { name: 'Lô hàng hôm nay' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Library drag, nesting, structure list, keyboard, fields, devices, reset, findings, view only, old Canvas look and touch passed.')
} catch (e) {
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/failed.png' })
  throw e
} finally { await browser.close() }
