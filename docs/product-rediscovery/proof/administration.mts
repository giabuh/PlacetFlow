// SPDX-License-Identifier: Apache-2.0
// Administration as the administrator works it, on the mock server: people and units, extensions, the state of the system, the
// organization and setting it up from files. VITE_PORT, PLAYWRIGHT_PATH, CAPTURE_DIR as for navigation.mts.
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const context = await browser.newContext({ reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(15000)
await steady(page)
const open = async (query, path) => { await page.goto('about:blank'); await page.goto(`http://localhost:${process.env.VITE_PORT || '5196'}/?${query}&instant#/${path}`); await page.locator('main h1').first().waitFor({ state: 'attached' }) }
const button = (name) => page.getByRole('button', { name, exact: true })
const focused = (id) => page.waitForFunction((x) => document.activeElement?.id === x, id)
const text = (locator) => page.locator(locator).innerText()
const copied = () => page.evaluate(() => navigator.clipboard.readText())
async function capture(name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: no sideways scroll`)
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/admin-${name}.png` })
}
try {
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({ width, height: 900 })

    // --- a new colleague, with the keyboard, down to the two lines to pass on ---
    await open('as=ht', 'nguoi-dung?don-vi=hcth')
    await page.locator('#unit-line').waitFor()
    await capture(`people-unit-${width}`)
    await page.locator('#person-add').focus()
    await page.keyboard.press('Enter')
    await focused('person-lastName')
    await page.keyboard.type('Đặng Thị Ngọc')
    await page.keyboard.press('Tab')
    await page.keyboard.type('Ánh')
    await page.locator('#person-email').fill('anh@congty.vn')
    assert.equal(await page.locator('#person-username').inputValue(), 'dang.thi.ngoc.anh')
    assert.equal(await page.locator('#person-title').inputValue(), 'Nhân viên', 'the unit on screen is chosen already')
    await capture(`people-add-${width}`)
    await page.keyboard.press('Enter')
    await page.locator('#handover-copy').click()
    assert.match(await copied(), /^Tên đăng nhập: dang\.thi\.ngoc\.anh\nMật khẩu tạm: \S{14}$/)
    await capture(`people-made-${width}`)
    await page.locator('#handover-done').click()
    await focused('person-add')

    // --- found without accents; closing with something typed asks; administration is given after a question ---
    await page.locator('#people-search').fill('ngoc anh')
    const name = page.locator('[id="person-dang.thi.ngoc.anh"]:visible')
    await name.click()
    await page.locator('#person-email').fill('khac@congty.vn')
    await page.keyboard.press('Escape')
    await page.getByText('Bỏ những gì vừa nhập?').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('#person-rights summary').click()
    await page.locator('#person-right-quan-tri-he-thong').check()
    await page.locator('#person-save').click()
    await page.getByText('Trao quyền quản trị cho Đặng Thị Ngọc Ánh?').waitFor()
    await capture(`people-rights-${width}`)
    await button('Trao quyền').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })

    // --- nobody found is said, and the way out is there ---
    await page.locator('#people-search').fill('zzzz')
    await page.getByText('Không tìm thấy ai khớp “zzzz”').waitFor()
    await capture(`people-none-${width}`)
    await button('Bỏ tìm và lọc').click()
    await page.locator('[id^="person-"]:visible').nth(1).waitFor()

    // --- the old addresses ---
    await open('as=ht', 'don-vi')
    assert.equal(await text('main h1'), 'Người và đơn vị')
    await open('as=ht', 'vai-tro')
    await page.getByRole('link', { name: /người$/ }).first().click()
    await page.locator('#role-filter').waitFor()
    await page.goBack()
    await page.locator('#role-add').waitFor()
    await capture(`roles-${width}`)

    // --- much, long and nothing; a list that does not load ---
    await open('as=ht&long=1&many=1', 'nguoi-dung')
    await page.getByRole('navigation', { name: /Trang|Phân trang/ }).first().waitFor()
    await capture(`people-long-${width}`)
    await open('as=ht&fail=/users', 'nguoi-dung')
    await page.getByText(/^Chưa tải được danh sách:/).waitFor()
    await button('Thử lại').first().waitFor()
    await capture(`people-fail-${width}`)

    // --- an extension: rights, add, the command with the key, connected, off and removed in one ---
    await open('as=ht&long=1', 'plugin')
    await page.locator('#plugin-search').fill('ty gia')
    await page.locator('#add-ty-gia').click()
    await page.getByText('Gửi dữ liệu ra ngoài tới: portal.vietcombank.com.vn').waitFor()
    await page.locator('[data-confirm]').click()
    await page.locator('#plugin-copy').click()
    const command = await copied()
    assert.match(command, /PLUGIN_CLIENT_SECRET='mock-/)
    assert.doesNotMatch(command, /dán khóa/)
    await page.getByText('Đang chờ dịch vụ kết nối').waitFor()
    await capture(`extension-run-${width}`)
    await page.getByText(/^Đã kết nối\./).waitFor({ timeout: 20000 })
    await page.locator('#plugin-run-done').click()
    await focused('plugin-ty-gia')
    await page.keyboard.press('Enter')
    await page.locator('#plugin-remove').click()
    await capture(`extension-remove-${width}`)
    await button('Tắt và gỡ').click()
    await page.locator('#add-ty-gia').waitFor()
    await page.locator('#plugin-search').fill('')
    await capture(`extensions-${width}`)
    await open('as=ht&khongKho=1', 'plugin?tab=catalog&plugin=ty-gia')
    await page.getByText('Chưa thấy tiện ích “ty-gia”').waitFor()
    await page.getByText('Thêm hai dòng này vào tệp').waitFor()
    await capture(`extensions-none-${width}`)

    // --- the system: a sentence, then what is down with its command ---
    await open('as=ht&hong=workflow', 'he-thong')
    await page.getByRole('heading', { name: 'Phần xử lý quy trình đang ngừng' }).waitFor()
    await page.locator('#trouble-workflow').getByRole('button', { name: /^Sao chép/ }).first().click()
    assert.equal(await copied(), 'docker compose logs --tail 50 flowable')
    await capture(`system-${width}`)
    await page.getByText('Xem tất cả dịch vụ').click()
    await capture(`system-all-${width}`)

    // --- the organization: a word with its example, kept over a look elsewhere, saved ---
    await open('as=goi', 'cai-dat')
    await page.locator('#settings-wording').click()
    await page.locator('#settings-word-donVi').fill('phòng ban')
    await page.getByText('Hiện ra: “Người và phòng ban”').waitFor()
    await page.evaluate(() => { location.hash = '#/viec' })
    await page.waitForFunction(() => !document.querySelector('#settings-form'))
    await page.goBack()
    assert.equal(await page.locator('#settings-word-donVi').inputValue(), 'phòng ban')
    await capture(`organization-${width}`)
    await page.locator('#settings-save').click()
    await page.getByText('Đã lưu, áp dụng ngay cho mọi người').waitFor()
    await page.locator('#settings-save').waitFor({ state: 'detached' })

    // --- setting up from the sample files as they are ---
    await open('as=goi', 'cai-dat?tab=pack')
    assert.equal(await text('main h1'), 'Thiết lập từ tệp')
    await page.evaluate(() => localStorage.clear())
    await open('as=goi', 'thiet-lap')
    const sample = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator(`#pack-sample-${id}`).click()]); return d.path() }
    const { readFileSync } = await import('node:fs')
    const units = readFileSync(await sample('don-vi')), people = readFileSync(await sample('nhan-vien'))
    assert.equal(units.subarray(0, 3).toString('hex'), 'efbbbf', 'Excel reads the letters')
    const file = (fileName, buffer) => ({ name: fileName, mimeType: 'text/csv', buffer })
    await page.locator('#pack-file-nhan-vien').setInputFiles(file('Danh sách.xlsx', Buffer.from('PK')))
    await page.getByText(/Đây là|là tệp Excel/).first().waitFor()
    await capture(`setup-excel-${width}`)
    await page.locator('#pack-files').setInputFiles([file('Phòng 2026.csv', units), file('Người 2026.csv', people)])
    await page.getByText('Đã chọn, 3 dòng').waitFor()
    await capture(`setup-files-${width}`)
    await page.locator('#pack-next-1').click()
    await page.getByText('Không có lỗi').waitFor()
    await capture(`setup-check-${width}`)
    await page.locator('#pack-next-2').click()
    await page.locator('#pack-next-3').waitFor()
    await capture(`setup-processes-${width}`)
  }
  assert.deepEqual(errors, [])
  console.log('administration: ok')
} finally { await browser.close() }
