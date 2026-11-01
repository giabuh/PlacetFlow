// SPDX-License-Identifier: Apache-2.0
// Screenshots every screen of the mock app (start it first: `npm run dev:mock`) and checks what a picture cannot:
// no sideways page scroll, keyboard behaviour. Usage: node web/dev/shots.mjs [screen ... | behaviour]  → web/dev/shots/*.png
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { verify } from './fixtures.js'
import { routeOf } from '../src/router.js'

// Playwright is not a project dependency: use a local or the global install.
let chromium
for (const base of [import.meta.url, () => `${execSync('npm root -g').toString().trim()}/`]) {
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
// Screens to photograph: file id → route (routeOf name and params). The behaviour checks click through the sidebar instead.
const SCREENS = {
  overview: ['overview'], catalog: ['catalog'], new: ['start', { key: 'xac-nhan-sinh-vien' }], mine: ['mine'], tasks: ['tasks'],
  docs: ['docs'], insights: ['insights'], admin: ['admin'],
}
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
async function go(page, query, [name, params]) {
  const hash = routeOf(name, params)
  await page.goto(`${BASE}/${query}${hash}`)
  await settle(page)
  return (await page.evaluate(() => location.hash)) === hash
}

async function shoot(page, name, label) {
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true })
  await noSideScroll(page, label)
}

