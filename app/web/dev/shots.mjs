// SPDX-License-Identifier: Apache-2.0
// Screenshots every screen of the mock app (start it first: `npm run dev:mock`) and checks what a picture cannot:
// no sideways page scroll, keyboard behaviour. Usage: node web/dev/shots.mjs [screen ... | behaviour | canvas]  → web/dev/shots/*.png
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { verify, DAU_SO, USERS, tasks as tasksOf, requests, startable } from './fixtures.js'
import { routeOf } from '../src/core/router.js'

// Playwright is not a project dependency: use a local or the global install.
let chromium
// Third place: a project of this machine whose playwright matches the installed Chromium build (same as canvas-freeze.mjs).
for (const base of [import.meta.url, () => `${execSync('npm root -g').toString().trim()}/`, () => '/home/giabao/dev/hutech-admit/e2e/']) {
  try {
    ;({ chromium } = createRequire(typeof base === 'function' ? base() : base)('playwright'))
    break
  } catch { /* try the next location */ }
}
if (!chromium) {
  console.error('Cần Playwright (npm i -g playwright) để chụp ảnh.')
  process.exit(2)
}

const BASE = process.env.BASE ?? 'http://localhost:5173'
const OUT = fileURLToPath(new URL('./shots/', import.meta.url))
const WIDTHS = [[1440, 900], [390, 844]]
// Every mock account (api.mock.js ?as=) is photographed.
const ACCOUNTS = Object.keys(USERS)
// The student's first request: the one request page (#/de-nghi/:id) the tracking screen is photographed on.
const TRACKED = requests()[0].process_instance_id
// Screens to photograph: file id → route (routeOf name and params), or a function of the account giving one (null: the
// screen does not apply to it). The behaviour checks click through the sidebar instead.
const SCREENS = {
  home: ['home'], overview: ['overview'], catalog: ['catalog'],
  // The first process the account may start; an account that starts none has no form to show.
  new: (as) => (startable(as).length ? ['start', { key: startable(as)[0].key }] : null),
  mine: ['mine'], track: ['track', { id: TRACKED }], tasks: ['tasks'], docs: ['docs'], insights: ['insights'], admin: ['admin'],
  settings: (as) => (as === 'lead' ? ['settings'] : null),
  canvas: (as) => (USERS[as].realm_access.roles.includes('quan-tri-quy-trinh') ? ['canvas'] : null),
  users: (as) => (as === 'ht' ? ['users'] : null),
  units: (as) => (as === 'ht' ? ['units'] : null),
  roles: (as) => (as === 'ht' ? ['roles'] : null),
  system: (as) => (as === 'ht' ? ['system'] : null),
  canvasOpen: (as) => (as === 'admin' ? ['canvasOpen', { key: 'de-nghi-chi-phi' }] : null),
}
const targetOf = (id, as) => (typeof SCREENS[id] === 'function' ? SCREENS[id](as) : SCREENS[id])
// Screens added with the overview, catalog and tracking pages: also checked at 820px, between the two shot widths.
const NEW_SCREENS = ['home', 'overview', 'catalog', 'track', 'canvas', 'canvasOpen', 'users', 'units', 'roles', 'system']
const TITLES = { mine: 'Đề nghị của tôi', tasks: 'Hộp việc', docs: 'Văn bản' }
const wanted = process.argv.slice(2)
const want = (name) => !wanted.length || wanted.includes(name)
let failures = 0
// Checks that could not run on this data: printed when skipped and named again in the summary, never hidden.
const skipped = []
const skip = (label, why) => {
  console.log(`SKIP ${label} (${why})`)
  skipped.push(label)
}

