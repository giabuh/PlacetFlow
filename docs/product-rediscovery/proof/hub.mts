// SPDX-License-Identifier: Apache-2.0
// A visitor finds a template and learns how to use it: the hub's real worker and pages, filled by its own seed script. No app needed.
// npm run build in hub/, then from the repository: PLAYWRIGHT_PATH=... node docs/product-rediscovery/proof/hub.mts   (CAPTURE_DIR=... keeps pictures)
import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { login, mstText, repoPackFiles } from '../../../hub/test/helpers.ts'
import { serveHub } from '../../../hub/test/serve.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')

const hub = await serveHub()
const boss = await login(hub.env, 9, 'duytri')
// A new hub takes the whole repository in one run, the pack included, although that is more than a day's share of uploads.
const seeded = await promisify(execFile)(process.execPath, [fileURLToPath(new URL('../../../hub/scripts/seed.mts', import.meta.url)), hub.url, boss])
assert.match(seeded.stdout, /đã đăng và duyệt pack doanh-nghiep-thuong-mai/)
const post = async (path: string, body: unknown) => {
  const res = await fetch(hub.url + path, { method: 'POST', headers: { cookie: boss, origin: hub.url, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  assert.ok(res.ok, await res.clone().text())
  return await res.json() as { id: string }
}
const add = async (body: unknown) => post(`/api/review/${(await post('/api/upload', body)).id}/approve`, {})
await add({ kind: 'plugin', tags: ['ke-toan'], manifest: JSON.stringify({ ...JSON.parse(mstText), id: 'co-ban-chay', title: 'Tiện ích có bản chạy', runtime: { image: 'ghcr.io/vi-du/anh@sha256:' + 'a'.repeat(64) } }) })

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', (e: Error) => errors.push(e.message))
    page.on('console', (m: { type: () => string; text: () => string }) => { if (m.type() === 'error') errors.push(m.text()) }) // the page's own security policy speaks here
    const shot = async (name: string) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' scrolls sideways')
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/hub-${name}-${width}.png`, fullPage: true })
    }
    const cards = page.locator('main a h2')
    const button = (name: string | RegExp) => page.getByRole('button', { name })

    // Find: what can be used today comes first; a word from inside the pack finds it; the way back keeps the search.
    await page.goto(hub.url)
    await cards.first().waitFor()
    assert.ok(await page.evaluate(() => document.fonts.check('15px "Be Vietnam Pro"')))
    assert.equal(await cards.first().innerText(), 'Doanh nghiệp thương mại')
    assert.equal(await page.getByRole('group', { name: 'Loại mẫu' }).getByRole('button').count(), 3)
    await shot('list')
    await page.keyboard.press('/')
    await page.keyboard.type('nghi phep')
    await page.getByText('1 mẫu', { exact: true }).waitFor()
    await button(/Quy trình và ứng dụng/).click()
    await page.waitForURL(/q=nghi\+phep&kind=quy-trinh/)
    await cards.first().click()

    // Use: the steps in order, the address of one's own PlacetFlow asked once.
    await page.getByRole('heading', { name: 'Dùng mẫu này' }).waitFor()
    assert.match(await page.title(), /^Doanh nghiệp thương mại/)
    assert.deepEqual((await page.locator('aside ol > li p.font-semibold').allInnerTexts()).map((s: string) => s.split(' ').slice(0, 2).join(' ')), ['Tải mẫu', 'Giải nén', 'Mở trang', 'Chọn tất'])
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Tải về (.zip)' }).click()])
    assert.equal(file.suggestedFilename(), 'doanh-nghiep-thuong-mai-1.0.0.zip')
    await page.getByLabel('Địa chỉ PlacetFlow của bạn').fill('http://congty.vn')
    await button('Lưu địa chỉ').click()
    await page.getByText(/chỉ dùng cho máy trong mạng nội bộ/).waitFor()
    await page.getByLabel('Địa chỉ PlacetFlow của bạn').fill('placetflow.congty.vn')
    await page.keyboard.press('Enter')
    assert.equal(await page.getByRole('link', { name: 'Mở Thiết lập từ tệp' }).getAttribute('href'), 'https://placetflow.congty.vn/#/cai-dat?tab=pack')
    await button('Chi tiết các bước tự động').waitFor()
    await page.getByRole('tab', { name: 'Đơn xin nghỉ phép' }).click()
    await shot('pack')
    if (width < 500) assert.ok(await page.evaluate(() => document.querySelector('aside')!.getBoundingClientRect().top < document.querySelector('[role=tablist]')!.getBoundingClientRect().top), 'the steps stand above the preview')
    await page.getByRole('link', { name: 'Tìm mẫu', exact: true }).last().click()
    await page.getByText('1 mẫu', { exact: true }).waitFor()
    assert.equal(await page.locator('#tim').inputValue(), 'nghi phep')

    // A plugin nobody can run says so and shows no step; one that can be run has its steps.
    await page.goto(hub.url + '/plugin/mst-check')
    await page.getByText('Người đăng chưa kèm bản chạy').waitFor()
    assert.equal(await page.locator('aside ol').count(), 0)
    assert.equal(await page.getByRole('link', { name: /PlacetFlow|tiện ích này/ }).filter({ hasNotText: /Kho mẫu|Mã nguồn/ }).count(), 0)
    assert.ok(!await page.getByText('taxCode').isVisible())
    await page.getByText('Chi tiết kỹ thuật').click()
    await page.getByText('taxCode').waitFor()
    await shot('plugin-closed')
    await page.goto(hub.url + '/plugin/co-ban-chay')
    assert.equal(await page.getByRole('link', { name: 'Mở tiện ích này' }).getAttribute('href'), 'https://placetflow.congty.vn/#/plugin?tab=catalog&plugin=co-ban-chay')
    await page.getByText('Xem hai dòng cần thêm').click()
    await page.getByText(/^PLUGIN_TRUSTED_KEYS=/).waitFor()
    await shot('plugin')

    // Older links, an unknown template, a hub that does not answer.
    await page.goto(hub.url + '/?kind=plugin')
    await page.getByText('21 mẫu', { exact: true }).waitFor()
    await page.route('**/api/items', (r: { abort: () => void }) => r.abort())
    await page.goto(hub.url)
    await page.getByText(/Không kết nối được máy chủ/).waitFor()
    assert.equal(await page.getByText('Kho chưa có mẫu nào').count(), 0)
    await page.unroute('**/api/items')
    await button('Thử lại').click()
    await page.getByText('22 mẫu', { exact: true }).waitFor()
    const before = errors.length
    await page.goto(hub.url + '/plugin/khong-co')
    await page.getByText('Kho không có mẫu này').waitFor()
    assert.equal(await button('Thử lại').count(), 0)
    errors.length = Math.min(before, errors.length)

    // Share: sign in, choose the files, read the check, send; then the reviewer answers.
    await page.goto(hub.url + '/dang-len')
    await page.getByRole('link', { name: 'Đăng nhập bằng GitHub' }).waitFor()
    await page.goto(`${hub.url}/auth/test?id=${width}&login=tacgia${width}`)
    await page.goto(hub.url + '/dang-len')
    await page.locator('input[type=file]').setInputFiles(repoPackFiles().map((f) => ({ name: f.name, mimeType: 'text/plain', buffer: Buffer.from(f.content) })))
    await page.getByLabel(/^Mã mẫu/).fill('mau-' + width)
    await page.getByLabel(/^Phiên bản/).fill('1.0.0')
    await page.getByText('Còn 1 chỗ cần sửa.').waitFor()
    assert.ok(await button('Gửi kiểm duyệt').isDisabled())
    await button('Nhân sự').click()
    await page.getByText(/^Gửi được rồi/).waitFor()
    await shot('share')
    await button('Gửi kiểm duyệt').click()
    await page.getByText('Đã gửi “Doanh nghiệp thương mại” để kiểm duyệt').waitFor()
    await page.getByRole('link', { name: 'Xem mẫu của tôi' }).click()
    await page.getByText('Chờ duyệt').first().waitFor()
    await shot('mine')

    await page.goto(hub.url + '/auth/test?id=9&login=duytri')
    await page.goto(hub.url + '/kiem-duyet')
    await button(new RegExp('tacgia' + width)).click()
    await button('Từ chối').click()
    const dialog = page.getByRole('dialog')
    assert.ok(await dialog.getByRole('button', { name: 'Từ chối' }).isDisabled())
    await dialog.getByLabel(/^Lý do/).fill('Thiếu hướng dẫn sử dụng')
    await shot('review')
    await dialog.getByRole('button', { name: 'Từ chối' }).click()
    await page.getByText(/^Đã từ chối “/).waitFor()

    await page.goto(`${hub.url}/auth/test?id=${width}&login=tacgia${width}`)
    await page.goto(hub.url + '/cua-toi')
    await page.getByText('Lý do: Thiếu hướng dẫn sử dụng').waitFor()
    await button(/^Xóa/).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Xóa' }).click()
    await page.getByText('Bạn chưa gửi mẫu nào').waitFor()
    await context.close()
  }
  // One request was cut off on purpose, once per width.
  assert.deepEqual(errors.filter((e) => !/ERR_FAILED/.test(e)), [])
  console.log('Hub: seed, search inside packs, usable first, steps with buttons, closed plugins, old links, failures, share, review and withdraw passed at 1440 and 390 px.')
} finally { await browser.close(); hub.close() }
