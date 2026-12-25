// SPDX-License-Identifier: Apache-2.0
// The work of one person in the browser: the list, one case after another without going back, each kind of decision, several at once, what
// was handled, work that arrives meanwhile, and the addresses of the old page by process.
// Run against the mock: (cd app && npx vite --mode mock --port 5196), then node with PLAYWRIGHT_PATH, CHROME_PATH and VITE_PORT.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
await steady(page)
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
page.on('console', (m) => { if (m.text().includes('[Vue warn]')) errors.push(m.text()) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const open = async (user: string, path: string) => { await page.goto('about:blank'); await page.goto(base + '/?as=' + user + '&instant#/' + path) }
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const at = (pattern: RegExp) => page.waitForFunction((source: string) => new RegExp(source).test(location.hash), pattern.source)
const sheet = page.getByRole('dialog')
const note = page.locator('#vua-xong')
const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url() + ' overflows')
const focused = () => page.evaluate(() => document.activeElement?.id ?? '')
const capture = async (name: string) => {
  await noOverflow()
  if (!process.env.CAPTURE_DIR) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
}
try {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })

    // A step to fill in, with the keyboard alone: the arrows choose the row, Enter opens it, what is missing is said, the next one is offered.
    await open('ctsv&staff', 'viec')
    await page.locator('#open-task-staff-1').focus()
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'open-task-staff-0')
    await page.keyboard.press('Home')
    assert.equal(await focused(), 'open-task-staff-1')
    await page.keyboard.press('Enter')
    await page.locator('#f-lop').waitFor()
    await page.getByRole('heading', { level: 1, name: /TS-002/ }).waitFor()
    await button('Hoàn thành').click()
    assert.match(page.url(), /task-staff-1/, 'nothing is sent while something is missing')
    await page.locator('#f-lop').fill('K12')
    await page.locator('#f-soBuoi').fill('3')
    await capture('01-buoc-dien-' + width)
    await page.keyboard.press('Enter')
    await note.getByText(/Đã hoàn thành/).waitFor()
    await at(/^#\/viec$/)
    assert.equal(await page.locator('#open-task-staff-1').count(), 0)
    await capture('02-vua-xong-' + width)
    await page.locator('#viec-tiep').click()
    await at(/^#\/viec\/task-staff-0/)
    await note.waitFor({ state: 'detached' })
    await page.locator('#f-lop').fill('K13')
    await page.locator('#f-soBuoi').fill('4')
    await button('Hoàn thành').click()
    await page.getByText(/Bạn đã xử lý hết việc|Không có việc nào đang chờ bạn/).waitFor()
    assert.equal(await page.locator('#viec-tiep').count(), 0, 'nothing is left to go on to')
    await capture('03-het-viec-' + width)

    // Case after case without the list, in its order.
    await open('tp&mau=1', 'viec?quy-trinh=duyet-to-trinh')
    const ids: string[] = await page.locator('.task-open').evaluateAll((all) => all.map((x) => x.id.replace('open-', '')))
    assert.equal(ids.length, 3)
    await page.locator('#open-' + ids[0]).click()
    await page.getByText('Việc 1/3').waitFor()
    await page.getByRole('link', { name: 'Việc sau' }).click()
    await at(new RegExp('^#/viec/' + ids[1]))
    await page.getByText('Việc 2/3').waitFor()

    // A decision: one press opens its sheet, one more sends it. Esc closes the sheet alone, and what was written waits in it.
    await page.locator('#goi-y-tro-ly').waitFor()
    await capture('04-ho-so-' + width)
    await button('Từ chối').click()
    await sheet.waitFor()
    assert.equal(await page.locator('#app').evaluate((a) => a.inert), true)
    await sheet.locator('#gui-quyet-dinh').click()
    await sheet.getByText(/Vui lòng/).waitFor()
    await sheet.locator('#f-comment').fill('Chưa có báo giá')
    await capture('05-tu-choi-' + width)
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    assert.equal(await focused(), 'quyet-dinh-tu-choi')
    await page.getByText('Bạn đang viết dở: Từ chối.').waitFor()
    await button('Yêu cầu bổ sung').click()
    assert.equal(await sheet.locator('#f-comment').inputValue(), '')
    await page.keyboard.press('Escape')
    await button('Từ chối').click()
    assert.equal(await sheet.locator('#f-comment').inputValue(), 'Chưa có báo giá')
    await sheet.locator('#gui-quyet-dinh').click()
    await note.getByText(/^Đã từ chối “/).waitFor()
    await at(/^#\/viec\?quy-trinh=duyet-to-trinh$/)
    // The one that waits longest is next, also when it was passed over.
    await page.locator('#viec-tiep').click()
    await at(new RegExp('^#/viec/' + ids[0]))

    // The other kinds of step, on the same frame.
    await open('tp&mau=1', 'viec/task-mau-nhieu')
    await button('Duyệt').click()
    assert.equal(await sheet.count(), 0, 'the number of the decision is asked first')
    await page.locator('#f-soQuyetDinh').fill('QĐ-12')
    await button('Quyết định khác').click()
    await capture('06-quyet-dinh-khac-' + width)
    await sheet.getByRole('button', { name: 'Tạm hoãn đến kỳ sau' }).click()
    await sheet.locator('#gui-quyet-dinh').click()
    await note.getByText(/Tạm hoãn đến kỳ sau/).waitFor()
    await page.evaluate(() => { location.hash = '#/viec/task-mau-gop' })
    await button('Đúng là nhà cung cấp này').click()
    await page.getByText('Hãy chọn đúng nhà cung cấp trước.').waitFor()
    await page.getByRole('radio').first().check()
    await capture('07-chon-nha-cung-cap-' + width)
    await button('Đúng là nhà cung cấp này').click()
    await sheet.locator('#gui-quyet-dinh').click()
    await note.waitFor()
    await page.evaluate(() => { location.hash = '#/viec/task-mau-phieu' })
    await button('Đồng ý thay đổi').click()
    await capture('08-phieu-' + width)
    await sheet.locator('#gui-quyet-dinh').click()
    await button('Không cần hỏi lại').waitFor()
    await page.evaluate(() => { location.hash = '#/viec/task-mau-mot' })
    await button('Đã sửa, chờ PlacetFlow đọc lại').click()
    await note.waitFor()
    await page.evaluate(() => { location.hash = '#/viec/task-mau-cua-toi' })
    await page.locator('#tu-duyet-bi-chan').waitFor()
    assert.equal(await page.locator('[id^="quyet-dinh-"]').count(), 0)
    await capture('09-tu-gui-' + width)

    // Several at once: chosen, then named, then sent.
    await open('tp&mau=1', 'viec')
    await page.locator('#duyet-nhieu').click()
    const ticks = page.locator('[id^="chon-task"]'), all = await ticks.count()
    assert.ok(all > 1)
    await ticks.first().uncheck()
    await capture('10-chon-nhieu-' + width)
    await page.locator('#duyet-da-chon').click()
    await sheet.getByText('không rút lại được').waitFor()
    await capture('11-xac-nhan-nhieu-' + width)
    await sheet.getByRole('button', { name: new RegExp('^Duyệt ' + (all - 1)) }).click()
    await note.getByText(new RegExp('^Đã duyệt ' + (all - 1))).waitFor()

    // What was handled, on the other tab.
    await page.getByRole('link', { name: /^Đã xử lý/ }).click()
    await page.locator('#da-xu-ly li').first().waitFor()
    await capture('12-da-xu-ly-' + width)

    // Work that arrives while the page is open: said without moving a row, shown when the person asks.
    await open('tp&viecMoi=1', 'viec')
    await page.locator('.task-open').first().waitFor()
    const before = await page.locator('.task-open').count()
    await page.waitForTimeout(5200)
    await page.evaluate(() => dispatchEvent(new Event('focus')))
    await page.locator('#viec-moi').waitFor()
    assert.equal(await page.locator('.task-open').count(), before)
    await capture('13-viec-moi-' + width)
    await page.locator('#viec-moi').click()
    await page.waitForFunction((n) => document.querySelectorAll('.task-open').length > n, before)
    assert.equal(await page.locator('#viec-moi').count(), 0)
  }

  // Old addresses: one task, one process, all of it; a task this person finished says so.
  await open('tp', 'bang-cong-viec?mot=duyet-to-trinh&viec=task-tp1')
  await at(/^#\/viec\/task-tp1$/)
  await button('Duyệt').click()
  await sheet.locator('#gui-quyet-dinh').click()
  await note.waitFor()
  await page.evaluate(() => { location.hash = '#/viec/task-tp1' })
  await page.getByText('Bạn vừa xong việc này').waitFor()
  await open('tp', 'bang-cong-viec?mot=duyet-to-trinh&kieu=panel')
  await at(/^#\/viec\?quy-trinh=duyet-to-trinh$/)
  await open('tp', 'bang-cong-viec?mot=duyet-to-trinh&hai=de-nghi-khac')
  await at(/^#\/viec$/)

  // The sender's own supplement is answered on the page of their request.
  await open('sv', 'viec')
  await page.locator('.task-open').first().click()
  await at(/^#\/de-nghi\//)
  await button('Gửi bổ sung').click()
  await page.getByText(/Bạn chưa sửa mục nào/).waitFor()
  assert.deepEqual(errors, [])
  console.log('The list, case after case, every kind of decision, several at once, handled cases, new work and old addresses passed.')
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(-1200))
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/workbench-error.png' })
  throw e
} finally { await browser.close() }
