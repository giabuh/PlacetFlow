#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Browser check of the running stack (not the mock): signs in through the real Keycloak page with the demo accounts,
// opens every page at 1440 and 390 px and checks what a person would notice: page errors, sideways scrolling,
// "undefined"/"NaN" on screen, the page title, redirects of foreign and unknown addresses, and the role-specific
// content the BFF builds from live data. Run it after scripts/e2e.sh so there are requests, tasks and documents.
// Needs Playwright (npm i -g playwright) and the stack on localhost. Usage: node scripts/e2e-ui.mjs [screenshot dir]
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

const { chromium } = createRequire(`${execSync('npm root -g').toString().trim()}/`)('playwright')
const APP = process.env.APP_URL ?? 'http://localhost:8000'
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean).map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
const PASSWORD = env.DEMO_USER_PASSWORD
const ORG = process.env.ORG_NAME || env.ORG_NAME || 'TRƯỜNG ĐẠI HỌC DX-OS (BẢN DEMO)'
const SHOTS = process.argv[2]
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

let failed = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`)
  if (!ok) failed++
}

// What each demo account must and must not see, from the realm, the BPMNs and the data scripts/e2e.sh leaves.
const ONLY = process.env.ONLY?.split(',')
const ACCOUNTS = [
  { user: '2280600001', label: 'sinh viên', processes: true, admin: false, insights: false, overview: 'Đề nghị đang xử lý' },
  { user: 'canbo.ctsv', label: 'cán bộ CTSV', processes: false, admin: false, insights: true, overview: 'Việc đang chờ tôi' },
  { user: 'tp.qtvt', label: 'trưởng phòng QTVT', processes: true, admin: false, insights: false, overview: 'Việc đang chờ tôi' },
  { user: 'bgd.hieutruong', label: 'Ban Giám đốc', processes: false, admin: false, insights: true, overview: 'Định mức theo đơn vị' },
  { user: 'qt.quytrinh', label: 'quản trị CTSV', processes: false, admin: true, insights: true, overview: 'Hồ sơ đang chạy' },
  { user: 'qt.daotao', label: 'quản trị Đào tạo', processes: false, admin: true, insights: true, overview: 'Hồ sơ đang chạy' },
  { user: 'gv.an', label: 'giảng viên', processes: true, admin: false, insights: false, overview: 'Đề nghị đang xử lý' },
]
const PAGES = [['#/tong-quan', 'Tổng quan'], ['#/quy-trinh', 'Danh mục quy trình'], ['#/de-nghi', 'Đề nghị của tôi'],
  ['#/viec', 'Hộp việc'], ['#/van-ban', 'Văn bản'], ['#/vuong-mac', 'Vướng mắc'], ['#/quan-ly', 'Quản lý quy trình']]

async function signIn(page, user) {
  await page.goto(`${APP}/`)
  await page.waitForSelector('#username', { timeout: 30_000 })
  check(`${user}: the login page is in Vietnamese`, (await page.locator('body').innerText()).includes('Đăng nhập'))
  await page.fill('#username', user)
  await page.fill('#password', PASSWORD)
  await page.click('#kc-login')
  await page.waitForURL((url) => url.origin === new URL(APP).origin, { timeout: 30_000 })
  await page.waitForSelector('header h1, h1', { timeout: 30_000 })
}

// Waits for the page's own loading to end: the network quiet and no "Đang tải…" left on screen.
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
  await page.waitForFunction(() => !/Đang tải…|Đang mở…/.test(document.body.innerText), null, { timeout: 20_000 }).catch(() => {})
}

async function look(page, hash, tag, account, width, errors) {
  errors.length = 0
  await page.evaluate((h) => { location.hash = h }, hash)
  await page.waitForTimeout(300)
  await settle(page)
  const seen = await page.evaluate(() => ({
    hash: location.hash, title: document.title, h1: document.querySelector('h1')?.innerText.trim() ?? '',
    wide: document.documentElement.scrollWidth > window.innerWidth,
    bad: (document.body.innerText.match(/\b(undefined|NaN|Infinity|\[object Object\])\b/g) ?? []).slice(0, 3),
    text: document.body.innerText,
  }))
  const name = `${account.user} ${tag} ${width}`
  check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
  check(`${name}: no sideways scroll`, !seen.wide)
  check(`${name}: no undefined/NaN on screen`, seen.bad.length === 0, seen.bad.join(', '))
  check(`${name}: title names the page and the organization`, seen.title.endsWith(` · ${ORG}`), seen.title)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${account.user}-${tag.replace(/[^a-z0-9-]/gi, '_')}-${width}.png`, fullPage: true })
  return seen
}

