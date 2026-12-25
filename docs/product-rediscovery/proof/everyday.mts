// SPDX-License-Identifier: Apache-2.0
// The inbox, the catalog, my requests and tracking lead into applications, and stay as they were for a plain process.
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
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const open = async (user: string, path: string) => { await page.goto('about:blank'); await page.goto(base + '/?as=' + user + '&instant#/' + path) }
const at = (pattern: RegExp) => page.waitForFunction((source: string) => new RegExp(source).test(location.hash), pattern.source)
const check = async (name: string) => {
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows')
  if (process.env.CAPTURE_DIR) { await page.waitForTimeout(350); await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png', fullPage: true }) }
}
try {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })

    // Inbox: narrowed to one application, a task opened and left returns to the same list.
    await open('nv', 'viec')
    await page.locator('.task-open').first().waitFor()
    await check('everyday-inbox-' + width)
    await open('nv', 'viec?quy-trinh=nhap-kho')
    const row = page.locator('.task-open').first()
    await row.waitFor()
    assert.equal(await page.locator('#open-app').getAttribute('href'), '#/ung-dung/nhap-kho')
    await check('everyday-inbox-app-' + width)
    await row.focus()
    await page.keyboard.press('Enter')
    await at(/^#\/viec\/wt-/)
    await page.locator('main header a').first().click()
    await at(/^#\/viec\?quy-trinh=nhap-kho$/)
    await page.locator('#open-app').click()
    await at(/^#\/ung-dung\/nhap-kho$/)

    // Catalog: one card, one way in; an application begins inside it.
    await open('nv', 'quy-trinh')
    await page.locator('#create-nhap-kho').waitFor()
    await check('everyday-catalog-' + width)
    await page.locator('#create-nhap-kho').click()
    await at(/^#\/ung-dung\/nhap-kho\/create$/)

    // My requests: one application and its record page; the address of the request leads there by itself.
    await open('nv', 'de-nghi?quy-trinh=nhap-kho')
    await page.locator('[id^="case-nhap-kho-"]').first().waitFor()
    assert.equal(await page.locator('[id^="case-"]').count(), await page.locator('[id^="case-nhap-kho-"]').count())
    await check('everyday-mine-' + width)
    await open('nv', 'de-nghi/nhap-kho-1')
    await at(/^#\/ung-dung\/nhap-kho\/ho-so\/nhap-kho-1\?ve=mine$/)
    await page.locator('#request-state').waitFor()
    await check('everyday-track-' + width)
    await page.locator('main header a').first().click()
    await at(/^#\/de-nghi$/)
    await open('nv', 'de-nghi?quy-trinh=nhap-kho')
    await page.locator('[id^="case-nhap-kho-"]').first().click()
    await at(/^#\/ung-dung\/nhap-kho\/ho-so\/nhap-kho-/)

    // The old address of its list, and an empty one.
    await open('nv', 'bang-cong-viec?mot=nhap-kho')
    await at(/^#\/viec\?quy-trinh=nhap-kho$/)
    await page.locator('#open-app').waitFor()
    await open('nv&empty=1', 'viec?quy-trinh=nhap-kho')
    await page.getByText(/Không có hồ sơ nào đang chờ bạn/).waitFor() // this mock account has no process either, so no application is known
    await check('everyday-empty-' + width)

    // Nothing sent and no enrollment application: the words of the application, no account code.
    await open('nv&empty=1', 'de-nghi')
    await page.getByText(/^Bạn chưa gửi .+ nào\.$/).waitFor()
    await page.waitForTimeout(300)
    assert.equal(await page.getByText(/Mã tài khoản/).count(), 0)
    await check('everyday-mine-empty-' + width)
    await open('nv&empty=1', 'quy-trinh')
    await page.locator('main').waitFor()
    await page.waitForTimeout(300)
    await check('everyday-catalog-empty-' + width)
    // With one in use the code is there before anything was sent.
    await open('nv&intake=1', 'de-nghi')
    await page.getByText(/Mã tài khoản/).click()
    await page.getByRole('button', { name: 'Sao chép mã' }).waitFor()
    await check('everyday-mine-code-' + width)

    // Long names and long lists.
    for (const [flag, screens] of Object.entries({ long: ['viec', 'viec?quy-trinh=nhap-kho', 'quy-trinh', 'de-nghi', 'de-nghi/nhap-kho-1'], many: ['viec', 'viec?trang=2', 'de-nghi'] })) {
      for (const [i, path] of screens.entries()) {
        await open('nv&' + flag + '=1', path)
        await page.locator('.task-open:visible, [id^="case-"]:visible, [id^="create-"]:visible, #request-state:visible, main li:visible').first().waitFor()
        await check('everyday-' + flag + '-' + i + '-' + width)
      }
    }

    // A failed load says so.
    for (const [name, failing, path] of [['tasks', '/tasks', 'viec'], ['catalog', '/processes', 'quy-trinh'], ['mine', '/requests', 'de-nghi'], ['history', '/studio/mine', 'de-nghi'], ['track', '/requests/nhap-kho-1/timeline', 'de-nghi/nhap-kho-1']]) {
      await open('nv&fail=' + failing, path!)
      await page.getByText(/Lỗi thử nghiệm|Chưa tải được/).first().waitFor()
      if (name === 'tasks' || name === 'mine') await page.getByText(/^Chưa tải được (việc đang chờ bạn|đề nghị của bạn)/).waitFor() // not "nothing is waiting"
      await check('everyday-error-' + name + '-' + width)
    }

    // One list that fails leaves the others alone.
    await open('nv&fail=/requests', 'viec')
    await page.locator('.task-open').first().waitFor()
    assert.equal(await page.getByText(/Chưa tải được/).count(), 0)

    // A process that declares no workspace: no trace of applications.
    await open('sv', 'de-nghi')
    await page.locator('[id^="case-"]').first().waitFor()
    assert.equal(await page.locator('#mine-app').count(), 0)
    await page.locator('[id^="case-"]').first().click()
    await at(/^#\/de-nghi\//)
    await page.getByText(/Lịch sử xử lý/).waitFor()
    await open('sv', 'quy-trinh')
    await page.locator('[id^="create-"]').first().waitFor()
    assert.match((await page.locator('[id^="create-"]').first().getAttribute('href'))!, /^#\/quy-trinh\//)
    await check('everyday-plain-' + width)
  }

  // A notice covers no control, at the top and at the bottom of the next page, and moves nothing.
  // It is kept from leaving by itself, so that every page is looked at with it.
  const watched = await browser.newPage({ reducedMotion: 'reduce' })
  await steady(watched)
  watched.setDefaultTimeout(12000)
  watched.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
  await watched.addInitScript(() => { const real = window.setTimeout; window.setTimeout = ((f: () => void, ms?: number, ...more: unknown[]) => ms === 4200 ? 0 : real(f, ms, ...more)) as typeof setTimeout })
  // What a press on each point of the notice would have reached without it. On a phone it stands above the bar as the bar stands above the
  // page: until the page is scrolled to its end only what never scrolls counts.
  const covered = (scrolls: boolean) => watched.evaluate((scrolls) => {
    const notices = [...document.querySelectorAll<HTMLElement>('[data-notice], [aria-live] .shadow-overlay')].filter((n) => n.checkVisibility())
    return notices.length !== 1 ? ['notices: ' + notices.length] : notices.flatMap((n) => {
      const r = n.getBoundingClientRect(), found = new Set<string>()
      n.style.visibility = 'hidden'
      for (let x = r.left; x <= r.right; x += 4) for (let y = r.top; y <= r.bottom; y += 4) {
        const control = document.elementFromPoint(x, y)?.closest<HTMLElement>('a, button, input, select, textarea, summary, label, [role=combobox], [tabindex="0"]')
        if (control && !n.contains(control) && !(scrolls && control.closest('main'))) found.add(control.innerText || control.getAttribute('aria-label') || control.id)
      }
      n.style.visibility = ''
      return r.left < 0 || r.right > innerWidth ? ['outside the window'] : [...found]
    })
  }, scrolls)
  for (const width of [390, 768, 1024, 1440]) {
    await watched.setViewportSize({ width, height: 600 }) // low, so that the forms scroll under the bar
    await watched.goto('about:blank')
    await watched.goto(base + '/?as=nv&instant&mo=page#/viec?quy-trinh=nhap-kho')
    await watched.locator('.task-open').first().waitFor()
    // open-wt-<case>-<step> of the second case that waits.
    const [, second] = await watched.locator('.task-open').evaluateAll((all) => all.map((x) => x.id.replace('open-', '')))
    const finish = watched.getByRole('button', { name: 'Hoàn thành', exact: true })
    // The page's own notices, whatever screen says them today.
    await watched.evaluate(async (src) => { const { toast } = await import(src); toast({ title: 'Đã lưu thay đổi', message: 'Phiếu nhập kho của phòng Hành chính' }) }, '/src/ui/toast.ts')
    await watched.locator('[data-notice]:visible').getByText(/Đã lưu thay đổi/).waitFor()
    for (const [name, path, ready] of [['task', 'viec/' + second, finish], ['step', 'ung-dung/nhap-kho/ho-so/' + second!.slice(3, -2) + '?lam=1', finish],
      ['form', 'ung-dung/nhap-kho/create', watched.locator('main form')], ['plain-form', 'quy-trinh/nhap-kho', watched.locator('main form')]] as const) {
      await watched.evaluate((to) => { location.hash = '#/' + to }, path)
      await ready.first().waitFor()
      for (const end of [false, true]) {
        await watched.evaluate((down) => scrollTo(0, down ? document.body.scrollHeight : 0), end)
        await watched.waitForTimeout(100)
        assert.deepEqual(await covered(width < 640 && !end), [], `${name} at ${width}${end ? ', scrolled down' : ''}`)
        if (process.env.CAPTURE_DIR) await watched.screenshot({ path: `${process.env.CAPTURE_DIR}/notice-${name}-${end ? 'end' : 'top'}-${width}.png` })
      }
    }
    const places = () => watched.locator('header button:visible, main button:visible, main input:visible').evaluateAll((all) => all.filter((x) => !x.closest('[data-notice]')).map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y] }))
    const before = await places()
    await watched.getByRole('button', { name: 'Đóng thông báo' }).click()
    // The search field comes back where the notice stood; on a phone it never left. All that was there stays where it was.
    const after = (await places()).map(String)
    assert.deepEqual(before.filter((x) => !after.includes(String(x))), [], 'nothing moves when the notice goes at ' + width)
    assert.ok(await watched.locator('#open-search').isVisible())
  }
  await watched.close()

  assert.deepEqual(errors, [])
  console.log('Inbox, catalog, my requests, tracking and the focused list follow the application; a plain process is unchanged.')
} catch (e) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(-900))
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/everyday-error.png' })
  throw e
} finally { await browser.close() }