const report = (ok, label) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`)
  if (!ok) failures++
}
const settle = (page) => page.waitForTimeout(400)

async function noSideScroll(page, label) {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  report(scroll <= width, `${label}: không cuộn ngang (${scroll} ≤ ${width})`)
}

// Clicks a sidebar item, as a user would (the page is not reloaded). The sidebar is a drawer below 760px: open it first
// when its toggle is visible.
async function clickNav(page, title) {
  const item = page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: title })
  if (!(await item.count())) return false
  const toggle = page.getByRole('button', { name: 'Mở menu' })
  if (await toggle.isVisible().catch(() => false)) await toggle.click()
  await item.first().click()
  await settle(page)
  return true
}

// Opens a route by its address. False when the app sent it elsewhere (a page the account may not open).
async function go(page, query, [name, params, q]) {
  const hash = routeOf(name, params, q)
  await page.goto(`${BASE}/${query}${hash}`)
  await settle(page)
  return (await page.evaluate(() => location.hash)) === hash
}

async function shoot(page, name, label) {
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true })
  await noSideScroll(page, label)
}

// The longest name and words the settings screen accepts, with no spaces (mock ?long=1): nothing may push the page sideways.
async function longWords(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  for (const as of ACCOUNTS) {
    for (const id of Object.keys(SCREENS)) {
      const target = targetOf(id, as)
      if (target && await go(page, `?as=${as}&long=1`, target)) await noSideScroll(page, `long/${as}/${id}`)
    }
  }
  await page.close()
}

// Extra checks per screen; each gets the page at the given width.
const CHECKS = {
  users: [async (page, label) => {
    await page.getByRole('button', { name: 'Thêm người dùng' }).click()
    await settle(page)
    report(await page.evaluate(() => document.activeElement?.id === 'user-username'), `${label}: mở hộp thoại thì ô tên đăng nhập được focus`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-dialog.png` })
    await page.keyboard.press('Escape')
    await settle(page)
    report(!(await page.getByRole('dialog').count()), `${label}: Esc đóng hộp thoại`)
    // nv.003 has a unit: no "Chưa thuộc…" option; tp-hcth is managed by the Units page: its checkbox is disabled.
    await page.getByRole('button', { name: 'Sửa nv.003' }).click()
    await settle(page)
    report(!(await page.locator('#user-unit option', { hasText: /^Chưa thuộc/ }).count()), `${label}: người đã có hồ sơ không có lựa chọn "Chưa thuộc…"`)
    report(await page.getByRole('checkbox', { name: /Trưởng phòng Hành chính/ }).isDisabled(), `${label}: vai trò do trang đơn vị quản lý bị khóa`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-edit.png` })
    await page.keyboard.press('Escape')
    await settle(page)
  }],
  units: [async (page, label) => {
    await page.getByRole('button', { name: /^Thêm /, exact: false }).first().click()
    await settle(page)
    report(await page.evaluate(() => document.activeElement?.id === 'unit-name'), `${label}: mở hộp thoại thì ô tên được focus`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-dialog.png` })
    await page.keyboard.press('Escape')
    await settle(page)
    report(!(await page.getByRole('dialog').count()), `${label}: Esc đóng hộp thoại`)
    await page.getByRole('button', { name: /^Sửa Phòng Quản trị/ }).click()
    await settle(page)
    await page.getByRole('searchbox', { name: 'Tìm người duyệt' }).fill('nv.002')
    await page.waitForTimeout(700)
    await page.getByRole('list', { name: 'Kết quả tìm kiếm' }).getByRole('button').first().click()
    await settle(page)
    const chips = page.getByRole('list', { name: 'Người duyệt đã chọn' }).getByRole('listitem')
    report((await chips.count()) === 1, `${label}: thêm một người duyệt thành một chip`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-chip.png` })
    await chips.first().getByRole('button').click()
    report((await chips.count()) === 0, `${label}: bỏ chip`)
    await page.keyboard.press('Escape')
    await settle(page)
    // A create whose approvers fail to save (mock ?fail=create-approvers): the dialog closes, the unit is listed.
    await go(page, '?as=ht&fail=create-approvers', ['units'])
    await page.getByRole('button', { name: /^Thêm / }).first().click()
    await settle(page)
    await page.locator('#unit-name').fill('Phòng thử nghiệm')
    await page.getByRole('searchbox', { name: /^Tìm / }).fill('nv.002')
    await page.waitForTimeout(700)
    await page.getByRole('list', { name: 'Kết quả tìm kiếm' }).getByRole('button').first().click()
    await page.getByRole('button', { name: 'Lưu' }).click()
    await settle(page)
    report(!(await page.getByRole('dialog').count()), `${label}: tạo lỗi 502 thì hộp thoại đóng`)
    report((await page.getByRole('button', { name: 'Sửa Phòng thử nghiệm' }).count()) === 1, `${label}: đơn vị vừa tạo có trong danh sách`)
  }],
  roles: [async (page, label) => {
    await page.getByRole('button', { name: 'Thêm vai trò' }).click()
    await settle(page)
    report(await page.evaluate(() => document.activeElement?.id === 'role-name'), `${label}: mở hộp thoại thì ô tên được focus`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-dialog.png` })
    await page.locator('#role-name').fill('Kế toán')
    await page.getByRole('button', { name: 'Lưu' }).click()
    await settle(page)
    report(!(await page.getByRole('dialog').count()), `${label}: lưu xong thì hộp thoại đóng`)
    report((await page.getByRole('button', { name: 'Sửa tên Kế toán' }).count()) === 1, `${label}: vai trò mới có trong bảng`)
    report((await page.getByText('Đã thêm vai trò').count()) >= 1, `${label}: có thông báo`)
    await page.getByRole('button', { name: 'Đặt tên khao-thi' }).click()
    await settle(page)
    await page.locator('#role-name').fill('Khảo thí')
    await page.getByRole('button', { name: 'Lưu' }).click()
    await settle(page)
    report((await page.getByRole('button', { name: 'Sửa tên Khảo thí' }).count()) === 1, `${label}: vai trò vừa đặt tên vào bảng`)
    report((await page.getByRole('button', { name: 'Đặt tên khao-thi' }).count()) === 0, `${label}: không còn ở mục chưa có tên`)
    report((await page.getByText('Trưởng phòng Hành chính - Tổng hợp').count()) > 0 && (await page.getByRole('button', { name: 'Sửa tên Trưởng phòng Hành chính - Tổng hợp' }).count()) === 0, `${label}: vai trò của đơn vị không có Sửa tên`)
  }],
  tasks: [async (page, label) => {
    if (label === 'sv/tasks/1440') {
      const h1 = (await page.locator('h1').innerText()).trim()
      const navHas = await page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: /Cần bổ sung/ }).count()
      report(h1 === 'Cần bổ sung' && navHas === 1, `${label}: người gửi thấy "Cần bổ sung" trên thanh bên và tiêu đề trang`)
    }
    const open = page.getByRole('button', { name: 'Mở', exact: true })
    if (!(await open.count())) return
    await open.first().click()
    await settle(page)
    if (label === 'sv/tasks/1440') {
      const alertText = await page.locator('main [role="status"]').first().innerText().catch(() => '')
      report(alertText.includes('Yêu cầu bổ sung'), `${label}: trang bổ sung đưa yêu cầu của cán bộ lên đầu`)
    }
    await shoot(page, label.replaceAll('/', '-') + '-detail', `${label}/hồ sơ`)
    await page.getByRole('button', { name: 'Quay lại' }).click()
    await settle(page)
  }],
  docs: [async (page, label, w) => {
    const revoke = page.getByRole('button', { name: 'Thu hồi' })
    if (!(await revoke.count())) return
    await revoke.first().click()
    await settle(page)
    report(await page.evaluate(() => document.activeElement?.id === 'revoke-reason'), `${label}: mở hộp thoại thì ô lý do được focus`)
    await page.screenshot({ path: `${OUT}${label.replaceAll('/', '-')}-dialog.png` })
    await page.keyboard.press('Escape')
    await settle(page)
    report(!(await page.getByRole('alertdialog').count()), `${label}: Esc đóng hộp thoại`)
    report(await page.evaluate(() => document.activeElement?.textContent.trim() === 'Thu hồi'), `${label}: focus trở về nút Thu hồi`)
    if (w < 760) {
      const box = await page.locator('aside').boundingBox()
      report(box.x + box.width <= 0, `${label}: Esc không mở lại ngăn kéo`)
    }
  }],
}

async function open(browser, query, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  await page.goto(`${BASE}/${query}`)
  await settle(page)
  return page
}
const focused = (page) => page.evaluate(() => {
  const el = document.activeElement
  return { label: el?.getAttribute('aria-label') ?? el?.textContent.trim(), inDrawer: !!el?.closest('aside'), inDialog: !!el?.closest('[aria-modal]'), body: el === document.body }
})

