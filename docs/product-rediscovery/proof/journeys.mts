// SPDX-License-Identifier: Apache-2.0
// Two people who have never seen the product, in a real browser against the real server, engine and database: an administrator makes an
// application from a template, an employee and a colleague use it. Everything is reached by what the screen offers, never by an address.
//   (cd app && npx vite build)
//   THEN="$PWD/docs/product-rediscovery/proof/journeys.mts" bash docs/product-rediscovery/proof/applications.sh
// with PLAYWRIGHT_PATH and CHROME_PATH, and CAPTURE_DIR for screenshots. The sign-in page is answered here: Keycloak is not covered.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright') as typeof import('playwright')
const jose = createRequire(new URL('../../../app/package.json', import.meta.url))('jose') as typeof import('../../../app/node_modules/jose')
type Page = import('playwright').Page
const { APP_URL, GATEWAY, SERVICE_TOKEN, STACK_DIR, CAPTURE_DIR } = process.env as Record<string, string>
const ISSUER = 'http://pf.test/auth/realms/placetflow'
const signing = await jose.importJWK(JSON.parse(readFileSync(STACK_DIR + '/private.json', 'utf8')), 'RS256')

type Person = { username: string; name: string; roles: string[] }
const run = randomUUID().slice(0, 4)
// Groups of this run only, so a second run on the same stack starts with nobody having an application.
const MANAGERS = 'quan-ly-' + run, WORKERS = 'xuong-' + run, FITTERS = 'ky-thuat-' + run
const people = {
  admin: { username: 'quan-tri-' + run, name: 'Người quản trị', roles: ['quan-tri-quy-trinh', MANAGERS] },
  sender: { username: 'nguoi-gui-' + run, name: 'Người báo hỏng', roles: ['nhan-vien', WORKERS] },
  fitter: { username: 'nguoi-sua-' + run, name: 'Người sửa máy', roles: ['nhan-vien', FITTERS] },
} satisfies Record<string, Person>
const sub = (u: Person) => createHash('sha256').update(u.username).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-4$3-8$4-$5')
const token = (u: Person, more: Record<string, unknown> = {}) => new jose.SignJWT({ sub: sub(u), azp: 'placetflow-web', role: 'app_user', preferred_username: u.username,
  name: u.name, realm_access: { roles: u.roles }, ...more }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(ISSUER).setIssuedAt().setExpirationTime('2h').sign(signing)

const groups = await fetch(GATEWAY + '/data/vai_tro', { method: 'POST', headers: { authorization: 'Bearer ' + SERVICE_TOKEN, 'content-type': 'application/json', prefer: 'resolution=merge-duplicates' },
  body: JSON.stringify([[MANAGERS, 'Quản lý bảo trì'], [WORKERS, 'Nhân viên xưởng'], [FITTERS, 'Tổ kỹ thuật']].map(([ma, ten]) => ({ ma, ten: ten + ' ' + run }))) })
assert.ok(groups.ok, await groups.text())

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
// What the server itself holds in the end, asked with the person's own token.
async function get<T>(u: Person, path: string): Promise<T> {
  const res = await fetch(APP_URL + '/api' + path, { headers: { authorization: 'Bearer ' + await token(u) } })
  assert.equal(res.status, 200, path)
  return await res.json() as T
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const errors: string[] = []
let answers = 0, signedOut = 0
async function signIn(u: Person, width: 1440 | 390): Promise<Page> {
  const phone = width === 390
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, reducedMotion: 'reduce', locale: 'vi-VN', ...(phone && { hasTouch: true, isMobile: true }) })
  // What Keycloak answers: straight back with a code, then the tokens with the nonce that was asked for.
  let nonce = ''
  await context.route((url) => url.pathname.startsWith('/auth/'), async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/auth')) {
      nonce = url.searchParams.get('nonce')!
      const back = new URL(url.searchParams.get('redirect_uri')!)
      const own = back.hash.replace(/^#/, '')
      back.hash = (own ? own + '&' : '') + new URLSearchParams({ state: url.searchParams.get('state')!, session_state: 's', code: 'c' })
      return route.fulfill({ status: 302, headers: { location: back.href } })
    }
    if (url.pathname.endsWith('/token')) return route.fulfill({ json: { access_token: await token(u), id_token: await token(u, { nonce, aud: 'placetflow-web' }), refresh_token: await token(u, { typ: 'Refresh' }), expires_in: 7200, token_type: 'Bearer' } })
    if (url.pathname.endsWith('/logout')) { signedOut++; return route.fulfill({ status: 204 }) }
    return route.fulfill({ status: 404 })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const who = u.username.replace('-' + run, '') + ' ' + width
  const problem = (text: string) => { errors.push(who + ': ' + text); console.error('  ! ' + who + ': ' + text) }
  page.on('pageerror', (err) => problem(err.message))
  page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[Vue warn]')) problem(m.text() + ' ' + m.location().url) })
  page.on('response', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) answers++
    if (r.status() >= 500) problem(r.status() + ' ' + r.request().method() + ' ' + new URL(r.url()).pathname)
  })
  await page.goto(APP_URL)
  await page.getByRole('navigation').first().waitFor({ state: 'attached' })
  return page
}
// The controls a notice lies over, anywhere in these journeys: what a press on each of its points would have reached without it.
const hidden: string[] = []
const covered = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-notice], [aria-live] .shadow-overlay')].filter((n) => n.checkVisibility()).flatMap((n) => {
  const r = n.getBoundingClientRect(), found = new Set<string>()
  n.style.visibility = 'hidden'
  for (let x = r.left; x <= r.right; x += 4) for (let y = r.top; y <= r.bottom; y += 4) {
    const control = document.elementFromPoint(x, y)?.closest<HTMLElement>('a, button, input, select, textarea, summary, label, [role=combobox], [tabindex="0"]')
    if (control && !n.contains(control)) found.add(control.innerText || control.getAttribute('aria-label') || control.id)
  }
  n.style.visibility = ''
  return [...found]
}))
let shot = 0
async function capture(page: Page, name: string) {
  const width = page.viewportSize()!.width
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(350)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows at ' + width)
  hidden.push(...(await covered(page)).map((control) => name + ' ' + width + ': ' + control))
  if (CAPTURE_DIR) await page.screenshot({ path: CAPTURE_DIR + '/' + String(++shot).padStart(2, '0') + '-' + name + '-' + width + '.png' })
}
const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const link = (name: string | RegExp) => page.getByRole('link', { name, exact: typeof name === 'string' })
const field = (label: string | RegExp) => page.getByLabel(label, { exact: typeof label === 'string' })
const seen = (words: string | RegExp) => page.getByText(words).first().waitFor()
const dialog = () => page.getByRole('dialog')
// On screen from its first line to its last, with neither the bar at the top nor the buttons at the bottom over it.
const inView = (said: import('playwright').Locator) => said.evaluate((el) => {
  const r = el.getBoundingClientRect()
  return [r.top + 1, (r.top + r.bottom) / 2, r.bottom - 1].every((y) => { const at = document.elementFromPoint((r.left + r.right) / 2, y); return !!at && (el === at || el.contains(at)) })
})
// Said where the person is looking, and read out.
async function saidInView(words: string) {
  const said = page.getByRole('alert').filter({ hasText: words })
  await said.waitFor()
  await page.waitForTimeout(300)
  assert.ok(await inView(said), 'out of view: ' + words)
  assert.equal(await page.getByText('Failed to fetch').count(), 0)
}
let page!: Page
try {
  // The administrator keeps the machines of the workshop in a register first.
  page = await signIn(people.admin, 1440)
  await seen(/^Chào /)
  await link('Sổ dữ liệu').click()
  await link(/^Tạo sổ/).first().click()
  await field('Bảng của bạn').fill('Mã\tTên máy\tVị trí\nMAY-01\tMáy tiện số 1\tXưởng A\nMAY-02\tMáy phay\tXưởng B')
  await button('Tiếp tục').click()
  await field(/^Tên sổ/).fill('Máy móc ' + run)
  await page.getByRole('checkbox', { name: 'Phải điền' }).first().check()
  await capture(page, 'tao-so')
  await button('Tạo sổ với 2 dòng').click()
  await seen('Máy tiện số 1')
  await capture(page, 'so-co-du-lieu')

  // From the portal to a template, and the groups of the organization.
  await page.getByRole('navigation', { name: 'Chức năng' }).getByRole('link', { name: 'Trang chính' }).click()
  await button('Tạo quy trình').or(link('Tạo quy trình')).first().click()
  await seen('Tự tạo từng bước')
  await capture(page, 'chon-mau')
  await button(/^Bảo trì thiết bị/).click()
  await capture(page, 'chon-nhom')
  const pick = async (legend: string, name: string) => {
    await dialog().getByRole('group', { name: legend, exact: true }).getByRole('combobox').click()
    await page.getByRole('option', { name }).first().click()
  }
  await dialog().getByRole('radio', { name: 'Chọn nhóm' }).check()
  await pick('Nhóm được gửi', 'Nhân viên xưởng ' + run)
  await dialog().getByRole('radio', { name: 'Một nhóm' }).check()
  await dialog().getByLabel('Một nhóm làm mọi bước').check()
  await pick('Nhóm làm các bước', 'Tổ kỹ thuật ' + run)
  await capture(page, 'da-chon-nhom')
  await button('Tạo bản nháp').click()
  await dialog().waitFor({ state: 'detached' })
  await seen(/^Đã lưu trên máy này lúc/)
  await capture(page, 'ban-nhap')
  // One more thing to fill in on the first form, dragged between two others: a file.
  const drag = async (from: import('playwright').Locator, to: import('playwright').Locator, at: number) => {
    const a = (await from.boundingBox())!, b = (await to.boundingBox())!
    await page.mouse.move(a.x + 40, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + 80, b.y + at, { steps: 12 })
  }
  await button('Sửa bước Báo hỏng').click()
  await button('Sửa biểu mẫu').click()
  await capture(page, 'bieu-mau')
  const kinds = dialog().getByRole('button', { name: 'Thêm ô Tệp' })
  await drag(kinds, dialog().getByRole('region', { name: 'Xem trước' }).getByText(/^Mức độ/).first(), -20)
  await capture(page, 'keo-muc')
  await page.mouse.up()
  await seen('5 mục')
  await field('Tên mục').fill('Ảnh chụp chỗ hỏng')
  await field('Tên mục').press('Tab')
  await capture(page, 'muc-moi')
  await button('Đóng').click()

  // Every case is about one machine of the register: which register, which field holds the code, and the name fills itself in.
  await button('Giao diện').click()
  await capture(page, 'giao-dien')
  await button('Thiết lập ứng dụng').click()
  await button('Chọn sổ').click()
  await capture(page, 'chon-so')
  await dialog().getByRole('button', { name: new RegExp('Máy móc ' + run) }).click()
  await dialog().getByRole('combobox', { name: /Mục chứa mã/ }).click()
  await page.getByRole('option', { name: 'Mã thiết bị' }).click()
  await capture(page, 'noi-so')
  await seen('Cột này bắt buộc. Chọn mục để điền vào.')
  await button('Xong').click()
  await dialog().waitFor({ state: 'detached' })

  // A page changed by dragging: a line of advice above everything else.
  await page.getByRole('tab', { name: 'Thêm khối' }).or(button('Thêm khối')).first().click()
  await capture(page, 'them-khoi')
  await drag(button(/Đoạn chữ/).first(), page.locator('[data-block="records"]'), 14)
  await capture(page, 'keo-khoi')
  await page.mouse.up()
  await page.locator('[data-block="text"]').waitFor()
  await capture(page, 'khoi-moi')
  await page.getByRole('textbox', { name: 'Nội dung', exact: true }).fill('Máy đang nguy hiểm thì ngắt điện trước rồi mới báo.')
  await page.getByRole('textbox', { name: 'Nội dung', exact: true }).press('Tab')

  await button('Đưa vào sử dụng').click()
  await dialog().waitFor()
  // The name of the machine was left open above. The server refuses, and the way back leads to that very place.
  await seen('Chọn mục cho cột bắt buộc “Tên máy”.')
  assert.equal(await dialog().getByRole('button', { name: /^Đưa vào sử dụng/ }).isDisabled(), true)
  // One remark for a group, however many steps it has.
  assert.equal(await dialog().getByRole('listitem').filter({ hasText: 'Tổ kỹ thuật ' + run }).count(), 1)
  await dialog().getByText(/Tổ kỹ thuật .* \(4 bước\)/).waitFor()
  await dialog().getByText(/Nhân viên xưởng .*không ai trong nhóm này tạo được hồ sơ/).waitFor()
  await capture(page, 'chua-the-xuat-ban')
  await button(/^Mở thiết lập/).click()
  await dialog().getByRole('combobox', { name: /Cột “Tên máy”/ }).click()
  await page.getByRole('option', { name: 'Thiết bị', exact: true }).click()
  await capture(page, 'noi-so-du')
  await button('Xong').click()
  await dialog().waitFor({ state: 'detached' })
  await button('Đưa vào sử dụng').click()
  await seen('Quy trình sẽ chạy như sau')
  await seen(/Đã thử \d+ trường hợp/)
  await capture(page, 'xem-lai-xuat-ban')
  await dialog().getByRole('button', { name: /^Đưa vào sử dụng/ }).click()
  await seen('Đã đưa vào sử dụng')
  await button('Xong').click()
  await dialog().waitFor({ state: 'detached' })
  await capture(page, 'da-xuat-ban')

  // In the list of applications, and back from it to the pages: only the look changes this time.
  const inMenu = (name: string) => page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name }).or(page.getByRole('navigation', { name: 'Chức năng' }).getByRole('link', { name })).first()
  // Beside applications the managing pages are folded; once opened they stay open.
  const manage = async (name: string) => { await page.locator('#nav-fold-manage').waitFor(); if (!await inMenu(name).isVisible()) await page.locator('#nav-fold-manage').click(); await inMenu(name).click() }
  await manage('Quản lý quy trình')
  await page.getByRole('heading', { name: 'Quản lý quy trình' }).waitFor()
  await capture(page, 'danh-sach')
  await button(/^Thao tác khác với Bảo trì thiết bị/).click()
  await page.getByRole('menuitem', { name: 'Sửa giao diện' }).click()
  await page.locator('[data-block="text"]').waitFor()
  await page.locator('[data-block="text"]').click()
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: true }).fill('An toàn trước')
  await page.getByRole('textbox', { name: 'Tiêu đề', exact: true }).press('Tab')
  await button('Đưa vào sử dụng').click()
  await dialog().waitFor()
  assert.equal(await dialog().getByRole('radio', { name: /Chỉ giao diện/ }).isChecked(), true)
  await capture(page, 'chi-giao-dien')
  await dialog().getByRole('button', { name: /^Đưa vào sử dụng/ }).click()
  await seen('Đã đưa vào sử dụng')
  await button('Xong').click()
  await dialog().waitFor({ state: 'detached' })
  // Counted by what was put into use: the refused attempt has no number.
  await button('Thao tác khác').click()
  await page.getByRole('menuitem', { name: 'Phiên bản' }).click()
  await button('Dùng lại bản 1').click()
  await seen(/Không có việc nào của bản 1/)
  await capture(page, 'dung-lai')
  await button(/^Dùng bản 1 cho/).click()
  await button('Dùng lại bản 2').waitFor()
  await capture(page, 'da-quay-lai')
  await dialog().getByRole('button', { name: 'Đóng' }).first().click()
  await inMenu('Quản lý quy trình').click()
  await page.getByRole('heading', { name: 'Quản lý quy trình' }).waitFor()
  assert.equal(await page.getByText('Có sửa đổi chưa đưa vào sử dụng').count(), 0, 'nobody edited after the rollback')
  await capture(page, 'danh-sach-sau-quay-lai')
  await inMenu('Trang chính').click()
  await page.locator('#apps a').first().waitFor()
  await capture(page, 'cong-da-co-ung-dung')

  // The employee and the colleague, once with each of them on a phone. The second case is dear enough to need an approval.
  const records = async (u: Person) => {
    const [app] = await get<{ key: string }[]>(u, '/workspaces')
    return (await get<{ rows: { title: string; outcome: string; step: { name: string } | null; values: Record<string, unknown> }[] }>(u, '/workspaces/' + app.key + '/records')).rows
  }
  // From Trang chính into the application.
  const openApp = () => page.locator('#apps').getByRole('link', { name: /Bảo trì thiết bị/ }).click()
  for (const { sender, fitter, code, typed, name, cost } of [
    { sender: 1440, fitter: 390, code: 'MAY-01', typed: 'may01', name: 'Máy tiện số 1', cost: 1200000 },
    { sender: 390, fitter: 1440, code: 'MAY-02', typed: 'may 02', name: 'Máy phay', cost: 6000000 },
  ] as const) {
    page = await signIn(people.sender, sender)
    await seen('Bảo trì thiết bị')
    await capture(page, 'nguoi-gui-cong')
    await openApp()
    await button('Báo hỏng').first().click()
    await field(/^Mã thiết bị/).fill(typed)
    await field(/^Mã thiết bị/).press('Tab')
    await seen('Đã có trong sổ')
    await capture(page, 'nguoi-gui-goi-y')
    await button(new RegExp(code)).click()
    assert.equal(await field(/^Mã thiết bị/).inputValue(), code)
    await field(/^Thiết bị/).fill(name)
    await field(/^Tình trạng/).fill('Trục chính kêu to')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Chọn tệp').click()])
    await chooser.setFiles({ name: 'cho-hong.pdf', mimeType: 'application/pdf', buffer: PDF })
    await seen(/Đã tải lên/)
    await page.getByRole('combobox', { name: /Mức độ/ }).click()
    await page.getByRole('option', { name: 'Cần xử lý ngay' }).click()
    await capture(page, 'nguoi-gui-bieu-mau')
    await button('Gửi').click()
    await seen(/^Đã gửi\./)
    await page.getByRole('heading', { level: 1, name }).waitFor()
    await capture(page, 'nguoi-gui-da-gui')
    const senderPage = page

    page = await signIn(people.fitter, fitter)
    await seen('Cần bạn làm')
    await page.locator('#apps').getByRole('link', { name: /Bảo trì thiết bị.*1 việc đang chờ/ }).waitFor()
    await capture(page, 'nguoi-sua-cong')
    await openApp()
    const finish = async (step: string, picture: string, fill: () => Promise<void>, press = 'Hoàn thành', lost?: 'arrived' | 'never') => {
      const waiting = page.locator('[data-block="records"] li').filter({ hasText: name }).filter({ hasText: step })
      await waiting.getByRole('button').click()
      await fill()
      await capture(page, 'nguoi-sua-' + picture)
      const before = errors.length, step1 = (url: URL) => /^\/api\/tasks\/[^/]+$/.test(url.pathname)
      if (lost) await page.route(step1, async (route) => {
        if (route.request().method() !== 'POST') return route.fallback()
        if (lost === 'arrived') await route.fetch()
        await route.abort()
      })
      await button(press).click()
      if (press !== 'Hoàn thành') await dialog().getByRole('button', { name: press, exact: true }).click() // a decision is read once more in its sheet
      if (lost) {
        // The answer is lost: nobody presses again before asking, and asking tells which way it went.
        await saidInView('Chưa rõ lần gửi vừa rồi đã được nhận chưa')
        assert.ok(await button(press).isDisabled())
        await capture(page, 'nguoi-sua-mat-tra-loi-' + picture)
        await page.unroute(step1)
        await button('Kiểm tra lại').click()
        if (lost === 'arrived') {
          // The next step of the same case is this person's too, so it opens; what happened to the first is said in the case.
          const said = page.getByRole('main').getByText('Bước “' + step + '” đã hoàn thành: lần gửi trước của bạn đã được nhận. Bước đang mở bây giờ là “Nghiệm thu”.')
          await said.waitFor()
          await page.waitForTimeout(300)
          console.log('  Said at ' + page.viewportSize()!.width + ' px, top ' + Math.round((await said.boundingBox())!.y) + ': ' + await said.innerText())
          if (!await inView(said)) hidden.push('out of view at ' + page.viewportSize()!.width + ' (top ' + Math.round((await said.boundingBox())!.y) + '): what became of a lost answer on ' + step)
          // What was typed arrived, so nothing is offered to be copied.
          assert.equal(await page.getByText(/^Nội dung bạn đã điền ở bước/).count(), 0)
          await capture(page, 'nguoi-sua-da-nhan-' + picture)
          await page.locator('main header a').first().click()
        } else {
          await saidInView('nên lần gửi trước chưa được nhận')
          await capture(page, 'nguoi-sua-gui-lai-' + picture)
          await button(press).click()
        }
      }
      await waiting.waitFor({ state: 'detached' })
      if (lost) {
        const caused = errors.splice(before)
        assert.ok(caused.length > 0 && caused.every((e) => /ERR_FAILED|status of 40[34]/.test(e)), caused.join('\n'))
        console.log('  A lost answer on “' + step + '”, ' + (lost === 'arrived' ? 'the step was done' : 'the step was not done') + ': ended well')
      }
    }
    await finish('Kiểm tra', 'kiem-tra', async () => { await field(/^Nguyên nhân/).fill('Hỏng vòng bi'); await field(/^Chi phí dự kiến/).fill(String(cost)) })
    if (cost > 5000000) await finish('Duyệt chi phí', 'duyet', async () => {
      await seen('6.000.000')
    }, 'Duyệt')
    await finish('Sửa chữa', 'sua-chua', async () => { await seen('Hỏng vòng bi'); await field(/^Việc đã làm/).fill('Thay vòng bi'); await field(/^Chi phí thực tế/).fill('1100000') }, 'Hoàn thành', 'arrived')
    await finish('Nghiệm thu', 'nghiem-thu', async () => { await field(/^Kết quả chạy thử/).fill('Chạy êm') }, 'Hoàn thành', 'never')
    await page.getByRole('button', { name: /^Tất cả/, pressed: true }).waitFor() // nothing waits, so it opens on every case
    await capture(page, 'nguoi-sua-het-viec')

    // The colleague looks at it again, the sender sees how it ended. The file of a finished case still opens for both.
    const opensFile = async () => {
      const [answer] = await Promise.all([page.waitForResponse(/\/records\/[^/]+\/files\//), button(/^Mở Ảnh chụp chỗ hỏng/).click()])
      assert.equal(answer.status(), 200)
      assert.match(answer.headers()['content-type'], /^application\/pdf/)
      await page.getByText('Đang mở…').waitFor({ state: 'detached' })
      assert.equal(await page.getByText('Chưa mở được tệp').count(), 0)
    }
    await page.locator('[data-block="records"]').getByText(name).click()
    await page.getByText(/^Lịch sử xử lý/).click()
    await seen('Chạy êm')
    // The history begins with the application's own word for sending.
    await page.locator('main').getByText('Báo hỏng', { exact: true }).last().waitFor()
    assert.equal(await page.getByText('Gửi đề nghị').count(), 0)
    assert.equal(await page.getByText(/^Nội dung bạn đã điền ở bước/).count(), 0, 'nothing of a finished step is left over')
    for (const step of ['Sửa chữa', 'Nghiệm thu']) assert.equal(await page.getByText(step + ': đã hoàn thành').count(), 1, step + ' was done once')
    await opensFile()
    await capture(page, 'nguoi-sua-xem-lai')
    page = senderPage
    await page.reload() // it stands on the case that was sent
    await page.getByText(/^Lịch sử xử lý/).click()
    await seen('Nghiệm thu: đã hoàn thành')
    // One word for the end: approved only where a review step decided.
    await page.getByText(cost > 5000000 ? 'Đã duyệt' : 'Hoàn thành', { exact: true }).first().waitFor()
    await opensFile()
    await capture(page, 'nguoi-gui-ket-qua')
    assert.deepEqual((await records(people.sender)).filter((r) => r.title === name).map((r) => [r.outcome, r.step]), [['approved', null]])
    console.log('Case of ' + name + ' passed: sender ' + sender + ' px, colleague ' + fitter + ' px')
  }
  // The answer to a first send is lost. The person corrects the form and sends it again: told that the first one arrived, they decide.
  page = await signIn(people.sender, 1440)
  await openApp()
  await button('Báo hỏng').first().click()
  const send = () => button('Gửi').click()
  await field(/^Thiết bị/).fill('Dao phay')
  await field(/^Mã thiết bị/).fill('MAY-02')
  await field(/^Tình trạng/).fill('Dao mòn')
  await page.getByRole('combobox', { name: /Mức độ/ }).click()
  await page.getByRole('option', { name: 'Cần xử lý ngay' }).click()
  const before = errors.length
  await page.route((url) => url.pathname === '/api/requests', async (route) => { await route.fetch(); await route.abort() }, { times: 1 })
  await send()
  await saidInView('Biểu mẫu này đã được gửi một lần và chưa rõ lần đó có được nhận không.')
  await capture(page, 'nguoi-gui-mat-tra-loi')
  await field(/^Tình trạng/).fill('Dao mòn và mẻ')
  await send()
  await seen('Lần gửi trước của biểu mẫu này đã được nhận. Nội dung đang hiện chưa được gửi.')
  await button('Mở phiếu bảo trì đã gửi').waitFor()
  await capture(page, 'nguoi-gui-da-sua')
  await button('Gửi thành phiếu bảo trì mới').click()
  await seen(/^Đã gửi\./)
  assert.deepEqual((await records(people.sender)).filter((r) => r.title === 'Dao phay').map((r) => Object.values(r.values).find((v) => String(v).startsWith('Dao mòn'))).sort(), ['Dao mòn', 'Dao mòn và mẻ'])
  // The browser itself reports the lost answer and the refusal, nothing else.
  const caused = errors.splice(before)
  assert.ok(caused.length === 2 && caused[0].includes('ERR_FAILED') && caused[1].includes('409'), caused.join('\n'))
  console.log('A corrected form after a lost answer: told, then sent as a case of its own')

  // Signing out takes along what was typed and not sent.
  await page.locator('main header a').first().click()
  await button('Báo hỏng').click()
  await field(/^Tình trạng/).fill('Chữ gõ dở')
  const typedKept = () => page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }).includes('Chữ gõ dở'))
  await page.waitForTimeout(300)
  assert.equal(await typedKept(), true, 'an unsent form is kept for a reload')
  const left = page.url()
  await page.locator('#account').click()
  await capture(page, 'nguoi-gui-dang-xuat')
  // Signed out and in again, the browser starts at the first page, and the form is empty.
  await button('Đăng xuất').click()
  await seen('Bạn còn phần đang điền dở')
  await Promise.all([page.waitForResponse(/\/token$/), dialog().getByRole('button', { name: 'Đăng xuất', exact: true }).click()])
  await page.locator('#account').waitFor()
  assert.equal(new URL(page.url()).hash.replace('#/', ''), '', 'the front door, not the last page')
  await page.goto(left)
  await field(/^Tình trạng/).waitFor()
  assert.equal(signedOut, 1)
  assert.equal(await typedKept(), false, 'nothing typed is left after signing out')
  assert.equal(await field(/^Tình trạng/).inputValue(), '')
  await capture(page, 'nguoi-gui-sau-dang-xuat')
  console.log('Signed out: the unsent form is gone')

  // The administrator on a phone: the list and the pages can be read, drawing needs a computer.
  page = await signIn(people.admin, 390)
  await seen('Bảo trì thiết bị')
  await capture(page, 'quan-tri-cong')
  await button('Mở menu').click()
  await manage('Quản lý quy trình')
  await page.getByRole('heading', { name: 'Quản lý quy trình' }).waitFor()
  await capture(page, 'quan-tri-danh-sach')
  await button(/^Thao tác khác với Bảo trì thiết bị/).click()
  await page.getByRole('menuitem', { name: 'Sửa giao diện' }).click()
  await page.locator('[data-block="text"]').waitFor()
  await capture(page, 'quan-tri-trang')

  // Each case is kept with its machine; no second row was made for a code typed another way.
  page = await signIn(people.admin, 1440)
  await seen(/^Chào /)
  await manage('Sổ dữ liệu')
  await link('Máy móc ' + run).click()
  await seen(/^2 dòng\./)
  await link('MAY-01').click()
  await dialog().waitFor()
  await page.waitForLoadState('networkidle')
  // The same word as in the application: nobody approved this one.
  await dialog().getByText('Hoàn thành', { exact: true }).waitFor()
  await capture(page, 'so-ho-so-lien-quan')
  assert.equal(await dialog().getByRole('listitem').filter({ hasText: 'Máy tiện số 1' }).filter({ hasText: 'Bảo trì thiết bị' }).count(), 1)

  assert.ok(answers > 50, 'the real server answered')
  assert.deepEqual(errors, [])
  assert.deepEqual(hidden, [], 'a notice lies over a control, or something said is out of view')
  console.log('Both journeys passed; ' + answers + ' answers of the server, none 5xx, no console error')
} catch (e) {
  if (CAPTURE_DIR) await page?.screenshot({ path: CAPTURE_DIR + '/failed.png' })
  console.error(page?.url(), (await page?.locator('body').innerText())?.slice(-1500))
  throw e
} finally { await browser.close() }
