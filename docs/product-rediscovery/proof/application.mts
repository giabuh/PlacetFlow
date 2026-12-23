// SPDX-License-Identifier: Apache-2.0
// The application an employee gets from a workflow, in a real browser over the mock: pages, cases, every view, the three
// ways a case opens, creating and finishing, conflicts, and what is shown when something is missing.
// Serve a build, not the dev server, while files are being edited: a reload in the middle loses the cases of the mock.
//   (cd app && npx vite build --mode mock --outDir /tmp/pf && npx vite preview --mode mock --outDir /tmp/pf --port 5305)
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
page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'warning' && m.text().includes('[Vue warn]')) errors.push(m.text()) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5305')
let at = 0
// A new query each time: the same address with another hash would not load the mock again.
const open = (query: string, path: string) => page.goto(`${base}/?as=${query}&instant&n=${++at}#/${path}`)
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
// The action bar holds the button of a form outside of it; a panel keeps its own inside.
const submit = () => page.locator('form button[type=submit], button[type=submit][form]')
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
    await submit().click()
    await has('Vui lòng điền')
    await page.locator('#f-title').fill('Lô vải thử nghiệm')
    await page.locator('#f-sku').fill('V-01')
    await page.locator('#f-quantity').fill('40')
    await submit().click()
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

    // A figure on another screen opens the cases of one step, or every open one, and closing a case comes back to them.
    await open('nv&mo=page', 'ung-dung/nhap-kho?buoc=stage1')
    await page.getByRole('heading', { name: 'Kiểm đếm' }).waitFor()
    await page.locator('[data-case]').first().click()
    await has('Quá trình xử lý')
    await button('Về danh sách').click()
    assert.match(page.url(), /nhap-kho\?buoc=stage1$/)
    await noOverflow('one step')
    await capture('36-mot-buoc-' + width)
    await open('nv&mo=panel', 'ung-dung/nhap-kho?buoc=dang-mo')
    await page.getByRole('heading', { name: 'Đang xử lý' }).waitFor()
    await page.locator('[data-case]').first().click()
    await has('Quá trình xử lý')
    assert.match(page.url(), /buoc=dang-mo/)
    await button('Về danh sách').click()
    await capture('37-dang-mo-' + width)
    await button('Xem tất cả lô hàng').click()
    await has('Cần bạn xử lý')

    // Sent with a code the register has under another name: it keeps its own, and says so.
    await open('nv', 'ung-dung/thiet-bi/create')
    await page.locator('#f-assetCode').fill('MAY-01')
    await page.locator('#f-title').fill('Máy in khác tên')
    await page.locator('#f-symptom').fill('Kẹt giấy')
    // The field starts below the window: scrolled to first, because a list closes when the page scrolls under it.
    await page.locator('#f-urgency').scrollIntoViewIfNeeded()
    await page.waitForTimeout(200)
    await page.locator('#f-urgency').click()
    await page.getByRole('option').nth(1).click()
    await submit().click()
    await has('giữ nội dung cũ')
    await noOverflow('kept values')
    await capture('34-so-giu-gia-tri-' + width)
    await button('Đã hiểu').click()

    // The plain form of the same workflow: a lost answer, sent again, is one case.
    await open('nv&chuaRo', 'quy-trinh/nhap-kho')
    await page.locator('#f-title').fill('Gửi hai lần')
    await page.locator('#f-sku').fill('SKU-1')
    await page.locator('#f-quantity').fill('5')
    await submit().click()
    await has('chưa rõ lần đó có được nhận không')
    assert.equal(await page.locator('#f-title').inputValue(), 'Gửi hai lần')
    await submit().click()
    await page.waitForURL(/#\/de-nghi\/./)
    await page.evaluate(() => { location.hash = '#/ung-dung/nhap-kho' })
    await page.locator('[data-block="records"]').getByRole('searchbox').fill('Gửi hai lần')
    await page.waitForFunction(() => document.querySelectorAll('[data-block="records"] [data-case]').length === 1)

    // Corrected after a lost answer: the first try is one case, the correction is another only when the person says so.
    await open('nv&mo=page&chuaRo', 'ung-dung/nhap-kho/create')
    await page.locator('#f-title').fill('Bản đầu')
    await page.locator('#f-sku').fill('SKU-2')
    await page.locator('#f-quantity').fill('5')
    await submit().click()
    await has('chưa rõ lần đó có được nhận không')
    await page.locator('#f-title').fill('Bản đã sửa')
    await submit().click()
    await has('Lần gửi trước của biểu mẫu này đã được nhận.')
    await noOverflow('sent before')
    await capture('39-da-gui-truoc-' + width)
    await button('Mở lô hàng đã gửi').click()
    await page.getByRole('heading', { name: 'Bản đầu' }).waitFor()
    await page.goBack()
    await page.locator('#f-title').waitFor()
    assert.equal(await page.locator('#f-title').inputValue(), 'Bản đã sửa')
    await submit().click()
    await button('Gửi thành lô hàng mới').click()
    for (const title of ['Bản đầu', 'Bản đã sửa']) await page.locator('[data-block="records"]').getByText(title, { exact: true }).waitFor()

    // Corrected while nobody knows yet what became of the first try: asking sends nothing, and sending as a new one asks first.
    for (const [kind, arrives] of [['tre', true], ['mat', false]] as const) for (const form of ['ung-dung/nhap-kho/create', 'quy-trinh/nhap-kho']) {
      const noun = form.startsWith('ung-dung') ? 'lô hàng' : 'đề nghị'
      await open('nv&mo=page&chuaRo=' + kind, form)
      await page.locator('#f-title').fill('Phiếu 10')
      await page.locator('#f-sku').fill('SKU-3')
      await page.locator('#f-quantity').fill('10')
      await submit().click()
      await has('chưa rõ lần đó có được nhận không')
      await page.locator('#f-title').fill('Phiếu 90')
      await submit().click()
      await has('chưa rõ lần đó có được nhận không')
      await noOverflow('unknown first try')
      if (arrives && noun === 'lô hàng') await capture('40-chua-ro-' + width)
      await button('Kiểm tra lại').click()
      await has('Vẫn chưa rõ lần gửi trước')
      await button('Gửi thành ' + noun + ' mới').click()
      if (arrives) {
        await button('Mở ' + noun + ' đã gửi').waitFor()
        assert.equal(await page.locator('#f-title').inputValue(), 'Phiếu 90', 'nothing was sent')
      } else await page.waitForURL(noun === 'lô hàng' ? /nhap-kho$/ : /#\/de-nghi\/./)
      await page.evaluate(() => { location.hash = '#/ung-dung/nhap-kho' })
      const records = page.locator('[data-block="records"]')
      await records.getByText(arrives ? 'Phiếu 10' : 'Phiếu 90', { exact: true }).waitFor()
      assert.equal(await records.getByText(arrives ? 'Phiếu 90' : 'Phiếu 10', { exact: true }).count(), 0)
    }

    // The same form a month later: the server has forgotten the first try, so the person is sent to the list before anything else.
    await open('nv&mo=page&chuaRo', 'ung-dung/nhap-kho/create')
    await page.locator('#f-title').fill('Phiếu cũ')
    await page.locator('#f-sku').fill('SKU-4')
    await page.locator('#f-quantity').fill('4')
    await submit().click()
    await has('chưa rõ lần đó có được nhận không')
    await page.evaluate(() => {
      const kept = JSON.parse(sessionStorage.getItem('placetflow-forms')!)
      for (const [, form] of kept.starts) if (form.tried) form.tried -= 30 * 864e5
      sessionStorage.setItem('placetflow-forms', JSON.stringify(kept))
    })
    await open('nv&mo=page', 'ung-dung/nhap-kho/create')
    await page.locator('#f-title').waitFor()
    await submit().click()
    await has('không còn kiểm tra được')
    assert.equal(await page.locator('#f-title').inputValue(), 'Phiếu cũ')
    await noOverflow('old first try')
    await capture('41-lan-gui-cu-' + width)
    await button('Xem danh sách đã gửi').click()
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    assert.equal(await page.locator('[data-block="records"]').getByText('Phiếu cũ', { exact: true }).count(), 0, 'nothing was sent')
    await page.goBack()
    await submit().click()
    await button('Gửi thành lô hàng mới').click()
    await page.locator('[data-block="records"]').getByText('Phiếu cũ', { exact: true }).waitFor()

    // The connection breaks while a form is sent: said in Vietnamese beside the button that was pressed, and once it is known that
    // the case arrived the form is done. On the way there instead: asking says so, and the same form goes.
    const inView = async (words: string) => {
      await has(words)
      await page.waitForTimeout(200)
      const box = (await text(words).boundingBox())!
      assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize()!.height, 'out of view: ' + words)
      assert.ok(await text(words).evaluate((el: Element) => !!el.closest('[role=alert]')), 'not announced: ' + words)
    }
    for (const form of ['ung-dung/nhap-kho/create', 'quy-trinh/nhap-kho']) for (const lost of ['1', 'truoc']) {
      const inApp = form.startsWith('ung-dung')
      await open('nv&mo=page&matMang=' + lost, form)
      await page.locator('#f-title').fill('Phiếu mất mạng')
      await page.locator('#f-sku').fill('SKU-5')
      await page.locator('#f-quantity').fill('5')
      await submit().click()
      await inView('chưa rõ lần đó có được nhận không')
      await noOverflow('lost answer')
      if (inApp && lost === '1') await capture('42-mat-mang-' + width)
      await button('Kiểm tra lại').click()
      if (lost === 'truoc') {
        await inView('Lần gửi trước không được nhận.')
        await submit().click()
      }
      await page.waitForURL(inApp ? /nhap-kho$/ : /#\/de-nghi\/./)
      if (!inApp) await page.evaluate(() => { location.hash = '#/ung-dung/nhap-kho' })
      await page.locator('[data-block="records"]').getByText('Phiếu mất mạng', { exact: true }).waitFor()
      assert.equal(await page.locator('[data-block="records"]').getByText('Phiếu mất mạng', { exact: true }).count(), 1)
    }
    // Below the bar that stays at the top, and above the end of the window.
    const clear = async (words: string | RegExp, focused = false, at = text(words)) => {
      await at.waitFor()
      await page.waitForTimeout(300)
      const box = (await at.boundingBox())!, bar = (await page.locator('header').filter({ has: page.locator('nav, button') }).first().boundingBox())!
      assert.ok(box.y >= bar.y + bar.height && box.y + box.height <= page.viewportSize()!.height, `${words} at ${Math.round(box.y)}, bar to ${Math.round(bar.y + bar.height)}`)
      if (focused) assert.ok(await at.evaluate((el: Element) => el === document.activeElement), words + ' has no focus')
    }
    // The same for a step: nobody presses again before asking.
    for (const lost of ['1', 'truoc']) {
      await open('nv&mo=page&matMang=' + lost, 'ung-dung/nhap-kho')
      await page.locator('[data-block="tasks"] [data-case]').first().click()
      await page.locator('#f-counted').fill('7')
      await button('Hoàn thành').click()
      await inView('Chưa rõ lần gửi vừa rồi đã được nhận chưa')
      assert.ok(await button('Hoàn thành').isDisabled())
      await noOverflow('lost step')
      if (lost === '1') await capture('43-buoc-mat-mang-' + width)
      await button('Kiểm tra lại').click()
      if (lost === '1') {
        await clear('lần gửi trước của bạn đã được nhận', true)
        assert.equal(await button('Bỏ nội dung này').count(), 0, 'what was sent is in the case')
      } else {
        await inView('nên lần gửi trước chưa được nhận')
        assert.equal(await page.locator('#f-counted').inputValue(), '7')
        await button('Hoàn thành').click()
        await page.locator('[data-block="records"]').waitFor()
      }
    }
    // The next step waits for the same person: it opens at its top, and which step closed is said there. Later steps are longer pages,
    // so the first one is left scrolled to its end.
    for (const how of ['page', 'panel', 'dialog']) {
      await open('nv&moiBuoc&matMang=1&mo=' + how, 'ung-dung/nhap-kho')
      await page.locator('[data-block="tasks"] [data-case]').first().click()
      await page.locator('#f-counted').fill('7')
      await button('Hoàn thành').click()
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
      await button('Kiểm tra lại').click()
      await clear(/Bước “Kiểm đếm” đã hoàn thành: lần gửi trước của bạn đã được nhận\. Bước đang mở bây giờ là “/, true)
      if (how === 'page') await clear('the head of the case', false, page.locator('#case-heading'))
      assert.equal(await button('Bỏ nội dung này').count(), 0)
      await noOverflow('closed step')
      await capture('44-buoc-da-dong-' + how + '-' + width)
    }
    // Completed as usual, the list opens at its top; and a step opened from far down a list starts at its top too.
    await open('nv&mo=page&moiBuoc', 'ung-dung/nhap-kho')
    await page.locator('[data-block="records"] [data-case]').last().click()
    await clear('the head of the case', false, page.locator('#case-heading'))
    await open('nv&mo=page&moiBuoc', 'ung-dung/nhap-kho')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#f-counted').fill('7')
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await button('Hoàn thành').click()
    await clear('Cần bạn xử lý')
    // From the inbox: the way back leads to the list, which says it.
    await open('nv&moiBuoc&matMang=1', 'viec/wt-nhap-kho-1-0')
    await page.locator('#f-counted').fill('7')
    await button('Hoàn thành').click()
    await button('Kiểm tra lại').click()
    await clear(/Bước “Kiểm đếm” đã hoàn thành: lần gửi trước của bạn đã được nhận\..* đang ở bước “/, true)
    assert.equal(await button('Bỏ nội dung này').count(), 0)
    await capture('45-hop-viec-da-dong-' + width)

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

    // A date is picked, repeated in words, and half a date is not left out in silence. The calendar follows the date field.
    await open('nv&mo=page', 'ung-dung/nghi-phep')
    await button('Xin nghỉ').first().click()
    await page.locator('#f-title').fill('Việc riêng')
    await page.locator('#f-fromDate').fill('') // the second width finds the year of the first in the box
    await page.locator('#f-fromDate').focus()
    await page.keyboard.type('31')
    await page.locator('#f-days').focus()
    await has('Chọn đủ ngày, tháng, năm có thật.')
    await page.locator('#f-fromDate').fill('2027-01-03')
    await has('Chủ nhật, 03/01/2027')
    await noOverflow('date field')
    await capture('38-ngay-' + width)
    await open('nv&xem=calendar', 'ung-dung/nghi-phep')
    await has('theo Nghỉ từ ngày')

    // Approval: the decisions of the platform stay under the page's own fields.
    await open('nv&mo=page', 'ung-dung/nghi-phep')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#quyet-dinh-duyet').waitFor()
    await capture('12-duyet-' + width)

    // Someone else was faster.
    await open('nv&mo=page&muon', 'ung-dung/nhap-kho')
    await page.locator('[data-block="tasks"] [data-case]').first().click()
    await page.locator('#f-counted').fill('1')
    await button('Hoàn thành').click()
    await clear(/nên nội dung bạn điền không được nhận/, true)
    await has('Nội dung bạn đã điền ở bước')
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
    await has('Danh sách này chỉ gồm những')
    await capture('17-rat-nhieu-' + width)

    // The page around a form follows what is typed, and an unfinished form is there again after a look elsewhere.
    await open('nv&mo=page', 'ung-dung/nhap-kho/create')
    await page.locator('#f-quantity').fill('90')
    assert.equal(await text('hai người cùng kiểm đếm').count(), 0)
    await page.locator('#f-quantity').fill('150')
    await has('hai người cùng kiểm đếm')
    await noOverflow('create with a condition')
    await capture('23-tao-moi-dieu-kien-' + width)
    await page.locator('main').getByRole('link', { name: 'Trang đầu' }).click()
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    await page.goBack()
    assert.equal(await page.locator('#f-quantity').inputValue(), '150')
    await has('hai người cùng kiểm đếm')
    await page.goto(page.url().replace(/#.*/, '#/quy-trinh/nhap-kho'))
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('#f-quantity')?.value === '150')

    // Another workflow starts from the open case: filled, editable, said where from, nothing in the address, and a way back.
    await open('nv&mo=page', 'ung-dung/nhap-kho/ho-so/nhap-kho-4')
    await has('Quá trình xử lý')
    assert.equal(await button('Gửi kế toán').count(), 0, 'a workflow this person may not start')
    await button('Tạo đơn bán cho lô này').click()
    await has('Đã điền sẵn: Khách hàng, Sản phẩm')
    assert.match(page.url(), /#\/ung-dung\/ban-hang\/create$/)
    assert.equal(await page.locator('#f-product').inputValue(), 'Lô hàng 004')
    await page.locator('#f-title').fill('Khách mới')
    await noOverflow('started from a case')
    await capture('24-tao-tu-ho-so-' + width)
    await button('Quay lại').click()
    await page.waitForURL(/nhap-kho\/ho-so\/nhap-kho-4/)
    await button('Tạo đơn bán cho lô này').click()
    assert.equal(await page.locator('#f-title').inputValue(), 'Khách mới')
    await button('Bỏ và điền từ đầu').click()
    assert.equal(await page.locator('#f-title').inputValue(), '')

    // The register already has something like it: at most a help, by keyboard too.
    await open('nv&mo=page', 'ung-dung/thiet-bi/create')
    await page.locator('#f-assetCode').fill('may0')
    await page.keyboard.press('Tab')
    await has('Đã có trong sổ')
    await noOverflow('register rows')
    await capture('25-da-co-trong-so-' + width)
    await page.locator('[data-match="MAY-02"]').press('Enter')
    assert.equal(await page.locator('#f-assetCode').inputValue(), 'MAY-02')
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'f-assetCode')
    await has('Đã dùng mã MAY-02')
    await capture('26-dien-theo-so-' + width)
    await page.locator('#f-assetCode').fill('may1')
    await page.keyboard.press('Tab')
    await button('Đây là dòng mới').click()
    assert.equal(await page.locator('#f-assetCode').inputValue(), 'may1')

    // The answer to a new case is lost: the form stays, and sending it again makes no second case.
    await open('nv&mo=page&chuaRo', 'ung-dung/nhap-kho/create')
    await page.locator('#f-title').fill('Lô gửi hai lần')
    await page.locator('#f-sku').fill('A1')
    await page.locator('#f-quantity').fill('5')
    await submit().click()
    await has('chưa rõ lần đó có được nhận không')
    assert.equal(await page.locator('#f-title').inputValue(), 'Lô gửi hai lần')
    await submit().click()
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    assert.equal(await page.locator('[data-block="records"] [data-case]', { hasText: 'Lô gửi hai lần' }).count(), 1)

    // Figures are counted by the server over every case, and say when even that was not all.
    await open('nv&mo=page&many=1', 'ung-dung/nhap-kho/bao-cao')
    await has('nên số liệu chưa tính hết')
    await noOverflow('many cases')
    await capture('27-so-lieu-' + width)
    assert.equal(await page.getByRole('link', { name: 'Sửa ứng dụng' }).count(), 0)

    // A manager sees every case and starts none.
    await open('ql&xem=table', 'ung-dung/tuyen-sinh')
    await page.locator('[data-block="records"] [data-case]').first().waitFor()
    assert.equal(await button('Ghi danh mới').count(), 0)
    assert.match((await page.getByRole('link', { name: 'Sửa ứng dụng' }).getAttribute('href'))!, /khung-ve\/tuyen-sinh(\?|$)/)
    await noOverflow('manager')
    await capture('18-quan-ly-' + width)
  }
  // The sidebar lists the applications with what waits, and the old pages are still there.
  await page.setViewportSize({ width: 1440, height: 900 })
  await open('nv', 'viec')
  const nav = page.getByRole('navigation', { name: 'Chức năng' })
  await nav.getByRole('link', { name: /Nhập kho/ }).click()
  await has('Cần bạn xử lý')
  assert.match(page.url(), /ung-dung\/nhap-kho/)
  assert.equal(await nav.locator('[aria-current="page"]').innerText().then((s: string) => s.includes('Nhập kho')), true)
  await nav.getByRole('link', { name: 'Tạo đề nghị' }).click()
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
  assert.equal(await nav.getByRole('link', { name: /Nghỉ phép 2/ }).count(), 1)
  assert.equal(await nav.getByRole('link', { name: /Tuyển dụng 2/ }).count(), 0)
  await nav.getByRole('button', { name: /Xem tất cả/ }).press('Enter')
  await nav.getByRole('link', { name: /Tuyển dụng 2/ }).waitFor()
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