// Behaviour a screenshot cannot show: locks while loading, kept input, keyboard focus, widths between the two shots.
async function behaviour(browser) {
  if (want('behaviour') || want('settings')) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    report(await go(page, '?as=lead', ['settings']), 'cài đặt: lead mở được')
    await noSideScroll(page, 'cài đặt/lead/390')
    await page.locator('#settings-word-hoSo').fill('phiếu yêu cầu')
    await page.getByRole('button', { name: 'Lưu cài đặt' }).click()
    await settle(page)
    report(await page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: 'Cài đặt' }).count() === 1, 'cài đặt: mục trên menu')
    report(!(await go(page, '?as=sv', ['settings'])), 'cài đặt: sv bị chuyển về tổng quan')
    report(!(await go(page, '?as=admin', ['settings'])), 'cài đặt: quản trị quy trình bị chuyển về tổng quan')
    await page.close()
  }
  let page = await open(browser, `?as=ctsv${routeOf('overview')}`, 1440)
  await clickNav(page, TITLES.tasks)
  const batch = page.getByRole('button', { name: /hồ sơ hợp lệ/ })
  await batch.click()
  let early = false
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(25)
    const stale = (await page.getByRole('button', { name: 'Mở', exact: true }).count()) > 4
    if (stale && (await batch.evaluateAll((els) => els.some((e) => !e.disabled)))) early = true
  }
  report(!early, 'duyệt hàng loạt: nút còn khóa đến khi danh sách tải lại xong')
  await page.getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(page)
  await page.locator('#f-decision').selectOption('duyet')
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  early = false
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(25)
    const rows = page.getByRole('button', { name: 'Mở', exact: true })
    if ((await rows.count()) > 3 && (await rows.evaluateAll((els) => els.some((e) => !e.disabled)))) early = true
  }
  report(!early, 'xác nhận hồ sơ: danh sách cũ không mở được trong lúc tải lại')
  await page.getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(page)
  await page.locator('#f-comment').fill('Ý kiến đang soạn')
  await clickNav(page, TITLES.tasks)
  report((await page.locator('#f-comment').inputValue().catch(() => '')) === 'Ý kiến đang soạn', 'bấm lại "Hộp việc" không mất ý kiến đang soạn')
  await page.close()

  page = await open(browser, `?as=sv${routeOf('overview')}`, 1440)
  await clickNav(page, 'Danh mục quy trình')
  await page.getByRole('button', { name: 'Gửi đề nghị: Giấy xác nhận sinh viên' }).click()
  await settle(page)
  await page.locator('#f-title').fill('Giữ lại khi chuyển trang')
  await clickNav(page, TITLES.mine)
  await clickNav(page, 'Danh mục quy trình')
  await page.getByRole('button', { name: 'Gửi đề nghị: Giấy xác nhận sinh viên' }).click()
  await settle(page)
  report((await page.locator('#f-title').inputValue().catch(() => '')) === 'Giữ lại khi chuyển trang', 'biểu mẫu đang điền còn nguyên khi quay lại')
  await page.close()

  page = await open(browser, `?as=ctsv${routeOf('overview')}`, 390)
  await page.keyboard.press('Tab')
  report((await focused(page)).label === 'Mở menu', '390: Tab đầu tiên tới nút ☰, không vào ngăn kéo đang đóng')
  await page.keyboard.press('Enter')
  await settle(page)
  report((await focused(page)).inDrawer, '390: mở ngăn kéo bằng bàn phím thì focus vào ngăn kéo')
  await page.keyboard.press('Escape')
  await settle(page)
  report((await focused(page)).label === 'Mở menu', '390: Esc đóng ngăn kéo và trả focus về ☰')
  await page.close()

  page = await open(browser, `?as=ctsv${routeOf('overview')}`, 1440)
  await clickNav(page, 'Văn bản')
  await page.getByRole('button', { name: 'Thu hồi' }).first().click()
  await settle(page)
  let trapped = true
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    const f = await focused(page)
    if (!f.inDialog && !f.body) trapped = false
  }
  report(trapped, 'hộp thoại giữ focus bên trong khi bấm Tab')
  await page.keyboard.press('Escape')
  await settle(page)
  report(!(await page.getByRole('alertdialog').count()), 'Esc đóng hộp thoại cả khi focus không ở trong hộp thoại')
  await page.close()

  const DOC0 = '/documents/00000000-0000-4000-8000-000000000000/revoke'
  page = await open(browser, `?as=ctsv&fail=${DOC0}${routeOf('overview')}`, 1440)
  await clickNav(page, 'Văn bản')
  // The description names the document of the row the dialog was opened from: its own type label.
  const revokeRow = page.locator('tr, li').filter({ has: page.getByRole('button', { name: 'Thu hồi' }) }).first()
  const docLabel = (await revokeRow.locator('td, [data-doc-title]').first().locator('span').first().innerText()).trim()
  await revokeRow.getByRole('button', { name: 'Thu hồi' }).click()
  await settle(page)
  const dialog = page.getByRole('alertdialog')
  const describedBy = await dialog.getAttribute('aria-describedby')
  report(!!docLabel && !!describedBy && (await page.locator(`[id="${describedBy}"]`).innerText()).includes(docLabel), 'hộp thoại có aria-describedby trỏ tới mô tả')
  await page.locator('#revoke-reason').fill('Lý do đã gõ')
  await page.getByRole('button', { name: 'Xác nhận thu hồi' }).click()
  await settle(page)
  report((await dialog.count()) === 1 && (await page.locator('#revoke-reason').inputValue()) === 'Lý do đã gõ', 'thu hồi lỗi: hộp thoại vẫn mở, giữ lý do đã gõ')
  report((await dialog.getByRole('alert').innerText().catch(() => '')).includes('Lỗi thử nghiệm'), 'thu hồi lỗi: báo lỗi ngay trong hộp thoại')
  await page.close()

  page = await open(browser, `?as=ctsv${routeOf('overview')}`, 1440)
  await clickNav(page, 'Văn bản')
  await page.getByRole('button', { name: 'Thu hồi' }).first().click()
  await settle(page)
  await page.locator('#revoke-reason').fill('Sinh viên đã thôi học')
  await page.getByRole('button', { name: 'Xác nhận thu hồi' }).click()
  await settle(page)
  report((await focused(page)).label === 'Tải PDF', 'thu hồi xong: focus về nút "Tải PDF" cùng dòng')
  await page.close()

  // Quick search (Ctrl+K): opens with focus in the combobox, finds accented items from unaccented query, navigates on Enter,
  // closes on Esc and restores focus; photographed open with results at 1440 and 390 px.
  for (const w of [1440, 390]) {
    page = await open(browser, `?as=sv${routeOf('overview')}`, w)
    const searchBtn = page.getByRole('banner').getByRole('button', { name: 'Tìm nhanh' })
    await searchBtn.focus()
    await page.keyboard.press('Control+k')
    await settle(page)
    report(await page.evaluate(() => document.activeElement?.id === 'quick-search-input'), `tìm nhanh ${w}: Ctrl+K mở hộp, focus trong ô nhập`)
    await page.keyboard.type('giay xac nhan')
    await settle(page)
    const paletteText = await page.getByRole('dialog', { name: 'Tìm nhanh' }).innerText()
    report(paletteText.includes('Giấy xác nhận sinh viên') && paletteText.includes('Giấy xác nhận vay vốn'), `tìm nhanh ${w}: gõ không dấu "giay xac nhan" ra kết quả có dấu`)
    await shoot(page, `tim-nhanh-${w}`, `tìm nhanh/${w}`)
    await page.keyboard.press('Escape')
    await settle(page)
    report(!(await page.getByRole('dialog', { name: 'Tìm nhanh' }).count()) && (await focused(page)).label?.startsWith('Tìm nhanh'), `tìm nhanh ${w}: Esc đóng hộp và trả focus về nút Tìm nhanh`)
    await page.close()
  }
  page = await open(browser, `?as=sv${routeOf('overview')}`, 1440)
  await page.keyboard.press('Control+k')
  await settle(page)
  await page.keyboard.type('giay xac nhan vay von')
  await settle(page)
  await page.keyboard.press('Enter')
  await settle(page)
  report((await page.evaluate(() => location.hash)).startsWith('#/de-nghi/'), 'tìm nhanh: Enter trên đề nghị mở đúng trang theo dõi')
  await page.keyboard.press('Control+k')
  await settle(page)
  await page.keyboard.type('2280600001')
  await settle(page)
  await page.keyboard.press('Enter')
  await settle(page)
  report((await page.evaluate(() => location.hash)).startsWith('#/van-ban?q=') && (await page.getByRole('searchbox').inputValue()) === '2280600001',
    'tìm nhanh: chọn văn bản mở #/van-ban?q= và điền sẵn ô tìm')
  await page.close()
  page = await open(browser, `?as=sv&fail=/documents${routeOf('overview')}`, 1440)
  await page.keyboard.press('Control+k')
  await settle(page)
  report((await page.getByRole('dialog', { name: 'Tìm nhanh' }).innerText()).includes('Không tải được văn bản'),
    'tìm nhanh: /api/documents lỗi thì ghi "Không tải được văn bản", các nhóm khác vẫn chạy')
  await page.close()

  // Tier 3 app portal (#/): first page after sign-in, lists the 3 tiles with icons and task count badge, external links
  // open in a new tab with noopener, workspace tile opens #/tong-quan, sidebar brand and topbar button return to #/.
  page = await open(browser, '?as=ctsv', 1440)
  const appsText = await page.locator('main').innerText()
  report((await page.locator('h1').innerText()).trim() === `Chào ${USERS.ctsv.name}` &&
    ['Đề nghị và phê duyệt', 'Chat', 'Tài khoản của tôi', `${tasksOf('ctsv').length} việc cần xử lý`].every((t) => appsText.includes(t)),
    'cổng ứng dụng: trang đầu hiện lời chào, đủ 3 ô và số việc cần xử lý')
  const extAttrs = await page.getByRole('link', { name: /Tài khoản của tôi/ }).evaluate((a) => ({ target: a.getAttribute('target'), rel: a.getAttribute('rel') ?? '' }))
  report(extAttrs.target === '_blank' && extAttrs.rel.includes('noopener'), 'cổng ứng dụng: liên kết ngoài có target=_blank và rel chứa noopener')
  await page.getByRole('link', { name: /Đề nghị và phê duyệt/ }).click()
  await settle(page)
  report((await page.evaluate(() => location.hash)) === '#/tong-quan' && (await page.locator('h1').innerText()).trim() === 'Tổng quan',
    'cổng ứng dụng: bấm "Đề nghị và phê duyệt" mở #/tong-quan')
  await page.getByRole('link', { name: 'Về cổng ứng dụng' }).click()
  await settle(page)
  report((await page.evaluate(() => location.hash)) === '#/' && (await page.locator('h1').innerText()).startsWith('Chào '),
    'cổng ứng dụng: khối tổ chức đầu thanh bên về lại #/')
  await page.getByRole('link', { name: /Đề nghị và phê duyệt/ }).click()
  await settle(page)
  await page.getByRole('banner').getByRole('button', { name: 'Ứng dụng' }).click()
  await settle(page)
  report((await page.evaluate(() => location.hash)) === '#/', 'cổng ứng dụng: nút "Ứng dụng" trên thanh trên về #/')
  await page.close()
  page = await open(browser, '?as=sv&fail=/apps', 1440)
  report((await page.getByRole('alert').count()) >= 1 && (await page.getByRole('button', { name: 'Thử lại' }).count()) === 1,
    'cổng ứng dụng: /api/apps lỗi hiện cảnh báo và nút Thử lại')
  await page.close()

  // An upload that loses its spec says so on the screen until it is dismissed or the next upload; the toast is only for the deploy.
  page = await open(browser, `?as=admin&stripped=1${routeOf('admin')}`, 1440)
  const uploadPackage = async () => {
    await page.getByRole('button', { name: 'Tải tệp BPMN/DMN' }).click()
    await page.locator('#process-files').setInputFiles(fileURLToPath(new URL('../../processes/xac-nhan-sinh-vien.bpmn20.xml', import.meta.url)))
    await page.getByRole('button', { name: 'Xem trước' }).click()
    await settle(page)
    await page.getByRole('button', { name: 'Triển khai', exact: true }).click()
    await settle(page)
  }
  const strippedAlert = page.getByRole('alert').filter({ hasText: 'không giữ bản biểu mẫu' })
  await uploadPackage()
  await page.waitForTimeout(4500)
  report(await strippedAlert.isVisible(), 'tải lên mất bản biểu mẫu: báo còn trên màn hình sau khi toast hết giờ')
  await strippedAlert.getByRole('button', { name: 'Đóng' }).click()
  report(!(await strippedAlert.isVisible()), 'tải lên mất bản biểu mẫu: bấm Đóng thì báo biến mất')
  await page.close()

  // The preview: the six steps before the deploy; going back to choose a file drops it; a refused package lists its problems
  // and offers no deploy; a failed deploy keeps the preview; the narrow screen does not scroll sideways on the widest step.
  const BUNDLED = fileURLToPath(new URL('../../processes/xac-nhan-sinh-vien.bpmn20.xml', import.meta.url))
  const choose = async (p, file) => {
    await p.locator('#process-files').setInputFiles(file)
    await p.getByRole('button', { name: 'Xem trước' }).click()
    await settle(p)
  }
  const previewPage = async (query, width = 1440) => {
    const p = await open(browser, `${query}${routeOf('admin')}`, width)
    await p.getByRole('button', { name: 'Tải tệp BPMN/DMN' }).click()
    await choose(p, BUNDLED)
    return p
  }
  const deployButton = (p) => p.getByRole('button', { name: 'Triển khai', exact: true })
  page = await previewPage('?as=admin')
  report((await page.locator('#preview-next').isVisible()) && (await deployButton(page).isVisible()), 'xem trước: thấy các bước và nút Triển khai')
  await page.locator('#preview-cancel').click()
  await settle(page)
  await page.locator('#process-files').setInputFiles(BUNDLED)
  report(!(await deployButton(page).count()) && (await page.getByRole('button', { name: 'Xem trước' }).isEnabled()), 'xem trước: chọn tệp khác thì bỏ bản xem trước, Xem trước trở lại')
  await page.close()

  page = await open(browser, `?as=admin&slowPreview=1${routeOf('admin')}`, 1440)
  await page.getByRole('button', { name: 'Tải tệp BPMN/DMN' }).click()
  await page.locator('#process-files').setInputFiles(BUNDLED)
  await page.getByRole('button', { name: 'Xem trước' }).click()
  await page.locator('#process-files').setInputFiles({ name: 'khac.bpmn20.xml', mimeType: 'text/xml', buffer: readFileSync(BUNDLED) })
  await page.waitForTimeout(2200)
  report(!(await deployButton(page).count()) && (await page.getByRole('button', { name: 'Xem trước' }).isEnabled()), 'xem trước: chọn tệp khác khi bản cũ còn chờ thì câu trả lời muộn không hiện')
  await page.close()

  page = await open(browser, `?as=admin${routeOf('admin')}`, 1440)
  await page.getByRole('button', { name: 'Tải tệp BPMN/DMN' }).click()
  const source = readFileSync(BUNDLED, 'utf8')
  await choose(page, { name: 'loi.bpmn20.xml', mimeType: 'text/xml', buffer: Buffer.from(source.replace('</process>', '<scriptTask id="s1"/></process>')) })
  report((await page.getByText('Tệp chưa hợp lệ').isVisible()) && !(await deployButton(page).count()), 'xem trước: gói bị từ chối liệt kê vấn đề và không có nút Triển khai')
  await page.close()

  page = await previewPage('?as=admin&deployFail=1')
  await deployButton(page).click()
  await settle(page)
  report((await page.getByText('Flowable từ chối BPMN: thử nghiệm').count()) > 0 && (await page.locator('#preview-next').isVisible()) && (await deployButton(page).isEnabled()),
    'triển khai lỗi: báo lỗi, giữ bản xem trước, nút Triển khai dùng lại được')
  await page.close()

  page = await previewPage('?as=admin', 390)
  await page.getByRole('button', { name: 'Luật' }).click()
  await settle(page)
  await noSideScroll(page, 'xem trước ở bước Luật 390px')
  await page.close()

  // Insights lists the processes the account reviews (fixed review groups): the memory check picks the second one, and
  // is skipped when the account has only one to choose from.
  page = await open(browser, `?as=admin${routeOf('overview')}`, 1440)
  await page.evaluate((h) => { location.hash = h }, routeOf('insights'))
  await settle(page)
  const insightOptions = page.locator('#insight-process option')
  if ((await insightOptions.count()) < 2) {
    skip('Vướng mắc nhớ quy trình đã chọn', 'tài khoản chỉ có một quy trình để chọn')
  } else {
    const second = await insightOptions.nth(1).getAttribute('value')
    await page.locator('#insight-process').selectOption(second)
    await settle(page)
    await clickNav(page, 'Văn bản')
    await page.evaluate((h) => { location.hash = h }, routeOf('insights'))
    await settle(page)
    report((await page.locator('#insight-process').inputValue()) === second, 'Vướng mắc nhớ quy trình đã chọn')
  }
  await page.getByRole('button', { name: 'Tài khoản' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  report(/Đăng xuất/.test((await focused(page)).label ?? ''), 'menu tài khoản: Tab từ nút tới "Đăng xuất"')
  await page.close()

  // Routes: a page opens from its address, survives a reload, Back returns, forbidden pages go to the app portal.
  const hash = (p) => p.evaluate(() => location.hash)
  const heading = (p) => p.locator('h1').innerText()
  page = await open(browser, `?as=ctsv${routeOf('tasks')}`, 1440)
  report((await hash(page)) === '#/viec' && (await heading(page)) === 'Hộp việc', 'mở thẳng #/viec ra Hộp việc')
  await page.goto(`${BASE}/?as=ctsv${routeOf('docs')}`)
  await settle(page)
  report((await hash(page)) === '#/van-ban' && (await heading(page)) === 'Văn bản', 'mở thẳng #/van-ban ra Văn bản')
  await page.reload()
  await settle(page)
  report((await hash(page)) === '#/van-ban' && (await heading(page)) === 'Văn bản', 'F5 giữ trang đang xem')
  await clickNav(page, TITLES.tasks)
  await page.getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(page)
  await page.goBack()
  await settle(page)
  report((await hash(page)) === '#/viec' && (await heading(page)) === 'Hộp việc', 'Back từ hồ sơ về Hộp việc')
  await page.goBack()
  await settle(page)
  report((await hash(page)) === '#/van-ban', 'Back lần nữa về Văn bản')
  await page.close()

  page = await open(browser, `?as=sv${routeOf('admin')}`, 1440)
  report((await hash(page)) === routeOf('home') && (await heading(page)).startsWith('Chào '), 'sv mở #/quan-ly thì về #/')
  await page.close()

  page = await open(browser, `?as=ctsv&fail=/tasks/task-1${routeOf('task', { id: 'task-1' })}`, 1440)
  const failText = () => page.locator('main [role="alert"]').innerText().catch(() => '')
  report((await failText()).includes('Không mở được hồ sơ này: Lỗi thử nghiệm'), 'mở hồ sơ lỗi: báo lỗi kèm lý do')
  const back = page.getByRole('button', { name: 'Về hộp việc' })
  report((await back.count()) === 1 && (await page.locator('button.bg-blue:visible').count()) === 1, 'mở hồ sơ lỗi: có nút "Về hộp việc", là nút chính duy nhất')
  await page.getByRole('button', { name: 'Làm mới' }).click()
  await settle(page)
  report((await failText()).includes('Không mở được hồ sơ này') && (await back.count()) === 1, 'mở hồ sơ lỗi: "Làm mới" không xóa lời báo lỗi')
  await back.click()
  await settle(page)
  report((await hash(page)) === '#/viec', '"Về hộp việc" mở Hộp việc')
  await page.close()

  // "+ Tạo đề nghị" in the top bar is a primary shortcut to the catalog, absent where it would do nothing or lead away
  // from a form; the inbox's own decisive action is its one primary when the user starts no processes.
  page = await open(browser, `?as=ctsv${routeOf('tasks')}`, 1440)
  const inboxPrimaries = await page.locator('button.bg-blue:visible').count()
  report(inboxPrimaries === 1, `ctsv ${routeOf('tasks')}: đúng một nút chính (${inboxPrimaries})`)
  await page.close()
  page = await open(browser, `?as=sv${routeOf('overview')}`, 1440)
  const create = page.getByRole('banner').getByRole('button', { name: /Tạo đề nghị/ })
  report((await create.count()) === 1, 'Tổng quan: có nút "Tạo đề nghị" trên thanh trên')
  await page.goto(`${BASE}/?as=sv${routeOf('catalog')}`)
  await settle(page)
  const catalogPrimaries = await page.locator('button.bg-blue:visible').count()
  report(!(await create.count()) && catalogPrimaries === startable('sv').length, `${routeOf('catalog')}: không có "Tạo đề nghị" trên thanh trên, mỗi thẻ một nút gửi (${catalogPrimaries})`)
  await page.goto(`${BASE}/?as=sv${routeOf('start', { key: 'xac-nhan-sinh-vien' })}`)
  await settle(page)
  const startPrimaries = await page.locator('button.bg-blue:visible').count()
  report(!(await create.count()) && startPrimaries <= 1, `${routeOf('start', { key: 'xac-nhan-sinh-vien' })}: không có "Tạo đề nghị" trên thanh trên, tối đa một nút chính (${startPrimaries})`)
  await page.close()

  // Giao diện V2: the sidebar no longer lists each process under a "Quy trình" group; instead "Công việc" has
  // "Danh mục quy trình" with the count of startable processes, omitted when the account starts none.
  const catalogSidebarItem = (p) => p.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Chức năng"]')
    const oldGroup = [...nav.querySelectorAll('p')].find((el) => el.textContent.trim() === 'Quy trình')
    const btn = [...nav.querySelectorAll('button')].find((el) => el.getAttribute('title') === 'Danh mục quy trình')
    return { hasOldGroup: !!oldGroup, parts: btn ? [...btn.querySelectorAll('span:not([aria-hidden])')].map((s) => s.textContent.trim()) : null }
  })
  for (const as of ['sv', 'ctsv']) {
    page = await open(browser, `?as=${as}${routeOf('overview')}`, 1440)
    const info = await catalogSidebarItem(page)
    const n = startable(as).length
    if (n) {
      report(!info.hasOldGroup && JSON.stringify(info.parts) === JSON.stringify(['Danh mục quy trình', String(n)]),
        `${as}: thanh bên có "Danh mục quy trình ${n}", không còn nhóm "Quy trình" (${JSON.stringify(info)})`)
    } else {
      report(!info.hasOldGroup && info.parts === null, `${as}: thanh bên ẩn "Danh mục quy trình" khi không gửi được quy trình nào`)
    }
    await page.close()
  }

  // An address the router does not know (or the old #/ung-dung) is replaced by #/, also when reached inside the running app,
  // and Back then skips it.
  page = await open(browser, '?as=ctsv#/khong-co', 1440)
  report((await hash(page)) === routeOf('home') && (await heading(page)).startsWith('Chào '),
    '#/khong-co về #/ (cổng ứng dụng)')
  await page.goto(`${BASE}/?as=ctsv#/ung-dung`)
  await settle(page)
  report((await hash(page)) === routeOf('home') && (await heading(page)).startsWith('Chào '),
    '#/ung-dung chuyển sang #/ (cổng ứng dụng)')
  await page.goto(`${BASE}/?as=ctsv${routeOf('docs')}`)
  await settle(page)
  await page.evaluate(() => { location.hash = '#/khong-co' })
  await settle(page)
  const replaced = await hash(page)
  await page.goBack()
  await settle(page)
  report(replaced === routeOf('home') && (await hash(page)) === routeOf('docs'), 'liên kết #/khong-co trong ứng dụng về #/, Back về trang trước đó')
  await page.close()

  // An account that may start nothing: the catalog says so, a process address says it is not theirs, and the top bar
  // has no "Tạo đề nghị".
  const none = ACCOUNTS.find((as) => !startable(as).length)
  page = await open(browser, `?as=${none}${routeOf('catalog')}`, 1440)
  const noCreate = async () => !(await page.getByRole('banner').getByRole('button', { name: /Tạo đề nghị/ }).count())
  report((await page.getByText('Hiện chưa có quy trình nào bạn được gửi đề nghị.').count()) === 1 && (await noCreate()),
    `${none} ${routeOf('catalog')}: báo chưa có quy trình được gửi, không có "Tạo đề nghị"`)
  const someKey = requests()[0].process_key
  await page.goto(`${BASE}/?as=${none}${routeOf('start', { key: someKey })}`)
  await settle(page)
  report((await page.getByText('Bạn không được gửi quy trình này').count()) === 1 && !(await page.locator('form').count()) && (await noCreate()),
    `${none} ${routeOf('start', { key: someKey })}: báo không được gửi, không có biểu mẫu`)
  await page.goto(`${BASE}/?as=${none}${routeOf('overview')}`)
  await settle(page)
  report(await noCreate(), `${none} ${routeOf('overview')}: không có "Tạo đề nghị" trên thanh trên`)
  await page.close()

  // The inbox filter lives in the address: opened directly it shows only that process (tp also has đề nghị khác tasks),
  // a reload keeps it.
  const tpKey = 'duyet-to-trinh'
  const tpAll = tasksOf('tp')
  const tpIn = tpAll.filter((t) => t.processKey === tpKey)
  const tpOut = tpAll.filter((t) => t.processKey !== tpKey)
  const tpHash = routeOf('tasks', {}, { 'quy-trinh': tpKey })
  page = await open(browser, `?as=tp${tpHash}`, 1440)
  const openRows = () => page.getByRole('button', { name: 'Mở', exact: true }).count()
  // Rows of the waiting table only (they have "Mở"): the handled list below may repeat a title.
  const taskRow = (title) => page.locator('tr').filter({ has: page.getByRole('button', { name: 'Mở', exact: true }) }).filter({ has: page.getByText(title, { exact: true }) })
  const shownTitles = async (list) => (await Promise.all(list.map((t) => taskRow(t.title).count()))).filter(Boolean).length
  const tpState = async () => ({ hash: await hash(page), select: await page.locator('#tasks-process').inputValue(), rows: await openRows(),
    inside: await shownTitles(tpIn), outside: await shownTitles(tpOut) })
  const tpOk = (st) => st.hash === tpHash && st.select === tpKey && st.rows === tpIn.length && st.inside === tpIn.length && st.outside === 0
  let st = await tpState()
  report(tpOut.length > 0 && tpOk(st), `tp mở thẳng ${tpHash}: đúng ${tpIn.length}/${tpAll.length} việc, chỉ tờ trình, bộ lọc chọn sẵn (${JSON.stringify(st)})`)
  await page.reload()
  await settle(page)
  st = await tpState()
  report(tpOk(st), `tp: F5 giữ bộ lọc ${tpHash} (${st.rows} việc, ${st.outside} việc ngoài bộ lọc)`)

  // Bulk approval while filtered: "Duyệt N" counts only the valid tasks of the filtered process, and only those are
  // approved; the valid task of the other process stays. The page is not reloaded (the mock keeps state in memory).
  const validIn = tpIn.filter((t) => t.aiVerdict === 'hop-le')
  const validOut = tpOut.filter((t) => t.aiVerdict === 'hop-le')
  const batchButton = (n) => page.getByRole('button', { name: `Duyệt ${n} hồ sơ hợp lệ` })
  const counted = await batchButton(validIn.length).count()
  await batchButton(validIn.length).click()
  await page.waitForTimeout(800)
  const afterIn = await shownTitles(validIn)
  await page.evaluate((h) => { location.hash = h }, routeOf('tasks'))
  await settle(page)
  const left = await openRows()
  const outLeft = await shownTitles(tpOut)
  const validLeft = await batchButton(validOut.length).count()
  report(validOut.length > 0 && counted === 1 && afterIn === 0 && left === tpAll.length - validIn.length && outLeft === tpOut.length && validLeft === 1,
    `duyệt hàng loạt khi lọc ${tpKey}: nút đếm ${validIn.length} việc hợp lệ của quy trình đã lọc, chỉ chúng được duyệt (còn ${left}/${tpAll.length} việc, ${validOut.length} việc hợp lệ của quy trình khác chưa duyệt)`)
  await page.close()

  // Bulk approval while searching: with the process filter and a search that leaves one valid task, only that one is
  // approved and the other valid tasks stay in the inbox.
  const ctsvTasks = tasksOf('ctsv')
  const valid = ctsvTasks.filter((t) => t.aiVerdict === 'hop-le')
  const target = valid[1]
  const filteredHash = routeOf('tasks', {}, { 'quy-trinh': target.processKey })
  page = await open(browser, `?as=ctsv${filteredHash}`, 1440)
  const search = page.getByRole('searchbox')
  await search.fill(target.initiator)
  await settle(page)
  await page.getByRole('button', { name: 'Duyệt 1 hồ sơ hợp lệ' }).click()
  await page.waitForTimeout(800)
  await search.fill('')
  await settle(page)
  const ctsvLeft = await openRows()
  const stillValid = await page.getByRole('button', { name: `Duyệt ${valid.length - 1} hồ sơ hợp lệ` }).count()
  report(ctsvLeft === ctsvTasks.length - 1 && stillValid === 1 && (await hash(page)) === filteredHash,
    `duyệt hàng loạt khi đang tìm: chỉ duyệt việc đang hiện (còn ${ctsvLeft}/${ctsvTasks.length} việc, ${valid.length - 1} việc hợp lệ chưa duyệt)`)
  await page.close()

  // Back from a task, and the return after confirming it, land on the inbox with the filters it was opened from.
  const twoFilters = routeOf('tasks', {}, { 'quy-trinh': 'xac-nhan-sinh-vien', ai: 'hop-le' })
  page = await open(browser, `?as=ctsv${twoFilters}`, 1440)
  await page.getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(page)
  await page.goBack()
  await settle(page)
  report((await hash(page)) === twoFilters && (await page.locator('#tasks-ai').inputValue()) === 'hop-le', `Back từ hồ sơ về ${twoFilters}`)
  await page.getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(page)
  await page.locator('#f-decision').selectOption('duyet')
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click()
  await page.waitForTimeout(800)
  report((await hash(page)) === twoFilters && (await page.locator('#tasks-process').inputValue()) === 'xac-nhan-sinh-vien', `xác nhận một việc thì về ${twoFilters} với bộ lọc cũ`)
  await page.close()

  // A reviewer with nothing in the period sees the chart say so, not an empty frame.
  page = await open(browser, `?as=ctsv&empty=1${routeOf('overview')}`, 1440)
  report((await page.getByText('Chưa có dữ liệu trong kỳ').count()) === 1, 'Tổng quan ctsv ?empty=1: hiện "Chưa có dữ liệu trong kỳ"')
  await page.close()

  for (const id of ['docs', 'tasks', 'mine']) {
    page = await open(browser, `?as=ctsv${routeOf('overview')}`, 820)
    await clickNav(page, TITLES[id])
    await noSideScroll(page, `ctsv/${id}/820`)
    await page.close()
  }
  // The new screens at 820px for every account (1440 and 390 are the shot widths).
  for (const as of ACCOUNTS) {
    page = await browser.newPage({ viewport: { width: 820, height: 900 } })
    for (const id of NEW_SCREENS) {
      const target = targetOf(id, as)
      if (target && await go(page, `?as=${as}`, target)) await noSideScroll(page, `${as}/${id}/820`)
    }
    await page.close()
  }
  for (const w of [390, 1440]) {
    page = await open(browser, `?as=ctsv&many=1${routeOf('overview')}`, w)
    await clickNav(page, TITLES.tasks)
    await noSideScroll(page, `ctsv/400 việc/${w}`)
    await page.close()
  }
}

