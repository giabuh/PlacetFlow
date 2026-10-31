// SPDX-License-Identifier: Apache-2.0
// Screenshots every screen of the mock app (start it first: `npm run dev:mock`) and checks what a picture cannot:
// no sideways page scroll, keyboard behaviour. Usage: node web/dev/shots.mjs [screen ...]  → web/dev/shots/*.png
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { verify } from './fixtures.js'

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
const SCREENS = { new: 'Tạo đề nghị', mine: 'Đề nghị của tôi', tasks: 'Việc cần xử lý', docs: 'Văn bản', insights: 'Vướng mắc', admin: 'Quản lý quy trình' }
const wanted = process.argv.slice(2)
const want = (name) => !wanted.length || wanted.includes(name)
let failures = 0

const report = (ok, label) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`)
  if (!ok) failures++
}
const settle = (page) => page.waitForTimeout(400)

async function noSideScroll(page, label) {
  const [scroll, width] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  report(scroll <= width, `${label}: không cuộn ngang (${scroll} ≤ ${width})`)
}

// The sidebar is a drawer below 760px: open it first when its toggle is visible.
async function go(page, title) {
  const item = page.getByRole('navigation', { name: 'Chức năng' }).getByRole('button', { name: title })
  if (!(await item.count())) return false
  const toggle = page.getByRole('button', { name: 'Mở menu' })
  if (await toggle.isVisible().catch(() => false)) await toggle.click()
  await item.first().click()
  await settle(page)
  return true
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

mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch()
try {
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
      for (const [id, title] of Object.entries(SCREENS)) {
        if (!want(id) || !(await go(page, title))) continue
        await shoot(page, `${as}-${id}-${w}`, `${as}/${id}/${w}`)
        for (const check of CHECKS[id] ?? []) await check(page, `${as}/${id}/${w}`, w)
      }
      await page.close()
    }
    for (const [flag, id] of [['empty=1', 'tasks'], ['fail=/documents', 'docs']]) {
      if (!want(id)) continue
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      await page.goto(`${BASE}/?as=ctsv&${flag}`)
      await settle(page)
      await go(page, SCREENS[id])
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
console.log(failures ? `${failures} kiểm tra lỗi` : 'Tất cả kiểm tra đạt')
process.exit(failures ? 1 : 0)