// The first address a list page leads to: a catalog card, a request title, an inbox row.
async function firstLink(page, hash, locate, prefix) {
  await page.evaluate((h) => { location.hash = h }, hash)
  await settle(page)
  const target = locate(page.locator('main')).filter({ visible: true }).first()
  if (!(await target.count())) return null
  try {
    await target.click({ timeout: 10_000 })
  } catch (e) {
    check(`${hash}: the first entry can be clicked`, false, e.message.split('\n')[0])
    return null
  }
  await page.waitForFunction((p) => location.hash.startsWith(p), prefix, { timeout: 15_000 }).catch(() => {})
  const at = await page.evaluate(() => location.hash)
  return at.startsWith(prefix) ? at : null
}

const browser = await chromium.launch()
for (const account of ACCOUNTS.filter((a) => !ONLY || ONLY.includes(a.user))) {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    try {
      await signIn(page, account.user)
    } catch (e) {
      check(`${account.user} ${width}: signs in through Keycloak`, false, `${e.message.split('\n')[0]} at ${page.url().slice(0, 80)}: ${(await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 160).replace(/\n/g, ' ')}`)
      await context.close()
      continue
    }
    check(`${account.user} ${width}: signs in through Keycloak`, true)
    await settle(page)
    const nav = await page.locator('nav').first().innerText().catch(() => '')

    for (const [hash, heading] of PAGES) {
      const seen = await look(page, hash, hash.slice(2), account, width, errors)
      const allowed = hash === '#/quan-ly' ? account.admin : hash === '#/vuong-mac' ? account.insights : true
      if (allowed) check(`${account.user} ${hash} ${width}: opens`, seen.h1 === heading, `h1 "${seen.h1}"`)
      else check(`${account.user} ${hash} ${width}: foreign page goes to the overview`, seen.hash === '#/tong-quan', seen.hash)
      if (hash === '#/tong-quan') check(`${account.user} ${width}: overview is the ${account.label} view`, seen.text.includes(account.overview))
    }
    const unknown = await look(page, '#/khong-co', 'unknown', account, width, errors)
    check(`${account.user} ${width}: unknown address becomes #/tong-quan`, unknown.hash === '#/tong-quan', unknown.hash)
    if (width === 390) await page.getByRole('button', { name: 'Mở menu' }).click().catch(() => {})
    const navText = width === 390 ? await page.locator('nav').first().innerText().catch(() => nav) : nav
    if (width === 390) await page.keyboard.press('Escape')
    check(`${account.user} ${width}: sidebar "Quy trình" group only when the account may start a process`,
      /Tất cả quy trình/.test(navText) === account.processes)

    // Detail pages reached the way a person reaches them.
    const start = await firstLink(page, '#/quy-trinh', (m) => m.getByRole('button', { name: 'Gửi đề nghị' }), '#/quy-trinh/')
    if (account.processes) {
      check(`${account.user} ${width}: a catalog card opens its form`, !!start)
      if (start) {
        const form = await look(page, start, 'start', account, width, errors)
        check(`${account.user} ${width}: the form is built from the BPMN`, /Gửi đề nghị/.test(form.text))
      }
    }
    const track = await firstLink(page, '#/de-nghi', (m) => m.locator('button.justify-start'), '#/de-nghi/')
    if (track) {
      const seen = await look(page, track, 'track', account, width, errors)
      check(`${account.user} ${width}: tracking shows the steps and the history`, /Lịch sử xử lý/.test(seen.text) && /Bước|Đang chờ|Đã xong|duyệt/i.test(seen.text))
    }
    const task = await firstLink(page, '#/viec', (m) => m.getByRole('button', { name: 'Mở', exact: true }), '#/viec/')
    if (task) {
      const seen = await look(page, task, 'task', account, width, errors)
      const review = /Quyết định/.test(seen.text) && !/Bổ sung hồ sơ/.test(seen.h1)
      if (review) check(`${account.user} ${width}: a review shows the rule check`, /Kiểm tra theo luật/.test(seen.text))
    }
    if (account.user === 'bgd.hieutruong') {
      const seen = await look(page, '#/tong-quan', 'overview-units', account, width, errors)
      check(`bgd ${width}: budget rows name units, not codes`, /Phòng Quản trị - Vật tư/.test(seen.text) && !/\bqtvt ·/.test(seen.text))
    }
    if (account.user === 'qt.daotao') {
      const seen = await look(page, '#/quan-ly', 'admin-list', account, width, errors)
      check(`qt.daotao ${width}: manages the syllabus process only`, /duyet-de-cuong/.test(seen.text) && !/xac-nhan-sinh-vien/.test(seen.text))
    }
    await context.close()
  }
}
// §11: the minimal process, created through the real interface and run to a paper. A new name on each run avoids a clash, but the process is
// open to everyone, so the account checks above need a fresh volume to pass again.
async function designAndRun() {
  const stamp = Date.now()
  const asUser = async (user) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })).newPage()
    await signIn(page, user)
    await settle(page)
    return page
  }
  const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForTimeout(300); await settle(page) }
  const step = async (page, label) => { await page.getByRole('navigation', { name: 'Các bước của biểu mẫu' }).getByRole('button', { name: label }).click(); await settle(page) }
  const rowOf = (page) => page.locator('tr, li', { hasText: `Kiểm thử ${stamp}` })
  const until = async (ask) => { for (let i = 0; i < 60; i++) { if (await ask()) return true; await new Promise((r) => setTimeout(r, 2000)) } return false }
  const admin = await asUser('qt.quytrinh')
  await go(admin, '#/thiet-ke')
  await admin.getByLabel('Tên quy trình').fill(`Đề nghị kiểm thử ${stamp}`)
  await admin.getByLabel('Mọi người').check()
  await step(admin, /Mục cần điền/)
  await admin.getByRole('button', { name: 'Thêm mục' }).click()
  await admin.getByLabel('Tên mục').fill('Nội dung cần xử lý')
  await step(admin, /Cấp duyệt/)
  await admin.getByRole('button', { name: 'Thêm cấp duyệt' }).click()
  await admin.getByLabel('Tên cấp duyệt').fill('Nhóm phụ trách duyệt')
  await admin.locator('input[type="checkbox"][value="ctsv"]').first().check()
  await step(admin, /AI và văn bản/)
  await admin.getByRole('combobox', { name: /Mẫu văn bản/ }).selectOption('phieu-phe-duyet')
  await step(admin, /Thông tin chung/)
  // The preview of the last edit is still on its way: Triển khai turns on once the server finds nothing left to fix.
  const deploy = admin.getByRole('button', { name: 'Triển khai', exact: true })
  await deploy.waitFor({ state: 'visible' })
  check('designer: no error left on the minimal process', await until(async () => (await deploy.isEnabled()) && !(await admin.getByText(/\d+ lỗi/).count())))
  await deploy.click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Triển khai' }).click()
  await admin.waitForFunction(() => location.hash === '#/quan-ly', null, { timeout: 60_000 })
  await settle(admin)
  const key = (await admin.locator('tr, li', { hasText: `Đề nghị kiểm thử ${stamp}` }).first().locator('.font-mono').innerText()).trim()
  check('designer: the new process is listed under its generated key', /^[a-z][a-z0-9-]*$/.test(key), key)
  await go(admin, `#/quy-trinh/${key}`)
  await admin.getByLabel('Nội dung cần xử lý').fill(`Kiểm thử ${stamp}`)
  await admin.getByRole('button', { name: 'Gửi đề nghị' }).click()
  await admin.waitForFunction(() => location.hash === '#/de-nghi', null, { timeout: 60_000 })
  const reviewer = await asUser('canbo.ctsv')
  const reached = await until(async () => { await go(reviewer, '#/viec'); await reviewer.getByRole('button', { name: 'Làm mới' }).click(); await settle(reviewer); return (await rowOf(reviewer).count()) > 0 })
  check('designer: the request reached its reviewer', reached)
  await rowOf(reviewer).getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(reviewer)
  await reviewer.getByRole('combobox', { name: /Quyết định/ }).selectOption('duyet')
  await reviewer.getByRole('button', { name: 'Xác nhận' }).click()
  const issued = await until(async () => { await go(admin, '#/de-nghi'); await admin.getByRole('button', { name: 'Làm mới' }).click(); await settle(admin); return /Đã duyệt/.test(await rowOf(admin).first().innerText().catch(() => '')) })
  check('designer: the request ends approved, with a paper', issued)
}
if (!ONLY) await designAndRun()
await browser.close()
console.log(failed ? `${failed} FAIL` : 'All UI checks passed')
process.exit(failed ? 1 : 0)