// The ledger anchor cases of the verification page, at one width.
async function anchorCases(browser, w, h) {
  // The ledger anchors: the paper's in the address, the remembered one in localStorage (set before the page opens).
  const MOC = `?moc=${DAU_SO.seq}.${DAU_SO.hash}`
  const remembered = (seq, at = '2026-11-05T07:20:00Z') => ({ seq, hash: DAU_SO.hash, at })
  const KEY = 'dxos.moc-so'
  const CASES = [
    ['hop-le-moc', verify('hop-le', { moc: true, nho: true }), MOC, remembered(120)],
    ['khong-xac-minh-moc', verify('khong-xac-minh', { khongKhop: ['moc'] }), MOC, null],
    ['khong-xac-minh-nho', verify('khong-xac-minh', { khongKhop: ['nho'] }), '', remembered(150)],
    ['khong-xac-minh-ca-hai', verify('khong-xac-minh', { khongKhop: ['moc', 'nho'] }), MOC, remembered(150)],
    ['nguoi-nhan-khac', verify('hop-le', { student: false }), '', null],
  ]
  for (const [name, body, search, memory] of CASES) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    const asked = []
    await page.addInitScript(([key, value]) => { if (value && !sessionStorage.getItem('seeded')) { localStorage.setItem(key, JSON.stringify(value)); sessionStorage.setItem('seeded', '1') } }, [KEY, memory])
    await page.route('**/public/verify/**', (route) => { asked.push(route.request().url()); return route.fulfill({ json: body }) })
    await page.goto(`${BASE}/verify.html${search}`)
    await settle(page)
    await shoot(page, `verify-${name}-${w}`, `verify/${name}/${w}`)
    if (w === 1440 && name === 'hop-le-moc') report(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).seq, KEY) === DAU_SO.seq, 'verify/hop-le-moc: mốc nhớ chuyển sang #128')
    if (w === 1440 && name === 'nguoi-nhan-khac') {
      const text = await page.locator('body').innerText()
      report(text.includes('Người nhận') && text.includes('Không có thông tin'), 'verify/nguoi-nhan-khac: trang có "Người nhận" và "Không có thông tin"')
      report(!text.includes('Sinh viên'), 'verify/nguoi-nhan-khac: trang không có "Sinh viên"')
    }
    if (name === 'khong-xac-minh-nho') {
      const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), KEY)
      if (w === 1440) {
        report((await stored())?.seq === 150, 'verify/khong-xac-minh-nho: mốc nhớ vẫn là #150')
        report(!(await page.locator('body').innerText()).includes('Ngày cấp') && (await page.locator('input[type=file]').count()) === 0, 'verify/khong-xac-minh-nho: không có thông tin giấy, không có ô đối chiếu file')
        report(asked[0].includes('nho=150.'), 'verify/khong-xac-minh-nho: lời gọi đầu gửi nho=150.')
      }
      await page.getByRole('button', { name: 'Quên mốc đã nhớ trên máy này' }).click()
      await settle(page)
      if (w === 1440) report((await stored())?.seq === 150 && asked.length === 1 && (await page.getByRole('button', { name: 'Xóa mốc và kiểm tra lại' }).isVisible()), 'verify/khong-xac-minh-nho: bấm quên lần đầu chưa xóa, mốc vẫn là #150 và nút "Xóa mốc và kiểm tra lại" hiện ra')
      await shoot(page, `verify-${name}-xac-nhan-${w}`, `verify/${name}-xac-nhan/${w}`)
      if (w === 1440) {
        await page.getByRole('button', { name: 'Xóa mốc và kiểm tra lại' }).click()
        await settle(page)
        report((await stored()) === null && asked.length === 2 && !asked[1].includes('nho='), 'verify/khong-xac-minh-nho: bấm quên thì khóa mất và lời gọi kế tiếp không có nho=')
      }
    }
    await page.close()
  }
}

