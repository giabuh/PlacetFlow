// SPDX-License-Identifier: Apache-2.0
// The assistant beside the page: a column that pushes the page on a wide screen and stays from page to page, a sheet below, the whole screen on a phone;
// by mouse and by keyboard alone; a question at the top of its answer, stopped, failed, asked again, and an answer that arrives behind a closed one.
// Run against the mock: (cd app && npx vite --mode mock --port 5196), then node with PLAYWRIGHT_PATH, CHROME_PATH and VITE_PORT.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const visit = async (width: number, height: number, path: string, user = 'tp') => {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce', isMobile: width < 500, hasTouch: width < 500 })
  await steady(page)
  page.setDefaultTimeout(12000)
  page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
  const asked: string[] = []
  page.on('request', (r: { url: () => string }) => asked.push(r.url()))
  await page.goto(base + '/?as=' + user + '&instant#/' + path)
  await page.locator('#open-assistant').waitFor()
  await page.waitForTimeout(300)
  const box = (sel: string) => page.locator(sel).first().boundingBox()
  return {
    page, asked, box,
    panel: page.locator('#tro-ly'), typed: page.locator('#tro-ly-cau'),
    inside: () => page.evaluate(() => !!document.activeElement?.closest('#tro-ly')),
    focusId: () => page.evaluate(() => document.activeElement?.id),
    // The last question is at the top of the talk, or all that follows it is in sight below it.
    questionLeads: () => page.evaluate(() => {
      const q = [...document.querySelectorAll('#tro-ly [aria-live] p.self-end')].at(-1)!, list = q.closest('[aria-live]')!
      const at = q.getBoundingClientRect().top - list.getBoundingClientRect().top
      return at >= 0 && (at < 40 || list.scrollTop + list.clientHeight >= list.scrollHeight - 1)
    }),
    check: async (name: string) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows')
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/assistant-' + name + '.png' })
    },
  }
}
const answer = /Năm nay Phòng Hành chính đã chi/
try {
  {
    const { page, asked, box, panel, typed, inside, focusId, questionLeads, check } = await visit(1440, 700, 'viec')
    assert.ok(!asked.some((u) => u.includes('TroChuyen')), 'the talk is not part of the first download')
    const before = (await box('main'))!.width
    await page.keyboard.press('Control+j')
    await typed.waitFor()
    assert.equal(await focusId(), 'tro-ly-cau')
    const main = (await box('main'))!, column = (await box('#tro-ly'))!
    assert.deepEqual([column.width, column.x, main.width < before, main.x + main.width <= column.x], [400, 1040, true, true], 'the page makes room')
    await check('column')

    // It stays from page to page, with what is typed.
    await typed.fill('câu đang gõ')
    await page.locator('#sidebar').getByRole('link', { name: 'Trang chính' }).first().click()
    await page.waitForFunction(() => location.hash === '#/')
    assert.ok(await panel.isVisible())
    await page.goBack()
    await panel.getByText('Đang xem: Việc cần làm').waitFor()
    assert.equal(await typed.inputValue(), 'câu đang gõ')
    // Esc in the page leaves it alone; inside, it closes it and gives the keyboard back.
    await page.locator('#open-search').focus()
    await page.keyboard.press('Escape')
    assert.ok(await panel.isVisible())
    await typed.focus()
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    assert.ok(!(await inside()) && await focusId() !== undefined)
    assert.equal((await box('main'))!.width, before)

    // By keyboard alone: ask, read from the question on, open a source and come back.
    await page.locator('#open-assistant').focus()
    await page.keyboard.press('Enter')
    await typed.fill('')
    for (const q of ['Ngân sách của phòng thế nào?', 'Chi cho in ấn thế nào?']) {
      await typed.pressSequentially(q)
      await page.keyboard.press('Enter')
      await panel.getByRole('button', { name: 'Dừng' }).waitFor()
      await panel.getByRole('button', { name: 'Gửi', exact: true }).waitFor()
    }
    assert.equal(await panel.getByText(answer).count(), 2)
    assert.ok(await questionLeads())
    assert.ok(await panel.getByText(answer).last().isVisible())
    await check('answer')
    await panel.locator('summary').last().focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await page.getByRole('dialog').getByText('Phòng Hành chính', { exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.ok(await panel.isVisible() && await inside(), 'Esc closed the source only')

    // Two questions in one: both are answered, by rule, and the window of the supplier says the same without a number.
    await typed.fill('Công ty mua hàng của nhà cung cấp nào nhiều nhất, và nhà cung cấp đó có vấn đề gì không?')
    await page.keyboard.press('Enter')
    await panel.getByText(/Mua nhiều nhất theo số tiền[^]*Công ty Giấy An Phát: có 2 điều nên kiểm tra/).waitFor()
    await panel.locator('summary').last().click()
    await panel.getByRole('button', { name: 'Tổng hợp: Công ty Giấy An Phát' }).click()
    await page.getByRole('dialog').getByText('2 điều nên kiểm tra').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    // A sent request is not corrected by making a new one.
    await typed.fill('Cách sửa đề nghị đã gửi?')
    await page.keyboard.press('Enter')
    await panel.getByText(/2\. Bấm Rút lại đề nghị/).waitFor()

    // Closed while it reads: the answer still comes, and the button says so.
    await typed.fill('Đã chi bao nhiêu?')
    await page.keyboard.press('Enter')
    await panel.getByRole('button', { name: 'Đóng trợ lý' }).click()
    await page.locator('#assistant-unread').waitFor()
    await page.getByRole('button', { name: /Trợ lý ?, có câu trả lời mới/ }).click()
    assert.equal(await page.locator('#assistant-unread').count(), 0)
    assert.equal(await panel.getByText(answer).count(), 3)

    // A card fills in what it says, and nothing is approved before its button.
    await panel.getByRole('button', { name: 'Trò chuyện mới' }).click()
    await panel.getByRole('button', { name: 'Lọc hồ sơ duyệt nhanh được' }).click()
    await panel.getByRole('button', { name: /^Duyệt 3 hồ sơ/ }).waitFor()
    await panel.getByRole('checkbox').first().uncheck()
    await panel.getByRole('button', { name: /^Duyệt 2 hồ sơ/ }).click()
    await panel.getByText(/Đã duyệt 2\/2 hồ sơ/).waitFor()
    await check('card')

    // Stopped, asked again; cut off by a reload, asked again.
    await typed.fill('Mua 5 laptop khoảng 80 triệu được không?')
    await page.keyboard.press('Enter')
    await panel.getByRole('button', { name: 'Dừng' }).click()
    await panel.getByText('Câu này chưa được trả lời.').waitFor()
    assert.equal(await focusId(), 'tro-ly-cau')
    await typed.fill('còn dở')
    await page.reload()
    await page.locator('#open-assistant').click()
    await panel.getByText('Câu này chưa được trả lời.').waitFor()
    assert.equal(await typed.inputValue(), 'còn dở')
    await panel.getByRole('button', { name: 'Thử lại' }).click()
    await panel.getByRole('button', { name: 'Mở bản nháp' }).click()
    await page.waitForFunction(() => location.hash.startsWith('#/quy-trinh/'))
    assert.ok(await panel.isVisible(), 'the form and the assistant side by side')
    await check('draft')
    await page.close()
  }
  {
    // The narrowest column.
    const { page, box, check } = await visit(1280, 800, 'viec')
    await page.locator('#open-assistant').click()
    await page.waitForTimeout(200)
    assert.ok((await box('main'))!.x + (await box('main'))!.width <= (await box('#tro-ly'))!.x)
    await check('column-1280')
    await page.close()
  }
  for (const [width, height, name] of [[1024, 768, 'sheet'], [390, 844, 'phone']] as const) {
    const { page, box, panel, typed, inside, focusId, check } = await visit(width, height, 'viec')
    await page.locator('#open-assistant').click()
    await typed.waitFor()
    await page.waitForTimeout(200)
    const at = (await box('#tro-ly'))!
    assert.deepEqual([at.x, at.width, at.height], width === 390 ? [0, 390, height] : [width - 400, 400, height])
    // On a phone the keyboard does not hide what can be asked.
    assert.equal(await focusId(), width === 390 ? 'tro-ly-ten' : 'tro-ly-cau')
    await check(name)
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => !document.activeElement?.closest('#app')), 'the page behind is out of reach') }
    await panel.getByRole('button', { name: 'Sắp việc theo thứ tự nên xem' }).click()
    await panel.getByRole('link', { name: 'Mở' }).first().click()
    await page.waitForFunction(() => location.hash.startsWith('#/viec/'))
    await panel.waitFor({ state: 'hidden' })
    assert.ok(!(await inside()))
    assert.equal(await page.evaluate(() => (document.getElementById('app') as HTMLElement).inert), false)
    await page.locator('#open-assistant').click()
    await panel.getByText(/Đang xem: Hồ sơ/).waitFor()
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    assert.equal(await focusId(), 'open-assistant')
    // What it prepared for the page is shown by the page: the sheet makes way for the decision.
    await page.locator('#open-assistant').click()
    await panel.getByRole('button', { name: 'Trò chuyện mới' }).click()
    await panel.getByRole('button', { name: 'Soạn yêu cầu bổ sung' }).click()
    assert.equal(await typed.inputValue(), 'Trả lại, thiếu ')
    await page.keyboard.type('báo giá')
    await page.keyboard.press('Enter')
    await panel.getByRole('button', { name: 'Điền vào ô quyết định' }).click()
    await page.getByText(/Trợ lý đã điền theo lời bạn/).waitFor()
    await panel.waitFor({ state: 'hidden' })
    assert.ok(await page.evaluate(() => { const b = document.activeElement!.closest<HTMLElement>('[role=dialog]'); return !!b && !b.inert }), 'the decision has the keyboard')
    await check(name + '-decision')
    await page.close()
  }
  {
    // The server says why it could not answer.
    const { page, panel, typed } = await visit(1440, 900, 'viec', 'tp&troLyLoi=1')
    await page.locator('#open-assistant').click()
    await typed.fill('Ngân sách còn bao nhiêu?')
    await page.keyboard.press('Enter')
    await panel.getByRole('alert').getByText('Trợ lý đang bận').waitFor()
    await panel.getByRole('button', { name: 'Thử lại' }).click()
    await panel.getByText(/còn 11\.500\.000 đ\. Nếu duyệt hết 18\.500\.000 đ đang chờ thì thiếu 7\.000\.000 đ\./).waitFor()
    assert.equal(await panel.getByRole('alert').count(), 0)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('assistant: ok')
} finally {
  await browser.close()
}
