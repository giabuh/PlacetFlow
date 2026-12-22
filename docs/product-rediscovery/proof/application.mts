// SPDX-License-Identifier: Apache-2.0
// The application an employee gets from a workflow, in a real browser over the mock: pages, cases, every view, the three
// ways a case opens, creating and finishing, conflicts, and what is shown when something is missing.
// Serve a build, not the dev server, while files are being edited: a reload in the middle loses the cases of the mock.
//   (cd app && npx vite build --mode mock --outDir /tmp/pf && npx vite preview --mode mock --outDir /tmp/pf --port 5305)
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'warning' && m.text().includes('[Vue warn]')) errors.push(m.text()) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5305')
let at = 0
// A new query each time: the same address with another hash would not load the mock again.
const open = (query: string, path: string) => page.goto(`${base}/?as=${query}&instant&n=${++at}#/${path}`)
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const text = (words: string | RegExp) => page.getByText(words).first()
const capture = async (name: string) => {
  if (!process.env.CAPTURE_DIR) return
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png', fullPage: true })
}
const noOverflow = async (where: string) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow: ' + where)
const has = async (words: string | RegExp) => { await text(words).waitFor() }
try {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })

    // Home, the case, and back to the row it was opened from.
    await open('nv&mo=page', 'ung-dung/nhap-kho')
    await has('Cần bạn xử lý')
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    await noOverflow('home')
    await capture('01-trang-chinh-' + width)
    const row = page.locator('[data-block="records"] [data-case]').first()
    const id = await row.getAttribute('data-case')
    await row.focus()
    await page.keyboard.press('Enter')
    await has('Quá trình xử lý')
    assert.ok(page.url().includes('/ho-so/' + id))
    await noOverflow('case')
    await capture('02-ho-so-' + width)
    await page.reload()
    await has('Quá trình xử lý')
    await page.goBack()
    await page.locator('[data-block="records"]').waitFor()
    await page.goForward()
    await button('Về danh sách').click()
    await page.locator('[data-block="records"]').waitFor()

    // Create: the first press shows what is missing, the second sends, and the new case is in the list.
    await button('Tạo phiếu nhập').first().click()
    await page.locator('#f-title').waitFor()
    await noOverflow('create')
    await capture('03-tao-moi-' + width)
    await button(/^Gửi/).click()
    await has('Vui lòng điền')
    await page.locator('#f-title').fill('Lô vải thử nghiệm')
    await page.locator('#f-sku').fill('V-01')
    await page.locator('#f-quantity').fill('40')
    await button(/^Gửi/).click()
    await page.locator('[data-block="records"]').getByText('Lô vải thử nghiệm').waitFor()
    assert.match(page.url(), /ung-dung\/nhap-kho$/)

    // Work on it from the list of what waits, and finish.
    const waiting = page.locator('[data-block="tasks"] li').filter({ hasText: 'Lô vải thử nghiệm' })
    const count = () => page.locator('[data-block="stats"] dd').first().innerText()
    const before = Number(await count())
    await waiting.getByRole('button').click()
    await page.locator('#f-counted').waitFor()
    await noOverflow('step')
    await capture('04-xu-ly-' + width)
    await page.locator('#f-counted').fill('39')
    await button('Hoàn thành').dblclick()
    await page.locator('[data-block="records"]').getByText('Lô vải thử nghiệm').waitFor()
    assert.equal(await waiting.count(), 0)
    assert.equal(Number(await count()), before - 1)

    // A page the administrator added: charts, sums, tabs with a table, a calendar and cards.
    await page.getByRole('link', { name: 'Báo cáo' }).click()
    await page.locator('[data-block="bang"] [data-case]').first().waitFor()
    await noOverflow('custom')
    await capture('05-bao-cao-' + width)
    await page.getByRole('tab', { name: 'Dạng bảng' }).focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.getByRole('tab', { name: 'Dạng lịch' }).getAttribute('aria-selected'), 'true')
    await noOverflow('calendar')
    await capture('06-lich-' + width)
    await page.keyboard.press('ArrowRight')
    await page.locator('[data-block="the"] [data-case]').first().waitFor()
    await capture('07-the-' + width)

    // The board of another application, a search, a step filter, nothing found.
    await open('nv&mo=dialog', 'ung-dung/tuyen-dung')
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    await noOverflow('board')
    await capture('08-bang-' + width)
    await page.getByRole('searchbox').fill('khong co ai')
    await has(/Không có ứng viên nào khớp/)
    await button('Xóa bộ lọc').click()

    // A dialog keeps the focus inside and gives it back; a panel stands beside the list on a wide screen.
    const card = page.locator('[data-block="records"] [data-case]').first()
    await card.click()
    await page.getByRole('dialog').getByText('Quá trình xử lý').waitFor()
    assert.equal(await page.locator('#app').evaluate((a: HTMLElement) => a.inert), true)
    await capture('09-hop-thoai-' + width)
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    assert.ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-case')))
    await page.locator('[data-block="tasks"] button').first().click()
    await page.getByRole('dialog').locator('#f-profileNote').fill('Phù hợp')
    await capture('10-hop-thoai-xu-ly-' + width)
    await page.getByRole('dialog').getByRole('button', { name: 'Hoàn thành' }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
    await open('nv&mo=panel', 'ung-dung/ban-hang')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#f-needs').waitFor()
    assert.equal(await page.locator('[data-block="tasks"]').isVisible(), width === 1440)
    await noOverflow('panel')
    await capture('11-ngan-canh-' + width)
    await page.reload()
    await page.locator('#f-needs').waitFor()

    // Approval: the decision field of the platform stays under the page's own fields.
    await open('nv&mo=page', 'ung-dung/nghi-phep')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#f-decision').waitFor()
    await capture('12-duyet-' + width)

    // Someone else was faster.
    await open('nv&mo=page&muon', 'ung-dung/nhap-kho')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#f-counted').fill('1')
    await button('Hoàn thành').click()
    await has('Việc này không còn chờ bạn xử lý.')
    await page.locator('[data-block="records"]').waitFor()
    await capture('13-nguoi-khac-lam-' + width)

    // What is missing says so, and leads on.
    await open('sv', 'ung-dung/nhap-kho')
    await has('Không mở được ứng dụng này')
    await capture('14-khong-quyen-' + width)
    assert.equal(await page.locator('nav[aria-label="Chức năng"]').getByText('Ứng dụng', { exact: true }).count(), 0, 'no application, no group in the sidebar')
    await open('nv', 'ung-dung/nhap-kho/trang-cu')
    await has('Trang này không còn')
    await open('nv', 'ung-dung/nhap-kho/ho-so/khong-co')
    await has('Đường dẫn đã cũ')
    await open('nv&empty=1', 'ung-dung/nhap-kho')
    await has('Chưa có lô hàng nào.')
    await capture('15-trong-' + width)
    await open('nv&fail=/workspaces/nhap-kho/records', 'ung-dung/nhap-kho')
    await has('Chưa tải được phần này')
    await capture('16-loi-' + width)
    await open('nv&fail=/workspaces/nhap-kho', 'ung-dung/nhap-kho')
    await has('Chưa tải được ứng dụng')
    await open('nv&fail=/workspaces', 'ung-dung/nhap-kho')
    await has('Cần bạn xử lý')
    await open('nv&many=1&xem=board', 'ung-dung/nhap-kho')
    await has('Danh sách quá dài')
    await capture('17-rat-nhieu-' + width)

    // A manager sees every case and starts none.
    await open('ql&xem=table', 'ung-dung/tuyen-sinh')
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    assert.equal(await button('Ghi danh mới').count(), 0)
    await noOverflow('manager')
    await capture('18-quan-ly-' + width)
  }
  // The sidebar lists the applications with what waits, and the old pages are still there.
  await page.setViewportSize({ width: 1440, height: 900 })
  await open('nv', 'viec')
  const nav = page.getByRole('navigation', { name: 'Chức năng' })
  await nav.getByRole('button', { name: /Nhập kho/ }).click()
  await has('Cần bạn xử lý')
  assert.match(page.url(), /ung-dung\/nhap-kho/)
  assert.equal(await nav.locator('[aria-current="page"]').innerText().then((s: string) => s.includes('Nhập kho')), true)
  await nav.getByRole('button', { name: /Danh mục/ }).click()
  assert.match(page.url(), /quy-trinh$/)
  await page.keyboard.press('Control+k')
  await page.getByRole('dialog').locator('input').fill('tuyển dụng')
  await page.keyboard.press('Enter')
  await page.waitForURL(/ung-dung\/tuyen-dung/)
  await page.locator('[data-block="records"] [data-case]').first().waitFor()

  // Many applications fold, the open one stays in sight, and the narrow rail keeps them apart.
  await open('nv&gap=1', 'ung-dung/nghi-phep-2')
  await page.locator('[data-block="records"] [data-case]').first().waitFor()
  await capture('19-gap')
  assert.equal(await nav.getByRole('button', { name: /Nghỉ phép 2/ }).count(), 1)
  assert.equal(await nav.getByRole('button', { name: /Tuyển dụng 2/ }).count(), 0)
  await nav.getByRole('button', { name: /Xem thêm/ }).press('Enter')
  await nav.getByRole('button', { name: /Tuyển dụng 2/ }).waitFor()
  await page.keyboard.press('Control+b')
  await capture('20-thanh-hep')
  await page.keyboard.press('Control+b')
  await nav.getByRole('button', { name: 'Thu gọn' }).click()

  // Before the first answer.
  await page.goto(base + '/?as=nv&slow=1&n=doi#/ung-dung/nhap-kho')
  await has('Đang mở ứng dụng…')
  await capture('21-dang-mo')
  await has('Đang tải…')
  await capture('22-dang-tai')
  await page.locator('[data-block="records"] [data-case]').first().waitFor()
  assert.deepEqual(errors, [])
  console.log('Pages, cases, views, page, panel and dialog, create, finish, conflict, access, empty, failed and long lists passed.')
} catch (e) {
  await capture('loi')
  console.error(page.url(), (await page.locator('body').innerText()).slice(-1500))
  throw e
} finally { await browser.close() }