// Extra checks per screen; each gets the page at the given width.
const CHECKS = {
  tasks: [async (page, label) => {
    const open = page.getByRole('button', { name: 'Mở', exact: true })
    if (!(await open.count())) return
    await open.first().click()
    await settle(page)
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
  let page = await open(browser, '?as=ctsv', 1440)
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

  page = await open(browser, '?as=sv', 1440)
  await clickNav(page, 'Giấy xác nhận sinh viên')
  await page.locator('#f-title').fill('Giữ lại khi chuyển trang')
  await clickNav(page, 'Đề nghị của tôi')
  await clickNav(page, 'Giấy xác nhận sinh viên')
  report((await page.locator('#f-title').inputValue().catch(() => '')) === 'Giữ lại khi chuyển trang', 'biểu mẫu đang điền còn nguyên khi quay lại')
  await page.close()

  page = await open(browser, '?as=ctsv', 390)
  await page.keyboard.press('Tab')
  report((await focused(page)).label === 'Mở menu', '390: Tab đầu tiên tới nút ☰, không vào ngăn kéo đang đóng')
  await page.keyboard.press('Enter')
  await settle(page)
  report((await focused(page)).inDrawer, '390: mở ngăn kéo bằng bàn phím thì focus vào ngăn kéo')
  await page.keyboard.press('Escape')
  await settle(page)
  report((await focused(page)).label === 'Mở menu', '390: Esc đóng ngăn kéo và trả focus về ☰')
  await page.close()

  page = await open(browser, '?as=ctsv', 1440)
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
  page = await open(browser, `?as=ctsv&fail=${DOC0}`, 1440)
  await clickNav(page, 'Văn bản')
  // The description names the document of the row the dialog was opened from: its own type label.
  const revokeRow = page.locator('tr').filter({ has: page.getByRole('button', { name: 'Thu hồi' }) }).first()
  const docLabel = (await revokeRow.locator('td').first().locator('span').first().innerText()).trim()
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

  page = await open(browser, '?as=ctsv', 1440)
  await clickNav(page, 'Văn bản')
  await page.getByRole('button', { name: 'Thu hồi' }).first().click()
  await settle(page)
  await page.locator('#revoke-reason').fill('Sinh viên đã thôi học')
  await page.getByRole('button', { name: 'Xác nhận thu hồi' }).click()
  await settle(page)
  report((await focused(page)).label === 'Tải PDF', 'thu hồi xong: focus về nút "Tải PDF" cùng dòng')
  await page.close()

  // Insights lists the processes the account reviews (fixed review groups): the memory check picks the second one, and
  // is skipped when the account has only one to choose from.
  page = await open(browser, '?as=admin', 1440)
  await clickNav(page, 'Vướng mắc')
  const insightOptions = page.locator('#insight-process option')
  if ((await insightOptions.count()) < 2) {
    skip('Vướng mắc nhớ quy trình đã chọn', 'tài khoản chỉ có một quy trình để chọn')
  } else {
    const second = await insightOptions.nth(1).getAttribute('value')
    await page.locator('#insight-process').selectOption(second)
    await settle(page)
    await clickNav(page, 'Văn bản')
    await clickNav(page, 'Vướng mắc')
    report((await page.locator('#insight-process').inputValue()) === second, 'Vướng mắc nhớ quy trình đã chọn')
  }
  await page.getByRole('button', { name: 'Tài khoản' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  report(/Đăng xuất/.test((await focused(page)).label ?? ''), 'menu tài khoản: Tab từ nút tới "Đăng xuất"')
  await page.close()

  // Routes: a page opens from its address, survives a reload, Back returns, forbidden pages go to the overview.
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
  report((await hash(page)) === '#/tong-quan' && (await heading(page)) === 'Tổng quan', 'sv mở #/quan-ly thì về #/tong-quan')
  await page.close()

  page = await open(browser, `?as=ctsv&fail=/tasks/task-1${routeOf('task', { id: 'task-1' })}`, 1440)
  const failText = () => page.locator('main [role="alert"]').innerText().catch(() => '')
  report((await failText()).includes('Không mở được hồ sơ này: Lỗi thử nghiệm'), 'mở hồ sơ lỗi: báo lỗi kèm lý do')
  const back = page.getByRole('button', { name: 'Về hộp việc' })
  report((await back.count()) === 1 && (await page.locator('button.bg-ink:visible').count()) === 1, 'mở hồ sơ lỗi: có nút "Về hộp việc", là nút chính duy nhất')
  await page.getByRole('button', { name: 'Làm mới' }).click()
  await settle(page)
  report((await failText()).includes('Không mở được hồ sơ này') && (await back.count()) === 1, 'mở hồ sơ lỗi: "Làm mới" không xóa lời báo lỗi')
  await back.click()
  await settle(page)
  report((await hash(page)) === '#/viec', '"Về hộp việc" mở Hộp việc')
  await page.close()

  // "Tạo đề nghị" in the top bar is a secondary shortcut to the catalog, absent where it would do nothing or lead away
  // from a form; the screen's own decisive action is its one primary.
  page = await open(browser, `?as=ctsv${routeOf('tasks')}`, 1440)
  const inboxPrimaries = await page.locator('button.bg-ink:visible').count()
  report(inboxPrimaries === 1, `ctsv ${routeOf('tasks')}: đúng một nút chính (${inboxPrimaries})`)
  await page.close()
  page = await open(browser, `?as=sv${routeOf('overview')}`, 1440)
  const create = page.getByRole('banner').getByRole('button', { name: /Tạo đề nghị/ })
  report((await create.count()) === 1, 'Tổng quan: có nút "Tạo đề nghị" trên thanh trên')
  for (const [name, params] of [['catalog'], ['start', { key: 'xac-nhan-sinh-vien' }]]) {
    await page.goto(`${BASE}/?as=sv${routeOf(name, params)}`)
    await settle(page)
    const primaries = await page.locator('button.bg-ink:visible').count()
    report(!(await create.count()) && primaries <= 1, `${routeOf(name, params)}: không có "Tạo đề nghị" trên thanh trên, tối đa một nút chính (${primaries})`)
  }
  await page.close()

  // A process name cut short in the sidebar is still whole in its accessible name and its tooltip.
  page = await open(browser, '?as=sv', 1440)
  const long = page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: 'Duyệt đề cương học phần' })
  report((await long.count()) === 1 && (await long.getAttribute('title')) === 'Duyệt đề cương học phần', 'thanh bên: tên quy trình dài có đủ tên khi rê chuột (title)')
  await page.close()

  for (const id of ['docs', 'tasks', 'mine']) {
    page = await open(browser, '?as=ctsv', 820)
    await clickNav(page, TITLES[id])
    await noSideScroll(page, `ctsv/${id}/820`)
    await page.close()
  }
  for (const w of [390, 1440]) {
    page = await open(browser, '?as=ctsv&many=1', w)
    await clickNav(page, TITLES.tasks)
    await noSideScroll(page, `ctsv/400 việc/${w}`)
    await page.close()
  }
}

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
try {
  if (want('behaviour')) await behaviour(browser)
  for (const [w, h] of WIDTHS) {
    for (const as of ['sv', 'ctsv', 'admin']) {
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await page.goto(`${BASE}/?as=${as}`)
      await settle(page)
      if (w < 760) {
        await page.getByRole('button', { name: 'Mở menu' }).click()
        await settle(page)
        await page.keyboard.press('Escape')
        await settle(page)
        const box = await page.locator('aside').boundingBox()
        report(box.x + box.width <= 0, `${as}/${w}: Esc đóng ngăn kéo thanh bên`)
      }
      for (const [id, target] of Object.entries(SCREENS)) {
        if (!want(id) || !(await go(page, `?as=${as}`, target))) continue
        await shoot(page, `${as}-${id}-${w}`, `${as}/${id}/${w}`)
        for (const check of CHECKS[id] ?? []) await check(page, `${as}/${id}/${w}`, w)
      }
      await page.close()
    }
    for (const [flag, id] of [['empty=1', 'tasks'], ['fail=/documents', 'docs']]) {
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
    }
  }
} finally {
  await browser.close()
}
const skipNote = skipped.length ? ` (${skipped.length} bỏ qua: ${skipped.join('; ')})` : ''
console.log(`${failures ? `${failures} kiểm tra lỗi` : 'Tất cả kiểm tra đạt'}${skipNote}`)
process.exit(failures ? 1 : 0)