async function canvasChecks(browser) {
  let page = await open(browser, `?as=admin${routeOf('canvas')}`, 1440)
  await settle(page)
  await shoot(page, 'canvas-1440', 'Khung vẽ/mới')
  await page.close()

  page = await open(browser, `?as=admin${routeOf('canvasOpen', { key: 'de-nghi-chi-phi' })}`, 1440)
  await settle(page)
  report(await page.locator('[role="group"][tabindex="0"]').first().isVisible().catch(() => false), 'Khung vẽ: mở quy trình có sẵn thì hiện sơ đồ')
  await shoot(page, 'canvas-open-1440', 'Khung vẽ/mở quy trình')
  await page.close()

  // The request tracking page shows a stepper with arrows (no FlowDiagram) and highlights the current step in blue.
  page = await open(browser, `?as=sv${routeOf('track', { id: TRACKED })}`, 1440)
  const stepRing = await page.evaluate(() => {
    const hasDiagram = !!document.querySelector('[role="group"][tabindex="0"] svg')
    const current = document.querySelector('[aria-current="step"] > div')
    const plain = document.querySelector('li:not([aria-current="step"]) > div')
    const arrows = [...document.querySelectorAll('li span[aria-hidden="true"]')].filter((s) => s.textContent.trim() === '→').length
    if (!current || !plain) return null
    const paint = (n, prop) => getComputedStyle(n)[prop]
    return { hasDiagram, arrows, fill: paint(current, 'backgroundColor'), border: paint(current, 'borderColor'), plainFill: paint(plain, 'backgroundColor'), plainBorder: paint(plain, 'borderColor') }
  }).catch(() => null)
  report(!!stepRing && !stepRing.hasDiagram && stepRing.arrows > 0 && stepRing.border !== stepRing.plainBorder && stepRing.fill !== stepRing.plainFill,
    `Đề nghị: thanh bước có mũi tên, không vẽ sơ đồ khối và tô nổi bước hiện tại (${stepRing?.fill} / ${stepRing?.border})`)
  // The seal link is for leaders (the black box refuses everyone else); the requester sees the badge only.
  report(await page.locator('a[href^="#/hop-den/"]').count() === 0, 'Đề nghị: người gửi thấy nhãn niêm phong, không thấy liên kết sang Hộp đen')
  await page.close()

  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  report(await go(page, '?as=lead', ['settings']), 'lead mở được Cài đặt')
  // One page, one role's question: the overview is for leaders and reviewers, Văn bản for the groups that issue papers.
  report(!(await go(page, '?as=sv', ['overview'])) && (await page.evaluate(() => location.hash)) === routeOf('mine'), 'sv mở Tổng quan thì về Đề nghị của tôi')
  report(!(await go(page, '?as=sv', ['docs'])), 'sv bị chuyển khỏi Văn bản')
  report(await go(page, '?as=ctsv', ['docs']), 'ctsv mở được Văn bản')
  report(await go(page, '?as=ctsv', ['overview']), 'ctsv mở được Tổng quan')
  // A bulletin item opens where it is handled: a unit's quota source, a node of the twin.
  await go(page, '?as=lead', ['overview', {}, { 'dinh-muc': 'qtvt' }])
  report(await page.getByRole('dialog').getByText('Định mức', { exact: false }).count() > 0, 'lead mở Tổng quan?dinh-muc=qtvt thì thấy nguồn định mức đó')
  await go(page, '?as=lead', ['banSao', {}, { nut: 'Unit:kho' }])
  report(await page.getByText('Nguồn: view · ns_don_vi').count() > 0, 'lead mở Toàn cảnh?nut=Unit:kho thì thẻ của nút đó mở sẵn')
  report(!(await go(page, '?as=sv', ['settings'])), 'sv bị chuyển khỏi Cài đặt')
  report(!(await go(page, '?as=sv', ['canvas'])), 'sv bị chuyển khỏi Khung vẽ')
  await page.close()

  page = await open(browser, `?as=sv&staleForm=1${routeOf('start', { key: startable('sv')[0].key })}`, 1440)
  await page.getByRole('button', { name: 'Kiểm tra trước khi gửi' }).click()
  await settle(page)
  report(await page.getByText('Biểu mẫu vừa được cập nhật').isVisible(), 'Đề nghị: phiên bản mới giữ biểu mẫu và báo lại')
  await page.close()
}

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
try {
  if (wanted.includes('long')) { await longWords(browser); console.log(failures ? 'long: lỗi' : 'long: đạt'); await browser.close(); process.exit(failures ? 1 : 0) }
  if (want('behaviour')) await behaviour(browser)
  if (want('canvas')) await canvasChecks(browser)
  for (const [w, h] of WIDTHS) {
    for (const as of ACCOUNTS) {
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await page.goto(`${BASE}/?as=${as}${routeOf('overview')}`)
      await settle(page)
      if (w < 760) {
        await page.getByRole('button', { name: 'Mở menu' }).click()
        await settle(page)
        await page.keyboard.press('Escape')
        await settle(page)
        const box = await page.locator('aside').boundingBox()
        report(box.x + box.width <= 0, `${as}/${w}: Esc đóng ngăn kéo thanh bên`)
      }
      for (const id of Object.keys(SCREENS)) {
        const target = targetOf(id, as)
        if (!want(id) || !target || !(await go(page, `?as=${as}`, target))) continue
        await shoot(page, `${as}-${id}-${w}`, `${as}/${id}/${w}`)
        for (const check of CHECKS[id] ?? []) await check(page, `${as}/${id}/${w}`, w)
      }
      await page.close()
    }
    for (const [flag, id] of [['empty=1', 'tasks'], ['empty=1', 'overview'], ['fail=/documents', 'docs']]) {
      if (!want(id)) continue
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await go(page, `?as=ctsv&${flag}`, SCREENS[id])
      await shoot(page, `ctsv-${flag.split('=')[0]}-${id}-${w}`, `ctsv/${flag}/${id}/${w}`)
      await page.close()
    }
    if (want('verify')) {
      for (const status of ['hop-le', 'het-han', 'da-thu-hoi', 'khong-ton-tai']) {
        const page = await browser.newPage({ viewport: { width: w, height: h } })
        await page.route('**/public/verify/**', (route) => route.fulfill({ json: verify(status) }))
        await page.goto(`${BASE}/verify.html`)
        await settle(page)
        await shoot(page, `verify-${status}-${w}`, `verify/${status}/${w}`)
        await page.close()
      }
      await anchorCases(browser, w, h)
    }
  }
  // Between the two shot widths, as the spec asks for the anchor cases.
  if (want('verify')) await anchorCases(browser, 820, 900)

  // Table width on #/nguoi-dung (no internal horizontal scroll at >=1280px, keyboard-accessible "⋯" menu) and
  // readable initial zoom on #/khung-ve/de-nghi-chi-phi anchored at the Start block.
  if (want('users')) {
    for (const width of [1440, 1280]) {
      const page = await open(browser, `?as=ht${routeOf('users')}`, width)
      const tableFit = await page.evaluate(() => {
        const scroller = document.querySelector('table')?.parentElement
        return scroller ? scroller.scrollWidth <= scroller.clientWidth : false
      })
      report(tableFit, `ht/users/${width}: bảng người dùng vừa khung, không cuộn ngang`)
      if (width === 1440) {
        const moreBtn = page.getByRole('button', { name: 'Thao tác khác cho nv.002' })
        await moreBtn.focus()
        await page.keyboard.press('Enter')
        await settle(page)
        const focusedItem = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'menuitem')
        const hasActions = (await page.getByRole('menuitem', { name: 'Đặt mật khẩu tạm cho nv.002' }).isVisible()) &&
          (await page.getByRole('menuitem', { name: 'Khóa nv.002' }).isVisible())
        report(focusedItem && hasActions, 'ht/users/1440: menu "⋯" mở bằng bàn phím, hiện Đặt mật khẩu tạm và Khóa')
        await page.keyboard.press('Escape')
        await settle(page)
        report((await focused(page)).label === 'Thao tác khác cho nv.002', 'ht/users/1440: Esc đóng menu "⋯" và trả focus về nút')
      }
      await page.close()
    }
  }
  if (want('canvas') || want('canvasOpen')) {
    const page = await open(browser, `?as=admin${routeOf('canvasOpen', { key: 'de-nghi-chi-phi' })}`, 1440)
    await settle(page)
    const zoomInfo = await page.evaluate(() => {
      const vp = document.querySelector('.vue-flow__transformationpane')
      const m = vp && getComputedStyle(vp).transform.match(/matrix\(([^,]+)/)
      const zoom = m ? Number(m[1]) : 1
      const startEl = [...document.querySelectorAll('.vue-flow__node')].find((el) => el.textContent.includes('Bắt đầu'))
      const boardRect = document.querySelector('[aria-label="Khung vẽ"]')?.getBoundingClientRect()
      const startRect = startEl?.getBoundingClientRect()
      return {
        zoom,
        titlePx: 14 * zoom,
        startVisibleLeft: !!(boardRect && startRect && startRect.left >= boardRect.left && startRect.left < boardRect.left + boardRect.width / 2),
      }
    })
    report(zoomInfo.zoom >= 0.75 && zoomInfo.titlePx >= 11 && zoomInfo.startVisibleLeft,
      `canvas-open-1440: mức phóng đọc được (zoom=${zoomInfo.zoom.toFixed(2)}, chữ=${zoomInfo.titlePx.toFixed(1)}px) căn từ khối Bắt đầu`)
    await page.close()
  }
  if (want('operations') || want('van-hanh') || want('behaviour')) {
    for (const [w, h] of WIDTHS) {
      for (const as of ['lead', 'ctsv']) {
        const page = await browser.newPage({ viewport: { width: w, height: h } })
        report(await go(page, `?as=${as}`, ['operations']), `${as}/operations/${w}: mở #/van-hanh`)
        await page.locator('main [role="status"]').first().waitFor({ timeout: 5000 })
        await shoot(page, `${as}-operations-${w}`, `${as}/operations/${w}`)
        await page.close()
      }
    }
    const page = await open(browser, `?as=lead${routeOf('operations')}`, 1440)
    await page.locator('main [role="status"]').first().waitFor({ timeout: 5000 })
    const statusText = await page.locator('main [role="status"]').first().innerText()
    report(statusText.includes('5 hồ sơ đang mở') && statusText.includes('1 hồ sơ chờ quá 3 ngày'), 'bản đồ vận hành lead: dòng tóm tắt 5 hồ sơ đang mở · 1 hồ sơ chờ quá 3 ngày')
    report((await page.getByText('Quá 3 ngày', { exact: true }).count()) === 1, 'bản đồ vận hành lead: thẻ quá hạn hiện nhãn "Quá 3 ngày"')
    await page.locator('#operations-process').selectOption('duyet-de-cuong')
    await settle(page)
    report((await page.evaluate(() => location.hash)) === '#/van-hanh?quy-trinh=duyet-de-cuong' &&
      (await page.locator('main [role="status"]').first().innerText()).includes('0 hồ sơ đang mở'),
      'bản đồ vận hành lead: chọn quy trình cập nhật ?quy-trinh= và tải lại cột')
    await page.close()
    const svPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    report(!(await go(svPage, '?as=sv', ['operations'])), 'bản đồ vận hành: sv mở #/van-hanh bị chuyển về cổng ứng dụng')
    await svPage.close()
  }
} finally {
  await browser.close()
}
const skipNote = skipped.length ? ` (${skipped.length} bỏ qua: ${skipped.join('; ')})` : ''
console.log(`${failures ? `${failures} kiểm tra lỗi` : 'Tất cả kiểm tra đạt'}${skipNote}`)
process.exit(failures ? 1 : 0)
