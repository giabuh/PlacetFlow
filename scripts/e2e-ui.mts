#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Browser check of the running stack (not the mock): signs in through the real Keycloak page with the demo accounts,
// opens every page at 1440 and 390 px and checks what a person would notice: page errors, sideways scrolling,
// "undefined"/"NaN" on screen, the page title, redirects of foreign and unknown addresses, and the role-specific
// content the BFF builds from live data. Run it after scripts/e2e.sh so there are requests, tasks and documents.
// Needs Playwright (npm i -g playwright) and the stack on localhost. Usage: node scripts/e2e-ui.mts [screenshot dir]
// ONLY=impact (an enterprise stack, DEMO_ORG=doanh-nghiep): just the reviewer's impact panel.
// ONLY=hoi-dap (same stack): the Hỏi đáp page of the head of Marketing.
// ONLY=nguon-goc (same stack): the director's overview, the "Nguồn" dialog of the first card.
// ONLY=quy-che (same stack, after scripts/e2e-doanh-nghiep.sh): the seeded regulation's list and page for qt.quytrinh at 1440/390, the
// comparison with version 1 and the Điều 1 proposals (one confirmed, one refused, all reset); a leader gets no register button.
// ONLY=ban-sao (same stack): the director's digital twin at 1440/390: search, select, the panel and the list view, with axe.
// ONLY=trinh-dien (same stack): the full-screen live page shows "Trực tiếp", with axe; no assertion on a pulse.
// ONLY=bai-hoc (same stack): the lessons page and the rule dialog of the process administrator, and the warning on the requester's form.
// ONLY=thay-doi (same stack, after scripts/e2e-doanh-nghiep.sh): qt.quytrinh compares two versions of Mua sắm and reads its actual paths at 1440/390; a leader gets the page too.
// ONLY=hop-den (same stack, after scripts/e2e-doanh-nghiep.sh has sealed a decision): the director's black box list and record, and the organization by date.
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

type PwLocator = {
  locator: (sel: string, opts?: { hasText?: string | RegExp }) => PwLocator
  getByRole: (role: string, opts?: { name?: string | RegExp; exact?: boolean }) => PwLocator
  getByText: (text: string | RegExp, opts?: { exact?: boolean }) => PwLocator
  filter: (opts: { visible?: boolean; hasText?: string | RegExp }) => PwLocator
  or: (other: PwLocator) => PwLocator
  first: () => PwLocator
  nth: (i: number) => PwLocator
  count: () => Promise<number>
  click: (opts?: { timeout?: number }) => Promise<void>
  fill: (val: string) => Promise<void>
  check: () => Promise<void>
  focus: () => Promise<void>
  selectOption: (val: string | { label: string }) => Promise<unknown>
  setInputFiles: (files: { name: string; mimeType: string; buffer: Buffer }[]) => Promise<void>
  innerText: () => Promise<string>
  getAttribute: (name: string) => Promise<string | null>
  isVisible: () => Promise<boolean>
  isDisabled: () => Promise<boolean>
  isEnabled: () => Promise<boolean>
  boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null>
  waitFor: (opts?: { state?: string; timeout?: number }) => Promise<void>
  evaluate<R>(fn: (el: Element) => R | Promise<R>): Promise<R>
}
type PwConsoleMsg = { type: () => string; text: () => string }
type PwPage = {
  on(event: 'pageerror', cb: (e: Error) => void): void
  on(event: 'console', cb: (m: PwConsoleMsg) => void): void
  goto: (url: string) => Promise<unknown>
  click: (sel: string, opts?: { timeout?: number }) => Promise<void>
  fill: (sel: string, val: string) => Promise<void>
  url: () => string
  viewportSize: () => { width: number; height: number } | null
  waitForSelector: (sel: string, opts?: { timeout?: number }) => Promise<unknown>
  waitForURL: (pred: (url: URL) => boolean, opts?: { timeout?: number }) => Promise<void>
  waitForLoadState: (state: string, opts?: { timeout?: number }) => Promise<void>
  waitForTimeout: (ms: number) => Promise<void>
  waitForFunction(fn: () => unknown, arg?: null, opts?: { timeout?: number }): Promise<unknown>
  waitForFunction<A>(fn: (arg: A) => unknown, arg: A, opts?: { timeout?: number }): Promise<unknown>
  evaluate<R>(fn: () => R | Promise<R>): Promise<R>
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>
  screenshot: (opts: { path: string; fullPage?: boolean }) => Promise<unknown>
  locator: (sel: string, opts?: { hasText?: string | RegExp }) => PwLocator
  getByRole: (role: string, opts?: { name?: string | RegExp; exact?: boolean }) => PwLocator
  getByText: (text: string | RegExp, opts?: { exact?: boolean }) => PwLocator
  getByLabel: (label: string | RegExp) => PwLocator
  keyboard: { press: (key: string) => Promise<void>; type: (text: string) => Promise<void> }
}
type PwContext = { newPage: () => Promise<PwPage>; close: () => Promise<void> }
type PwBrowser = { newContext: (opts: { viewport: { width: number; height: number }; locale?: string }) => Promise<PwContext>; close: () => Promise<void> }
type PlaywrightModule = { chromium: { launch: () => Promise<PwBrowser> } }
type AxeImpact = 'critical' | 'serious' | 'moderate' | 'minor'
type AxeViolation = { id: string; impact?: AxeImpact | null; nodes: { target: string[] }[] }
type AxeBuilderCtor = new (opts: { page: PwPage }) => { withTags: (tags: string[]) => { analyze: () => Promise<{ violations: AxeViolation[] }> } }
type Account = { user: string; label: string; processes?: boolean; admin?: boolean; insights?: boolean; system?: boolean; overview?: string }

const globalRequire = createRequire(`${execSync('npm root -g').toString().trim()}/`)
const { chromium } = globalRequire('playwright') as PlaywrightModule
let AxeBuilder: AxeBuilderCtor
try {
  const mod = globalRequire('@axe-core/playwright') as { AxeBuilder?: AxeBuilderCtor; default?: AxeBuilderCtor } & AxeBuilderCtor
  AxeBuilder = mod.AxeBuilder ?? mod.default ?? mod
} catch {
  console.error('Cần @axe-core/playwright (npm i -g @axe-core/playwright) để kiểm tra a11y.')
  process.exit(2)
}
const APP = process.env.PLACETFLOW_URL ?? process.env.APP_URL ?? 'http://localhost:9080'
const env = Object.fromEntries((readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter(Boolean) as RegExpMatchArray[]).map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
const PASSWORD = env.DEMO_USER_PASSWORD
// quan.tri has its own password since QUAN_TRI_PASSWORD; an older .env keeps the demo one.
const QT_PASSWORD = env.QUAN_TRI_PASSWORD || PASSWORD
// The name the screens show is the one saved on the settings screen, which wins over .env once someone saved it.
async function savedOrgName(): Promise<string> {
  try {
    const grant = new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: '2280600001', password: PASSWORD })
    const { access_token: token } = await (await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST', body: grant })).json() as { access_token: string }
    return (await (await fetch(`${APP}/api/config`, { headers: { authorization: `Bearer ${token}` } })).json() as { orgName: string }).orgName
  } catch { return '' }
}
const ORG = process.env.ORG_NAME || await savedOrgName() || env.ORG_NAME || 'TRƯỜNG ĐẠI HỌC PLACETFLOW (BẢN DEMO)'
const SHOTS = process.argv[2]
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

let failed = 0
const check = (name: string, ok: unknown, detail = ''): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`)
  if (!ok) failed++
}
const axeCounts: Record<AxeImpact, number> = { critical: 0, serious: 0, moderate: 0, minor: 0 }
async function checkAxe(page: PwPage, name: string): Promise<void> {
  // A button fading back from disabled (opacity transition) reads as low contrast mid-fade: measure the settled page.
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSTransition) || a.playState !== 'running'), null, { timeout: 5_000 }).catch(() => {})
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  for (const v of violations) axeCounts[v.impact ?? 'minor'] = (axeCounts[v.impact ?? 'minor'] ?? 0) + 1
  const severe = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const detail = severe.map((v) => `${v.id}[${v.impact}]: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('; ')}`).join(' | ')
  check(`${name}: axe wcag2a/wcag2aa (0 serious/critical)`, severe.length === 0, detail)
}

// What each demo account must and must not see, from the realm, the BPMNs and the data scripts/e2e.sh leaves.
const ONLY = process.env.USERS_FLOW ? ['users'] : process.env.ONLY?.split(',') // ONLY=users (or USERS_FLOW=1), ONLY=org: just that flow, for a clean deployment
const ACCOUNTS: Account[] = [
  { user: '2280600001', label: 'sinh viên', processes: true, admin: false, insights: false, overview: 'Đề nghị đang xử lý' },
  { user: 'canbo.ctsv', label: 'cán bộ CTSV', processes: false, admin: false, insights: true, overview: 'Việc đang chờ tôi' },
  { user: 'tp.qtvt', label: 'trưởng phòng QTVT', processes: true, admin: false, insights: false, overview: 'Việc đang chờ tôi' },
  { user: 'bgd.hieutruong', label: 'Ban Giám đốc', processes: false, admin: false, insights: true, overview: 'Định mức theo đơn vị' },
  { user: 'qt.quytrinh', label: 'quản trị CTSV', processes: false, admin: true, insights: true, overview: 'Hồ sơ đang chạy' },
  { user: 'qt.daotao', label: 'quản trị Đào tạo', processes: false, admin: true, insights: true, overview: 'Hồ sơ đang chạy' },
  { user: 'gv.an', label: 'giảng viên', processes: true, admin: false, insights: false, overview: 'Đề nghị đang xử lý' },
]
const PAGES = [['#/tong-quan', 'Tổng quan'], ['#/quy-trinh', 'Danh mục quy trình'], ['#/de-nghi', 'Đề nghị của tôi'],
  ['#/viec', 'Hộp việc'], ['#/van-ban', 'Văn bản'], ['#/vuong-mac', 'Bản đồ vận hành'], ['#/quan-ly', 'Quản lý quy trình'], ['#/he-thong', 'Trạng thái hệ thống']]

async function signIn(page: PwPage, user: string, password = PASSWORD): Promise<void> {
  await page.goto(`${APP}/`)
  // Signed out, the address shows the landing page first; its top-right button opens the Keycloak login.
  await page.click('.top__login', { timeout: 30_000 })
  await page.waitForSelector('#username', { timeout: 30_000 })
  check(`${user}: the login page is in Vietnamese`, (await page.locator('body').innerText()).includes('Đăng nhập'))
  if (user === ACCOUNTS[0].user) await checkAxe(page, `${user} login ${page.viewportSize()?.width}`)
  await page.fill('#username', user)
  await page.fill('#password', password)
  await page.click('#kc-login')
  await page.waitForURL((url) => url.origin === new URL(APP).origin, { timeout: 30_000 })
  await page.waitForSelector('header h1, h1', { timeout: 30_000 })
}

// Waits for the page's own loading to end: the network quiet and no "Đang tải…" left on screen.
async function settle(page: PwPage): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
  await page.waitForFunction(() => !/Đang tải…|Đang mở…|Đang đo…/.test(document.body.innerText), null, { timeout: 20_000 }).catch(() => {})
}

async function look(page: PwPage, hash: string, tag: string, account: Account, width: number, errors: string[]) {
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
  await checkAxe(page, name)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${account.user}-${tag.replace(/[^a-z0-9-]/gi, '_')}-${width}.png`, fullPage: true })
  return seen
}

// The first address a list page leads to: a catalog card, a request title, an inbox row.
async function firstLink(page: PwPage, hash: string, locate: (m: PwLocator) => PwLocator, prefix: string): Promise<string | null> {
  await page.evaluate((h) => { location.hash = h }, hash)
  await settle(page)
  const target = locate(page.locator('main')).filter({ visible: true }).first()
  if (!(await target.count())) return null
  try {
    await target.click({ timeout: 10_000 })
  } catch (e) {
    check(`${hash}: the first entry can be clicked`, false, (e as Error).message.split('\n')[0])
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
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    try {
      await signIn(page, account.user)
    } catch (e) {
      check(`${account.user} ${width}: signs in through Keycloak`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}: ${(await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 160).replace(/\n/g, ' ')}`)
      await context.close()
      continue
    }
    check(`${account.user} ${width}: signs in through Keycloak`, true)
    await settle(page)
    const portal = await look(page, '#/', 'cong-ung-dung', account, width, errors)
    check(`${account.user} ${width}: first page after sign-in is the app portal`,
      portal.h1.startsWith('Chào ') && portal.text.includes('Duyệt và cấp văn bản') && portal.text.includes('Tài khoản của tôi'),
      portal.h1)
    const ext = await page.getByRole('link', { name: /Tài khoản của tôi/ }).evaluate((a) => ({
      target: a.getAttribute('target'),
      rel: a.getAttribute('rel') ?? '',
    })).catch(() => ({ target: null, rel: '' }))
    check(`${account.user} ${width}: external app link has target=_blank and rel noopener`,
      ext.target === '_blank' && ext.rel.includes('noopener'), JSON.stringify(ext))
    await page.getByRole('link', { name: /Duyệt và cấp văn bản/ }).click()
    await page.waitForTimeout(200)
    await settle(page)
    check(`${account.user} ${width}: clicking "Duyệt và cấp văn bản" opens #/tong-quan`,
      (await page.evaluate(() => location.hash)) === '#/tong-quan' &&
      (await page.locator('h1').innerText()).trim() === 'Tổng quan')
    const nav = await page.locator('nav').first().innerText().catch(() => '')

    for (const [hash, heading] of PAGES) {
      const seen = await look(page, hash, hash.slice(2), account, width, errors)
      const allowed = hash === '#/quan-ly' ? account.admin : hash === '#/vuong-mac' ? account.insights : hash === '#/he-thong' ? !!account.system : true
      const expected = hash === '#/viec' && account.overview === 'Đề nghị đang xử lý' ? 'Cần bổ sung' : heading
      if (allowed) check(`${account.user} ${hash} ${width}: opens`, seen.h1 === expected, `h1 "${seen.h1}"`)
      else check(`${account.user} ${hash} ${width}: foreign page goes to the app portal`, seen.hash === '#/', seen.hash)
      if (hash === '#/tong-quan') check(`${account.user} ${width}: overview is the ${account.label} view`, seen.text.includes(account.overview!))
    }
    const unknown = await look(page, '#/khong-co', 'unknown', account, width, errors)
    check(`${account.user} ${width}: unknown address becomes #/`, unknown.hash === '#/', unknown.hash)
    await page.evaluate(() => { location.hash = '#/tong-quan' })
    await settle(page)
    if (width >= 640) {
      await page.getByRole('banner').getByRole('button', { name: 'Ứng dụng' }).click()
      await page.waitForTimeout(200)
      await settle(page)
      check(`${account.user} ${width}: topbar Ứng dụng button opens #/`,
        (await page.evaluate(() => location.hash)) === '#/' &&
        (await page.locator('h1').innerText()).startsWith('Chào '))
      await page.evaluate(() => { location.hash = '#/tong-quan' })
      await settle(page)
    }
    if (width === 390) await page.getByRole('button', { name: 'Mở menu' }).click().catch(() => {})
    const navText = width === 390 ? await page.locator('nav').first().innerText().catch(() => nav) : nav
    await page.getByRole('link', { name: 'Về cổng ứng dụng' }).click()
    await page.waitForTimeout(200)
    await settle(page)
    check(`${account.user} ${width}: sidebar PlacetFlow brand link returns to the app portal`,
      (await page.evaluate(() => location.hash)) === '#/' &&
      (await page.locator('h1').innerText()).startsWith('Chào '))
    check(`${account.user} ${width}: sidebar lists "Danh mục quy trình" only when the account may start a process`,
      /Danh mục quy trình/.test(navText) === account.processes)

    // Detail pages reached the way a person reaches them.
    const start = await firstLink(page, '#/quy-trinh', (m) => m.locator('[id^="create-"]'), '#/quy-trinh/')
    if (account.processes) {
      check(`${account.user} ${width}: a catalog card opens its form`, !!start)
      if (start) {
        const form = await look(page, start, 'start', account, width, errors)
        check(`${account.user} ${width}: the form is built from the BPMN`, /Gửi đề nghị/.test(form.text))
      }
    }
    const track = await firstLink(page, '#/de-nghi', (m) => m.locator('[id^="case-"]'), '#/de-nghi/')
    if (track) {
      const seen = await look(page, track, 'track', account, width, errors)
      check(`${account.user} ${width}: tracking shows the steps and the history`, /Lịch sử xử lý/.test(seen.text) && /Bước|Đang chờ|Đã xong|duyệt/i.test(seen.text))
    }
    const task = await firstLink(page, '#/viec', (m) => m.getByRole('button', { name: 'Mở', exact: true }), '#/viec/')
    if (task) {
      await page.evaluate(() => { location.hash = '#/' })
      await settle(page)
      const seen = await look(page, task, 'task', account, width, errors)
      check(`${account.user} ${width}: deep link ${task} opens the task directly`, seen.hash === task, seen.hash)
      const review = /Quyết định/.test(seen.text) && !/Bổ sung hồ sơ/.test(seen.h1)
      if (review) check(`${account.user} ${width}: a review shows the rule check`, /Kiểm tra theo quy tắc/.test(seen.text))
    }
    if (account.user === 'bgd.hieutruong') {
      const seen = await look(page, '#/tong-quan', 'overview-units', account, width, errors)
      check(`bgd ${width}: budget rows name units, not codes`, /Phòng Quản trị - Vật tư/.test(seen.text) && !/\bqtvt ·/.test(seen.text))
    }
    if (account.user === 'qt.daotao') {
      const seen = await look(page, '#/quan-ly', 'admin-list', account, width, errors)
      check(`qt.daotao ${width}: manages the syllabus process only`, /duyet-de-cuong/.test(seen.text) && !/xac-nhan-sinh-vien/.test(seen.text))
    }
    if (account.user === '2280600001' || account.user === 'canbo.ctsv') {
      await page.evaluate(() => { location.hash = '#/tong-quan' })
      await settle(page)
      const searchBtn = page.getByRole('banner').getByRole('button', { name: 'Tìm nhanh' })
      await searchBtn.focus()
      await page.keyboard.press('Control+k')
      await page.waitForSelector('#quick-search-input', { timeout: 10_000 })
      check(`${account.user} ${width}: Ctrl+K opens quick search and focuses the input`,
        await page.evaluate(() => document.activeElement?.id === 'quick-search-input'))
      const q = account.user === '2280600001' ? 'tuyen 19' : 'tuyen 50'
      const targetPrefix = account.user === '2280600001' ? '#/de-nghi/' : '#/viec/'
      await page.keyboard.type(q)
      await page.waitForTimeout(250)
      await checkAxe(page, `${account.user} quick-search ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${account.user}-tim-nhanh-${width}.png` })
      await page.keyboard.press('Enter')
      await page.waitForTimeout(300)
      await settle(page)
      check(`${account.user} ${width}: Enter on quick search result opens ${targetPrefix}`,
        (await page.evaluate(() => location.hash)).startsWith(targetPrefix), await page.evaluate(() => location.hash))
      await searchBtn.focus()
      await page.keyboard.press('Control+k')
      await page.waitForSelector('#quick-search-input', { timeout: 10_000 })
      if (account.user === '2280600001') {
        await page.keyboard.type('tuyen 50')
        await page.waitForTimeout(250)
        check(`2280600001 ${width}: student does not find another student's request in quick search`,
          (await page.getByRole('option').count()) === 0 && /Không tìm thấy/.test(await page.getByRole('dialog', { name: 'Tìm nhanh' }).innerText()))
      }
      await page.keyboard.press('Escape')
      await page.waitForTimeout(200)
      check(`${account.user} ${width}: Esc closes quick search and returns focus`,
        (await page.getByRole('dialog', { name: 'Tìm nhanh' }).count()) === 0 &&
        await page.evaluate(() => document.activeElement?.textContent?.includes('Tìm nhanh') ?? false))
    }
    if (account.user === '2280600001') {
      check(`2280600001 ${width}: student sidebar does not list "Bản đồ vận hành"`, !/Bản đồ vận hành/.test(navText))
    }
    if (account.user === 'bgd.hieutruong') {
      const seen = await look(page, '#/van-hanh', 'van-hanh', account, width, errors)
      const optCount = await page.locator('#operations-process option').count()
      const colCount = await page.locator('main section[aria-labelledby]').count()
      check(`bgd.hieutruong ${width}: #/van-hanh opens with process select (${optCount}) and step columns (${colCount})`,
        seen.h1 === 'Bản đồ vận hành' && optCount >= 1 && colCount >= 1, `h1="${seen.h1}" options=${optCount} cols=${colCount}`)
    }
    await context.close()
  }
}

if (!ONLY || ONLY.includes('qt.hethong') || ONLY.includes('system')) {
  const account: Account = { user: 'qt.hethong', label: 'quản trị hệ thống' }
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    try {
      await signIn(page, account.user)
      check(`${account.user} ${width}: signs in through Keycloak`, true)
      await settle(page)
      for (const [hash, tag, heading] of [['#/nguoi-dung', 'nguoi-dung', 'Người dùng'], ['#/don-vi', 'don-vi', 'Đơn vị'], ['#/vai-tro', 'vai-tro', 'Vai trò']]) {
        const sub = await look(page, hash, tag, account, width, errors)
        check(`${account.user} ${hash} ${width}: opens`, sub.h1 === heading, `h1 "${sub.h1}"`)
      }
      const seen = await look(page, '#/he-thong', 'he-thong', account, width, errors)
      check(`${account.user} #/he-thong ${width}: opens`, seen.h1 === 'Trạng thái hệ thống', `h1 "${seen.h1}"`)
      check(`${account.user} #/he-thong ${width}: lists all 6 core services`,
        ['Định danh (Keycloak)', 'Cổng API (APISIX)', 'Dữ liệu (PostgreSQL + PostgREST)', 'Quy trình (Flowable)', 'Lưu trữ tệp (SeaweedFS)', 'AI']
          .every((s) => seen.text.includes(s)))
    } catch (e) {
      check(`${account.user} ${width}: system status check completes`, false, (e as Error).message.split('\n')[0])
    } finally {
      await context.close()
    }
  }
}
// §11: the minimal process, created through the real interface and run to a paper. Cleaned up afterwards so repeated runs stay green.
async function dropKiemThu(): Promise<void> {
  try {
    execSync(`docker compose exec -T postgres psql -U postgres -Atc "DELETE FROM api.requests WHERE owner = 'qt.quytrinh' AND title LIKE 'Kiểm thử %'"`, { stdio: 'ignore' })
    const r = await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: 'placetflow-bff', client_secret: env.BFF_CLIENT_SECRET }),
    })
    const { access_token } = await r.json() as { access_token?: string }
    if (!access_token) return
    const h = { Authorization: `Bearer ${access_token}` }
    const deps = await (await fetch(`${APP}/workflow/repository/deployments?size=100`, { headers: h })).json() as { data?: { id: string; name?: string }[] }
    for (const d of deps.data ?? []) {
      if (/^de-nghi-kiem-thu-/.test(d.name ?? '')) {
        await fetch(`${APP}/workflow/repository/deployments/${d.id}?cascade=true`, { method: 'DELETE', headers: h })
      }
    }
  } catch {}
}
async function designAndRun(): Promise<void> {
  const stamp = Date.now()
  const asUser = async (user: string): Promise<PwPage> => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })).newPage()
    await signIn(page, user)
    await settle(page)
    return page
  }
  const go = async (page: PwPage, hash: string): Promise<void> => { await page.evaluate((h) => { location.hash = h }, hash); await page.waitForTimeout(300); await settle(page) }
  const rowOf = (page: PwPage): PwLocator => page.locator('tr, li', { hasText: `Kiểm thử ${stamp}` })
  const until = async (ask: () => Promise<boolean>): Promise<boolean> => { for (let i = 0; i < 60; i++) { if (await ask()) return true; await new Promise((r) => setTimeout(r, 2000)) } return false }
  const admin = await asUser('qt.quytrinh')
  // The canvas opens a process from a package: the same minimal process the builder writes, under a key of its own.
  const [{ build, packageFiles }, { normalizeSpec }, { SOURCES }] = await Promise.all([
    import('../app/server/builder/build.ts'), import('../app/server/builder/spec-normalize.ts'), import('../app/test/support/test-sources.ts')])
  const key = `de-nghi-kiem-thu-${String(stamp % 1000).padStart(3, '0')}`
  const spec = normalizeSpec({ ...JSON.parse(readFileSync(new URL('../app/examples/specs/minimal.json', import.meta.url), 'utf8')),
    key, name: `Đề nghị kiểm thử ${stamp}`, fields: [{ id: 'title', name: 'Nội dung cần xử lý', type: 'string', required: true }], managers: ['ctsv'], starterGroups: [], openToAll: true,
    approvals: [{ id: 'buoc1Review', name: 'Nhóm phụ trách duyệt', group: ['ctsv'], decisions: ['duyet', 'tu-choi', 'bo-sung'] }],
    document: { template: 'phieu-phe-duyet', stepName: 'Cấp phiếu' } })
  const files = packageFiles(key, build(spec, SOURCES)).map((f) => ({ name: f.name, mimeType: 'application/xml', buffer: Buffer.from(f.xml) }))
  await go(admin, '#/khung-ve')
  await admin.locator('#start-files').setInputFiles(files)
  // With nothing to map the package opens straight onto the canvas; the mapping dialog only shows when there is something to pick.
  const mapping = admin.locator('#imp-open')
  if (await mapping.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await mapping.click()
  await settle(admin)
  // The server check of the last edit is still on its way: Triển khai turns on once it finds nothing left to fix.
  const deploy = admin.locator('#c-deploy')
  await deploy.waitFor({ state: 'visible' })
  check('canvas: no error left on the minimal process', await until(async () => (await deploy.isEnabled()) && await admin.getByText('Sẵn sàng triển khai').isVisible()))
  await deploy.click()
  await admin.getByRole('dialog').getByRole('button', { name: 'Triển khai', exact: true }).click()
  await admin.waitForFunction(() => location.hash === '#/quan-ly', null, { timeout: 60_000 })
  await settle(admin)
  const listed = (await admin.locator('tr, li', { hasText: `Đề nghị kiểm thử ${stamp}` }).first().locator('.font-mono').innerText()).trim()
  check('canvas: the new process is listed under its key', listed === key, listed)
  await go(admin, `#/quy-trinh/${key}`)
  await admin.getByLabel('Nội dung cần xử lý').fill(`Kiểm thử ${stamp}`)
  await admin.getByRole('button', { name: 'Gửi đề nghị' }).click()
  await admin.waitForFunction(() => location.hash.startsWith('#/de-nghi/'), null, { timeout: 60_000 })
  const reviewer = await asUser('canbo.ctsv')
  const reached = await until(async () => { await go(reviewer, '#/viec'); await reviewer.getByRole('button', { name: 'Làm mới' }).click(); await settle(reviewer); return (await rowOf(reviewer).count()) > 0 })
  check('canvas: the request reached its reviewer', reached)
  await rowOf(reviewer).getByRole('button', { name: 'Mở', exact: true }).first().click()
  await settle(reviewer)
  await reviewer.getByRole('combobox', { name: /Quyết định/ }).selectOption('duyet')
  await reviewer.getByRole('button', { name: 'Xác nhận' }).click()
  const issued = await until(async () => { await go(admin, '#/de-nghi'); await admin.getByRole('button', { name: 'Làm mới' }).click(); await settle(admin); return /Đã duyệt/.test(await rowOf(admin).first().innerText().catch(() => '')) })
  check('canvas: the request ends approved, with a paper', issued)
  await dropKiemThu()
}
// User administration on a clean deployment: quan.tri (quan-tri-he-thong) creates e2e.tam, sets a temporary password; e2e.tam
// signs in through the themed page, is forced to change it, and lands on the overview. Needs quan.tri with QUAN_TRI_PASSWORD (else DEMO_USER_PASSWORD).
async function usersFlow(): Promise<void> {
  const kc = process.env.KC_ADMIN_URL ?? process.env.KEYCLOAK_URL ?? 'http://127.0.0.1:8081/auth'
  const adminToken = async (): Promise<string> => (await (await fetch(`${kc}/realms/master/protocol/openid-connect/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: env.KEYCLOAK_ADMIN_PASSWORD }) })).json() as { access_token: string }).access_token
  const dropTam = async (): Promise<void> => {
    const h = { Authorization: `Bearer ${await adminToken()}` }
    const [u] = await (await fetch(`${kc}/admin/realms/placetflow/users?username=e2e.tam&exact=true`, { headers: h })).json() as { id: string }[]
    if (u) await fetch(`${kc}/admin/realms/placetflow/users/${u.id}`, { method: 'DELETE', headers: h })
  }
  const shot = (page: PwPage, name: string) => SHOTS ? page.screenshot({ path: `${SHOTS}/users-${name}.png`, fullPage: true }) : null
  const NEW_PASSWORD = `Moi-${Date.now()}-Tam!`
  await dropTam()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    await signIn(page, 'quan.tri', QT_PASSWORD)
    await settle(page)
    await page.evaluate(() => { location.hash = '#/nguoi-dung' })
    await settle(page)
    check('users: quan.tri sees "Người dùng" in the menu', /Người dùng/.test(await page.locator('nav').first().innerText()))
    check('users: the page opens', (await page.locator('h1').first().innerText()).trim() === 'Người dùng')
    await shot(page, '1-list')
    await page.getByRole('button', { name: 'Thêm người dùng' }).click()
    await page.locator('#user-username').fill('e2e.tam')
    await page.locator('#user-last').fill('E2E')
    await page.locator('#user-first').fill('Tạm')
    await page.locator('#user-email').fill('e2e.tam@example.org')
    await page.locator('input[type="checkbox"][value="nhan-vien"]').check()
    await shot(page, '2-add')
    await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
    await page.locator('#user-created-password').waitFor({ timeout: 15_000 })
    check('users: the new account shows a temporary password once', /^[a-z2-9]{4}(-[a-z2-9]{4}){2}$/.test((await page.locator('#user-created-password').innerText()).trim()))
    await page.locator('#user-created-done').click()
    await page.getByLabel('Tìm người dùng').fill('e2e.tam')
    const row = page.locator('tr, li', { hasText: 'e2e.tam' }).first()
    await row.waitFor({ timeout: 15_000 })
    check('users: the new account is listed as active', /Đang hoạt động/.test(await row.innerText()))
    await page.getByRole('button', { name: 'Thao tác khác cho e2e.tam' }).click()
    await page.getByRole('menuitem', { name: 'Đặt mật khẩu tạm cho e2e.tam' }).click()
    await page.locator('#user-password').fill('Tam-Tam-2026!')
    await shot(page, '3-password')
    await page.getByRole('dialog').getByRole('button', { name: 'Đặt mật khẩu' }).click()
    await page.getByText('Đã đặt mật khẩu tạm').waitFor({ timeout: 15_000 })
    check('users: the temporary password is accepted', true)
    await ctx.close()

    // A fresh browser context stands for signing out and back in as someone else.
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })
    const p2 = await ctx2.newPage()
    await p2.goto(`${APP}/`)
    await p2.click('.top__login', { timeout: 30_000 })
    await p2.waitForSelector('#username', { timeout: 30_000 })
    check('users: the sign-in page is the themed one', await p2.getByRole('heading', { name: 'Đăng nhập' }).isVisible())
    await p2.fill('#username', 'e2e.tam')
    await p2.fill('#password', 'Tam-Tam-2026!')
    await p2.click('#kc-login')
    await p2.waitForSelector('#password-new', { timeout: 30_000 })
    check('users: the first sign-in asks for a new password', true)
    check('users: the update-password page is in Vietnamese', /mật khẩu/i.test(await p2.locator('body').innerText()))
    await shot(p2, '4-update-password')
    await p2.fill('#password-new', NEW_PASSWORD)
    await p2.fill('#password-confirm', NEW_PASSWORD)
    await p2.locator('input[type="submit"], button[type="submit"]').first().click()
    await p2.waitForURL((url) => url.origin === new URL(APP).origin, { timeout: 30_000 })
    await p2.waitForSelector('h1', { timeout: 30_000 })
    await settle(p2)
    await shot(p2, '5-overview')
    check('users: e2e.tam lands on the app portal', (await p2.locator('h1').first().innerText()).trim().startsWith('Chào '), await p2.evaluate(() => location.hash))
    await p2.evaluate(() => { location.hash = '#/tong-quan' })
    await settle(p2)
    check('users: e2e.tam (nhan-vien) has no "Người dùng" menu', !/Người dùng/.test(await p2.locator('nav').first().innerText()))
    await p2.evaluate(() => { location.hash = '#/nguoi-dung' })
    const away = await p2.waitForFunction(() => location.hash === '#/', null, { timeout: 5_000 }).then(() => true, () => false)
    check('users: e2e.tam is sent away from #/nguoi-dung', away, await p2.evaluate(() => location.hash))
    await ctx2.close()
  } catch (e) {
    check('users: the flow completes', false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    await shot(page, 'failure')
  }
  check('users: no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await dropTam()
}
// Units, people and roles on a clean deployment: quan.tri adds the unit "E2E Phòng thử" with tp.hung as approver, moves nv.lan into it
// and back, and finds the unit's role on the Roles page. The unit has no delete route, so cleanup is by SQL and Keycloak's admin REST.
async function orgFlow(): Promise<void> {
  const kc = process.env.KC_ADMIN_URL ?? process.env.KEYCLOAK_URL ?? 'http://127.0.0.1:8081/auth'
  const psql = (q: string): string => execSync('docker compose exec -T postgres psql -U postgres -Atc "$Q"', { env: { ...process.env, Q: q }, cwd: new URL('..', import.meta.url).pathname }).toString().trim()
  const form = (o: Record<string, string>) => new URLSearchParams(o)
  const adminToken = async (): Promise<string> => (await (await fetch(`${kc}/realms/master/protocol/openid-connect/token`, { method: 'POST',
    body: form({ grant_type: 'password', client_id: 'admin-cli', username: 'admin', password: env.KEYCLOAK_ADMIN_PASSWORD }) })).json() as { access_token: string }).access_token
  const userToken = async (): Promise<string> => (await (await fetch(`${kc}/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
    body: form({ grant_type: 'password', client_id: 'placetflow-web', username: 'quan.tri', password: QT_PASSWORD }) })).json() as { access_token: string }).access_token
  const cleanup = async (): Promise<void> => {
    const UNIT = 'e2e-phong-thu', ROLE = 'truong-e2e-phong-thu'
    psql(`UPDATE nhan_su.can_bo SET don_vi='kinh-doanh' WHERE ma_cb='nv.lan' AND don_vi='${UNIT}'`)
    if (psql(`SELECT count(*) FROM nhan_su.don_vi WHERE ma_dv='${UNIT}'`) === '0') return
    const headers = { Authorization: `Bearer ${await userToken()}`, 'Content-Type': 'application/json' }
    await fetch(`${APP}/api/units/${UNIT}`, { method: 'PUT', headers, body: JSON.stringify({ ten: 'E2E Phòng thử', approvers: [] }) })
    psql(`DELETE FROM nhan_su.don_vi WHERE ma_dv='${UNIT}'`)
    psql(`DELETE FROM api.vai_tro WHERE ma='${ROLE}'`)
    await fetch(`${kc}/admin/realms/placetflow/roles/${ROLE}`, { method: 'DELETE', headers: { Authorization: `Bearer ${await adminToken()}` } })
  }
  const shot = (page: PwPage, name: string) => SHOTS ? page.screenshot({ path: `${SHOTS}/org-${name}.png`, fullPage: true }) : null
  await cleanup()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const go = async (hash: string): Promise<void> => { await page.evaluate((h) => { location.hash = h }, hash); await settle(page) }
  try {
    await signIn(page, 'quan.tri', QT_PASSWORD)
    await settle(page)
    await go('#/don-vi')
    const menu = await page.locator('nav').first().innerText()
    check('org: quan.tri sees the units and roles pages in the menu', /Vai trò/.test(menu) && /Người dùng/.test(menu))
    await shot(page, '1-units')
    await page.getByRole('button', { name: /^Thêm / }).click()
    await page.locator('#unit-name').fill('E2E Phòng thử')
    await page.getByLabel(/^Tìm /).fill('tp.hung')
    await page.getByRole('dialog').getByRole('button', { name: /tp\.hung/ }).click()
    await shot(page, '2-add-unit')
    await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
    await page.getByText(/^Đã thêm /).waitFor({ timeout: 15_000 })
    const row = page.locator('tr, li', { hasText: 'E2E Phòng thử' }).first()
    await row.waitFor({ timeout: 15_000 })
    check('org: the new unit is listed with its approver', /Trần Quốc Hùng/.test(await row.innerText()))
    await shot(page, '3-unit-listed')

    await go('#/nguoi-dung')
    await page.getByLabel('Tìm người dùng').fill('nv.lan')
    await page.getByRole('button', { name: 'Sửa nv.lan' }).click()
    await page.locator('#user-unit').selectOption({ label: 'E2E Phòng thử' })
    await shot(page, '4-user-unit')
    await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
    await page.getByText('Đã lưu thay đổi').waitFor({ timeout: 15_000 })
    check('org: nv.lan is in the new unit', psql("SELECT don_vi FROM nhan_su.can_bo WHERE ma_cb='nv.lan'") === 'e2e-phong-thu')
    await page.getByRole('button', { name: 'Sửa nv.lan' }).click()
    await page.locator('#user-unit').selectOption({ label: 'Phòng Kinh doanh' })
    await page.getByRole('dialog').getByRole('button', { name: 'Lưu' }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 15_000 })
    check('org: nv.lan is back in kinh-doanh', psql("SELECT don_vi FROM nhan_su.can_bo WHERE ma_cb='nv.lan'") === 'kinh-doanh')

    await go('#/vai-tro')
    await shot(page, '5-roles')
    check('org: the Roles page shows the unit\'s role label', /Trưởng E2E Phòng thử/.test(await page.locator('main').innerText()))
  } catch (e) {
    check('org: the flow completes', false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    await shot(page, 'failure')
  }
  check('org: no page errors', errors.length === 0, errors.slice(0, 2).join(' | '))
  await ctx.close()
  await cleanup()
  check('org: cleaned up', psql("SELECT count(*) FROM nhan_su.don_vi WHERE ma_dv='e2e-phong-thu'") === '0')
}
// The reviewer's impact panel on the enterprise stack (ONLY=impact, DEMO_ORG=doanh-nghiep): Marketing sends the staged request
// through the API, the head of Marketing opens it at 1440 and 390 px, then it is rejected so no budget is used.
async function impactFlow(): Promise<void> {
  const token = async (user: string): Promise<string> => (await (await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password: PASSWORD }) })).json() as { access_token: string }).access_token
  const api = async <T = unknown,>(user: string, path: string, body?: Record<string, unknown>): Promise<T> => {
    const res = await fetch(`${APP}/api${path}`, { method: body ? 'POST' : 'GET',
      // Content-Type only with a body: Fastify answers 400 to an empty JSON body (a bare DELETE).
      headers: { Authorization: `Bearer ${await token(user)}`, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
    if (!res.ok) throw new Error(`${res.status} ${path}`)
    return res.json() as Promise<T>
  }
  const title = `Mua bản quyền phần mềm thiết kế (giao diện ${Date.now()})`
  const def = (await api<{ id: string; key: string }[]>('nv.mkt', '/processes')).find((p) => p.key === 'mua-sam')!
  await api('nv.mkt', '/requests', { processId: def.id, values: { title, loaiChi: 'phan-mem', soTien: 45_000_000, mstNcc: '9900100001', note: 'Gia hạn 12 tháng' } })
  let task: { id: string; title: string } | null = null
  for (let i = 0; i < 60 && !task; i++) {
    task = (await api<{ id: string; title: string }[]>('tp.mkt', '/tasks')).find((t) => t.title === title) ?? null
    if (!task) await new Promise((r) => setTimeout(r, 3000))
  }
  check('impact: the staged request reaches the head of Marketing', Boolean(task))
  if (!task) return
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'tp.mkt')
      await page.evaluate((h) => { location.hash = h }, `#/viec/${encodeURIComponent(task.id)}`)
      await settle(page)
      const panel = page.getByRole('region', { name: 'Tác động nếu duyệt' })
      await panel.waitFor({ timeout: 30_000 })
      await page.waitForFunction(() => !document.body.innerText.includes('Đang tính tác động…'), null, { timeout: 30_000 })
      const text = await panel.innerText()
      check(`impact ${width}: the panel says Cao`, /\bCao\b/.test(text), text.slice(0, 120))
      check(`impact ${width}: the shared phone is masked`, text.includes('(…456)') && !/0908 ?123 ?456/.test(text))
      const graph = panel.locator('svg')
      check(`impact ${width}: the graph shows on a wide screen and folds on a phone`, (await graph.isVisible()) === (width === 1440))
      if (width === 390) {
        await panel.getByRole('button', { name: 'Xem đồ thị' }).click()
        check('impact 390: "Xem đồ thị" opens the graph', await graph.isVisible())
      }
      await panel.getByRole('button', { name: /số điện thoại/ }).click()
      check(`impact ${width}: a factor shows its evidence`, /Căn cứ: Hồ sơ này ›/.test(await panel.innerText()))
      check(`impact ${width}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
      await checkAxe(page, `impact ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/impact-${width}.png`, fullPage: true })
    } catch (e) {
      check(`impact ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`impact ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
  const rejected = await api('tp.mkt', `/tasks/${encodeURIComponent(task.id)}`, { values: { decision: 'tu-choi', comment: 'e2e-ui: kiểm tra tác động' } }).then(() => true, () => false)
  check('impact: the request is rejected so no budget is used', rejected)
}

// Spec 9: the head of Marketing asks from an example, reads the answer card, opens its first chip and sees the facts, at 1440 and 390 px with axe.
async function hoiDapFlow(): Promise<void> {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'tp.mkt')
      await page.evaluate(() => { location.hash = '#/hoi-dap' })
      await settle(page)
      await page.getByRole('button', { name: /Năm nay đơn vị mình đã chi/ }).click()
      await page.getByRole('button', { name: 'Hỏi', exact: true }).click()
      const card = page.getByRole('region', { name: 'Câu trả lời' })
      await card.waitFor({ timeout: 90_000 })
      check(`hoi-dap ${width}: the answer card has text`, (await card.innerText()).trim().length > 20)
      await card.getByRole('button', { name: /^(Đề nghị|Ngân sách|Nhà cung cấp|Đơn vị|Loại chi|Quy trình|Tổng hợp): / }).first().click()
      const dialog = page.getByRole('dialog')
      await dialog.waitFor({ timeout: 30_000 })
      check(`hoi-dap ${width}: the dialog shows facts`, (await dialog.locator('dt').count()) > 0)
      check(`hoi-dap ${width}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
      await checkAxe(page, `hoi-dap ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hoi-dap-${width}.png`, fullPage: true })
    } catch (e) {
      check(`hoi-dap ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`hoi-dap ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 7: the director opens the "Nguồn" dialog of the first overview card; it shows the card's own number. 1440 and 390 px with axe.
async function nguonGocFlow(): Promise<void> {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'giamdoc')
      await page.evaluate(() => { location.hash = '#/tong-quan' })
      await settle(page)
      const button = page.getByRole('button', { name: /^Nguồn của / }).first()
      await button.waitFor({ timeout: 30_000 })
      const card = button.locator('xpath=ancestor::article[1]')
      const label = (await card.locator('p').first().innerText()).trim()
      const value = (await card.locator('p').nth(1).innerText()).trim()
      check(`nguon-goc ${width}: the button is named after the card`, (await button.getAttribute('aria-label')) === `Nguồn của ${label}`)
      await button.click()
      const dialog = page.getByRole('dialog')
      await dialog.waitFor({ timeout: 30_000 })
      await page.waitForFunction(() => !/Đang tải…/.test((document.querySelector('dialog, [role=dialog]') as HTMLElement | null)?.innerText ?? ''), null, { timeout: 30_000 }).catch(() => {})
      check(`nguon-goc ${width}: the dialog shows the card's number`, (await dialog.innerText()).split('\n').map((l) => l.trim()).includes(value), value)
      check(`nguon-goc ${width}: the dialog names its sources`, (await dialog.innerText()).includes('Lấy từ'))
      check(`nguon-goc ${width}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
      await checkAxe(page, `nguon-goc ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/nguon-goc-${width}.png`, fullPage: true })
      check(`nguon-goc ${width}: focus lands on Đóng`, (await page.evaluate(() => document.activeElement?.textContent?.trim())) === 'Đóng')
      const box = await dialog.boundingBox()
      check(`nguon-goc ${width}: the dialog fits the viewport`, box!.y >= 0 && box!.y + box!.height <= 900, JSON.stringify(box))
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'detached', timeout: 5_000 })
      check(`nguon-goc ${width}: Esc closes and focus returns to the opener`, await button.evaluate((b) => b === document.activeElement))
    } catch (e) {
      check(`nguon-goc ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`nguon-goc ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 3: the director reads the sealed decisions (list, then one record with its three checks) and the organization as of a
// date 150 days back, at 1440 and 390 px with axe. Needs a sealed decision, which scripts/e2e-doanh-nghiep.sh leaves behind.
async function hopDenFlow(): Promise<void> {
  const back = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(Date.now() - 150 * 86_400_000))
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    try {
      await signIn(page, 'giamdoc')
      await page.evaluate(() => { location.hash = '#/hop-den' })
      await settle(page)
      // UiTable renders a hidden desktop table and a phone list; take the links the viewer can see.
      const link = page.locator('a[href^="#/hop-den/"]:visible').first()
      await link.waitFor({ timeout: 30_000 })
      check(`hop-den ${width}: the list has a sealed decision`, (await page.locator('a[href^="#/hop-den/"]:visible').count()) > 0)
      check(`hop-den ${width}: list no sideways scroll`, await noSideways())
      await checkAxe(page, `hop-den ${width} list`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hop-den-list-${width}.png`, fullPage: true })
      await link.click()
      await page.getByText('Kiểm tra với sổ ghi').waitFor({ timeout: 30_000 })
      const text = await page.locator('main').innerText()
      for (const line of ['Nội dung khớp mã băm', 'Khớp sổ ghi', 'Chuỗi sổ ghi nguyên vẹn']) check(`hop-den ${width}: the record shows "${line}"`, text.includes(line))
      check(`hop-den ${width}: every check passes`, !text.includes('Không đạt'))
      check(`hop-den ${width}: the record names its graph version`, /Đồ thị phiên bản \d+/.test(text))
      check(`hop-den ${width}: record no sideways scroll`, await noSideways())
      await checkAxe(page, `hop-den ${width} record`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hop-den-record-${width}.png`, fullPage: true })

      await page.evaluate(() => { location.hash = '#/theo-ngay' })
      await settle(page)
      const date = page.locator('input[type=date]')
      await date.waitFor({ timeout: 30_000 })
      await date.fill(back)
      await page.getByText('Tại ngày', { exact: false }).first().waitFor({ timeout: 30_000 })
      await page.waitForFunction(() => /Marketing/.test((document.querySelector('main') as HTMLElement | null)?.innerText ?? ''), null, { timeout: 30_000 })
      const org = await page.locator('main').innerText()
      check(`hop-den ${width}: theo-ngay shows Marketing and "Hôm nay"`, org.includes('Marketing') && org.includes('Hôm nay'))
      check(`hop-den ${width}: theo-ngay shows no undefined or NaN`, !/undefined|NaN/.test(org))
      check(`hop-den ${width}: theo-ngay no sideways scroll`, await noSideways())
      await checkAxe(page, `hop-den ${width} theo-ngay`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/theo-ngay-${width}.png`, fullPage: true })
    } catch (e) {
      check(`hop-den ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`hop-den ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
  // The requester's tracking page says the head's approval was sealed, beside that step, without the body.
  const grant = new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: 'giamdoc', password: PASSWORD })
  const { access_token: token } = await (await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST', body: grant })).json() as { access_token: string }
  const { items = [] } = await (await fetch(`${APP}/api/hop-den`, { headers: { authorization: `Bearer ${token}` } })).json() as { items?: { decision?: string; by?: { username?: string }; processInstanceId?: string }[] }
  const sealedPid = items.find((x) => x.decision === 'duyet' && x.by?.username === 'tp.kho')?.processInstanceId
  check('hop-den: a sealed approval by the head of Kho is listed', Boolean(sealedPid))
  if (!sealedPid) return
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'nv.kho')
      await page.evaluate((id) => { location.hash = `#/de-nghi/${id}` }, sealedPid)
      await settle(page)
      // The sender is told of a seal only when it does not match; whoever audits decisions reads them all.
      await page.getByText('Trưởng phòng duyệt').first().waitFor({ timeout: 30_000 })
      const text = await page.locator('main').innerText()
      check(`hop-den ${width}: the page of the request names the step and warns of no seal`, !/Niêm phong không khớp/.test(text) && await page.getByRole('list', { name: 'Niêm phong quyết định' }).count() === 0)
      check(`hop-den ${width}: tracking no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      await checkAxe(page, `hop-den ${width} tracking`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hop-den-track-${width}.png`, fullPage: true })
    } catch (e) {
      check(`hop-den ${width}: the tracking flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`hop-den ${width}: tracking no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 5: the process administrator's lessons page (and, while the proposal is still open, its rule dialog, closed without
// deploying) and the requester's warning on the form once a category is chosen, at 1440 and 390 px with axe.
async function baiHocFlow(): Promise<void> {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    try {
      await signIn(page, 'qt.quytrinh')
      await page.evaluate(() => { location.hash = '#/bai-hoc' })
      await settle(page)
      // Below 760 px the table is hidden and the rows are stacked blocks: wait for the visible copy.
      await page.getByText('Thiếu báo giá').filter({ visible: true }).first().waitFor({ timeout: 30_000 })
      const text = await page.evaluate(() => document.body.innerText)
      check(`bai-hoc ${width}: the page lists "Thiếu báo giá" and the equipment lesson`, text.includes('Thiếu báo giá') && text.includes('Thiết bị trên 20 triệu'))
      check(`bai-hoc ${width}: no undefined or NaN`, !/undefined|NaN/.test(text))
      check(`bai-hoc ${width}: no sideways scroll`, await noSideways())
      await checkAxe(page, `bai-hoc ${width} list`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/bai-hoc-${width}.png`, fullPage: true })
      // The planted lesson's own row (a table row, or a stacked block below 760 px): repeated e2e runs plant a second
      // lesson with a proposal ("e2e: kiểm tra tác động"), so the first button on the page may not be this one.
      const open = page.locator('tr:visible, li:visible').filter({ hasText: 'Thiết bị trên 20 triệu' })
        .getByRole('button', { name: 'Đưa vào luật' })
      if (await open.count()) {
        await open.click()
        const dialog = page.getByRole('dialog')
        await dialog.waitFor({ timeout: 10_000 })
        const words = await dialog.innerText()
        check(`bai-hoc ${width}: the dialog reads the rule aloud`, words.includes('Thiết bị') && words.includes('21.000.000'), words.slice(0, 120))
        check(`bai-hoc ${width}: the dialog deploys only after a check`, await page.getByRole('button', { name: 'Triển khai phiên bản mới' }).isDisabled())
        const box = await dialog.boundingBox()
        check(`bai-hoc ${width}: the dialog fits the viewport`, box!.y >= 0 && box!.y + box!.height <= 900, JSON.stringify(box))
        await checkAxe(page, `bai-hoc ${width} dialog`)
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/bai-hoc-dialog-${width}.png` })
        await dialog.getByRole('button', { name: 'Kiểm tra' }).click()
        // The canvas check may answer warnings only (then they are listed instead of "Không có vấn đề nào"): the deploy
        // button turning enabled is the sign of a check without errors.
        const enabled = await page.waitForFunction(() => [...document.querySelectorAll('[role=dialog] button')]
          .some((b) => b.textContent!.includes('Triển khai phiên bản mới') && !(b as HTMLButtonElement).disabled), null, { timeout: 30_000 }).then(() => true, () => false)
        check(`bai-hoc ${width}: after a check without errors the deploy is enabled`, enabled, (await dialog.innerText()).slice(-300))
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/bai-hoc-dialog-checked-${width}.png` })
        if (width === 390) {
          // The last width deploys, so the 1440 run still finds the button on a fresh stack.
          await page.getByRole('button', { name: 'Triển khai phiên bản mới' }).click()
          await dialog.waitFor({ state: 'detached', timeout: 60_000 })
          await page.getByText('có luật mới').filter({ visible: true }).first().waitFor({ timeout: 10_000 })
          const after = await page.evaluate(() => document.body.innerText)
          check('bai-hoc 390: the deploy announces the new version and the lesson shows it applied', /Đã triển khai phiên bản \d+ có luật mới/.test(after) && /Đã thành luật \(phiên bản \d+\)/.test(after))
          await checkAxe(page, 'bai-hoc 390 deployed')
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/bai-hoc-deployed-390.png`, fullPage: true })
        } else {
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'detached', timeout: 5_000 })
        }
      } else {
        console.log(`note bai-hoc ${width}: no "Đưa vào luật" button (the rule is already applied), dialog not exercised`)
      }
    } catch (e) {
      check(`bai-hoc ${width}: the admin flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`bai-hoc ${width}: admin no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'nv.mkt')
      await page.evaluate(() => { location.hash = '#/quy-trinh/mua-sam' })
      await settle(page)
      await page.locator('#f-loaiChi').selectOption('thiet-bi')
      const warning = page.getByText('Hay bị trả lại vì').first()
      await warning.waitFor({ timeout: 15_000 })
      const text = await page.evaluate(() => document.body.innerText)
      check(`bai-hoc ${width}: the form warns of the equipment lesson`, text.includes('Thiết bị trên 20 triệu'))
      check(`bai-hoc ${width}: the warning shows no request code`, !/SC-0\d{3}/.test(text.slice(text.indexOf('Hay bị trả lại vì'), text.indexOf('Hay bị trả lại vì') + 600)))
      check(`bai-hoc ${width}: form no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      await checkAxe(page, `bai-hoc ${width} form`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/bai-hoc-form-${width}.png`, fullPage: true })
    } catch (e) {
      check(`bai-hoc ${width}: the form flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`bai-hoc ${width}: form no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 2: the integration map for the system administrator (the drawing, the tables, the registration list) and a vendor
// match for the head of Kho, at 1440 and 390 px with axe. Kho's assets are registered through the API first and
// unregistered at the end, so the run leaves the graph as it found it.
async function lienThongFlow(): Promise<void> {
  const token = async (user: string): Promise<string> => (await (await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password: PASSWORD }) })).json() as { access_token: string }).access_token
  const api = async <T = unknown,>(user: string, path: string, body?: Record<string, unknown> | null, method = body ? 'POST' : 'GET'): Promise<T> => {
    const res = await fetch(`${APP}/api${path}`, { method,
      // Content-Type only with a body: Fastify answers 400 to an empty JSON body (a bare DELETE).
      headers: { Authorization: `Bearer ${await token(user)}`, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
    if (!res.ok) throw new Error(`${res.status} ${path}`)
    return res.json() as Promise<T>
  }
  // A task appears once a sync has proposed it: sync, then look again.
  const waitTask = async (user: string, title: string): Promise<{ id: string; title: string } | null> => {
    for (let i = 0; i < 40; i++) {
      const found = (await api<{ id: string; title: string }[]>(user, '/tasks')).find((t) => t.title === title)
      if (found) return found
      await api('qt.hethong', '/admin/ekg/sync', {}).catch(() => {})
      await new Promise((r) => setTimeout(r, 3000))
    }
    return null
  }
  const KHO = '/admin/lien-thong/nguon/kho_tai_san'
  await api('qt.hethong', KHO, null, 'DELETE').catch(() => {})
  await api('qt.hethong', '/admin/ekg/sync', {})
  try {
    await api('qt.hethong', '/admin/lien-thong/nguon', { view: 'kho_tai_san', thuc_the: 'Asset', khoa: 'ma_ts', goc: [], don_vi: 'kho',
      khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName', ngay_mua: 'Asset.purchasedAt', het_bao_hanh: 'Asset.expiresAt' } })
    const source = await waitTask('tp.kho', 'Xác nhận nguồn dữ liệu: Tài sản (Kho vận)')
    check('lien-thong: the head of Kho gets the source confirmation', Boolean(source))
    if (!source) return
    await api('tp.kho', `/tasks/${encodeURIComponent(source.id)}`, { values: { decision: 'duyet' } })
    const match = await waitTask('tp.kho', 'Xác nhận nhà cung cấp: “An Phat” (Kho vận)')
    check('lien-thong: a vendor match reaches the head of Kho', Boolean(match))
    // The drawing hides below md (BanDoMap.vue); the map table holds the same blocks at every width (at 1440 it sits behind "Bảng").
    const visits: [string, string, string, RegExp][] = [['qt.hethong', '#/lien-thong', 'Bản đồ liên thông', /Kho vận/]]
    if (match) visits.push(['tp.kho', `#/viec/${encodeURIComponent(match.id)}`, 'Nhà cung cấp có thể là', /An Phát/])
    for (const width of [1440, 390]) {
      for (const [user, hash, region, expected] of visits) {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
        const page = await ctx.newPage()
        const errors: string[] = []
        page.on('pageerror', (e) => errors.push(e.message))
        const name = `lien-thong ${user} ${width}`
        try {
          await signIn(page, user)
          await page.evaluate((h) => { location.hash = h }, hash)
          await settle(page)
          const panel = page.getByRole('region', { name: region })
          await panel.waitFor({ timeout: 30_000 })
          await page.waitForFunction(() => !document.body.innerText.includes('Đang tải nội dung cần xác nhận…'), null, { timeout: 30_000 })
          if (user === 'qt.hethong') {
            // Tab "Tình hình": the drawing is the default on a wide screen; SVG text is not reliable in innerText, so read the table.
            check(`${name}: the drawing shows on a wide screen and hides on a phone`,
              (await page.getByRole('img', { name: /^Bản đồ liên thông/ }).isVisible()) === (width === 1440))
            if (width === 1440) await panel.getByRole('button', { name: 'Bảng', exact: true }).click()
            const text = await panel.innerText()
            check(`${name}: the content shows`, expected.test(text), text.slice(0, 120))
            check(`${name} tình hình: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
            await checkAxe(page, `${name} tình hình`)
            if (SHOTS) await page.screenshot({ path: `${SHOTS}/lien-thong-${user}-${width}-tinh-hinh.png`, fullPage: true })
            // Tab "Cấu hình nguồn" (administrator only): the flat list names Kho's source.
            await page.getByRole('tab', { name: 'Cấu hình nguồn' }).click()
            const nguon = page.getByRole('region', { name: 'Nguồn dữ liệu' })
            await nguon.waitFor({ timeout: 30_000 })
            // The panel fades in when its tab opens: let that finish so axe measures the settled colours.
            await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
            check(`${name}: Kho's source is listed`, /Kho vận/.test(await nguon.innerText()))
          } else {
            const text = await panel.innerText()
            check(`${name}: the content shows`, expected.test(text), text.slice(0, 120))
          }
          check(`${name}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
          await checkAxe(page, name)
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/lien-thong-${user}-${width}.png`, fullPage: true })
        } catch (e) {
          check(`${name}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
        }
        check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
        await ctx.close()
      }
    }
  } finally {
    check('lien-thong: Kho\'s source is unregistered again', await api('qt.hethong', KHO, null, 'DELETE').then(() => true, () => false))
    await api('qt.hethong', '/admin/ekg/sync', {}).catch(() => {})
  }
}

// The administrator's part of spec 4: the comparison with version 1, then the proposals for Điều 1 (unenforced in the seed): one is
// confirmed and one refused through the page. Every touched link goes back to its row as read before the clicks, by SQL on the stack's
// database (the route refuses "de-xuat" and a proposal never overwrites a decided link), so a re-run finds the same proposals.
async function quyCheAdmin(page: PwPage, name: string, width: number): Promise<void> {
  await page.getByRole('button', { name: 'So sánh với bản trước' }).click()
  await page.getByText('phiên bản 1 sang 2').first().waitFor({ timeout: 30_000 })
  await settle(page)
  const cmp = await page.locator('main').innerText()
  check(`${name}: the comparison shows Điều 4 changed and Điều 7 added`, cmp.includes('Điều 4 đã đổi') && cmp.includes('Điều 7 thêm mới'))
  check(`${name}: Điều 4's change names Mua sắm`, /Điều 4 đã đổi → [^\n]*mua sắm/i.test(cmp))
  check(`${name} comparison: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
  await checkAxe(page, `${name} comparison`)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/quy-che-so-sanh-${width}.png`, fullPage: true })
  await page.getByRole('button', { name: 'Xem quy chế' }).click()
  await page.getByText('Điều 4. Thẩm quyền phê duyệt').first().waitFor({ timeout: 30_000 })

  const links = page.locator('[aria-label="Liên kết của Điều 1"]')
  const confirmBtn = page.getByRole('button', { name: /^Xác nhận liên kết Điều 1 với / })
  await page.getByRole('button', { name: 'Đề xuất liên kết cho Điều 1' }).click()
  await page.waitForFunction(() => !/Đang đề xuất…|Đang tải…/.test(document.body.innerText), null, { timeout: 90_000 })
  await settle(page)
  const shown = await links.locator('li').count()
  if (!shown) { console.log(`note quy-che ${width}: no proposal for Điều 1, the proposal flow was not exercised`); return }
  check(`${name}: Điều 1 lists proposals to confirm`, (await confirmBtn.count()) > 0 && (await links.innerText()).includes('Đề xuất'))
  await checkAxe(page, `${name} proposals`)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/quy-che-de-xuat-${width}.png`, fullPage: true })
  const psql = (q: string): string => execSync('docker compose exec -T postgres psql -U postgres -Atc "$Q"', { env: { ...process.env, Q: q }, cwd: new URL('..', import.meta.url).pathname }).toString().trim()
  const lit = (v: unknown): string => v == null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`
  const rowsQ = `SELECT coalesce(json_agg(json_build_object('ma', ma, 'ref', ref, 'loai', loai, 'quy_trinh', quy_trinh, 'dich', dich, 'trang_thai', trang_thai, 'nguon', nguon, 'ly_do', ly_do, 'nguoi', nguoi) ORDER BY loai, quy_trinh, dich), '[]') FROM api.quy_che_lien_ket WHERE ma = 'quy-che-chi-tieu' AND ref = 'Điều 1'`
  type QuyCheLink = { ma: string; ref: string; loai: string; quy_trinh: string; dich: string; trang_thai: string | null; nguon: string | null; ly_do: string | null; nguoi: string | null }
  const all = JSON.parse(psql(rowsQ)) as QuyCheLink[]
  try {
    const nhanOf = async (btn: PwLocator): Promise<string> => (await btn.getAttribute('aria-label'))!.replace(/^Xác nhận liên kết Điều 1 với /, '')
    const first = await nhanOf(confirmBtn.first())
    await confirmBtn.first().click()
    await settle(page)
    const row = links.locator('li', { hasText: first })
    await row.getByText('Đã xác nhận').waitFor({ timeout: 30_000 })
    check(`${name}: a confirmed proposal shows "Đã xác nhận"`, true)
    if (await confirmBtn.count()) {
      const second = await nhanOf(confirmBtn.first())
      await page.getByRole('button', { name: `Từ chối liên kết Điều 1 với ${second}` }).click()
      await settle(page)
      await page.waitForFunction(([sel, t]) => !(document.querySelector(sel) as HTMLElement | null)?.innerText.includes(t), ['[aria-label="Liên kết của Điều 1"]', second] as [string, string], { timeout: 30_000 })
      check(`${name}: a refused proposal leaves the list`, true)
    } else console.log(`note quy-che ${width}: only one proposal for Điều 1, refusal not exercised`)
    check(`${name} after confirm and refuse: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
    await checkAxe(page, `${name} after confirm and refuse`)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/quy-che-xac-nhan-${width}.png`, fullPage: true })
  } finally {
    for (const l of all) {
      psql(`UPDATE api.quy_che_lien_ket SET trang_thai = ${lit(l.trang_thai)}, nguon = ${lit(l.nguon)}, ly_do = ${lit(l.ly_do)}, nguoi = ${lit(l.nguoi)} `
        + `WHERE ma = ${lit(l.ma)} AND ref = ${lit(l.ref)} AND loai = ${lit(l.loai)} AND quy_trinh = ${lit(l.quy_trinh)} AND dich = ${lit(l.dich)}`)
    }
    // The confirm's sync drew Điều 1's enforcedBy edge; a fresh sync reads the restored rows and takes it back out of the graph.
    const tk = (await (await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST',
      body: new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: 'qt.hethong', password: PASSWORD }) })).json() as { access_token: string }).access_token
    check(`${name}: the graph is synced after the restore`, (await fetch(`${APP}/api/admin/ekg/sync`, { method: 'POST',
      headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: '{}' })).ok)
    const after = psql(rowsQ)
    check(`${name}: the Điều 1 links are back as they were`, JSON.stringify(JSON.parse(after)) === JSON.stringify(all), after.slice(0, 200))
  }
}

// Spec 4: the regulations page on the enterprise stack (ONLY=quy-che): the administrator opens the seeded regulation at 1440 and
// 390 px with axe; the director reads the list but is offered no way to register one. Read-only: the API script registers v2.
async function quyCheFlow(): Promise<void> {
  const TEN = 'Quy chế chi tiêu nội bộ'
  for (const [user, width] of [['qt.quytrinh', 1440], ['qt.quytrinh', 390], ['giamdoc', 1440]] as [string, number][]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const name = `quy-che ${user} ${width}`
    try {
      await signIn(page, user)
      await page.evaluate(() => { location.hash = '#/quy-che' })
      await settle(page)
      // The list is ordered by code, so the seeded regulation comes first even if an earlier broken run left a namesake.
      const open = page.getByRole('button', { name: `Mở ${TEN}` }).first()
      await open.waitFor({ timeout: 30_000 })
      check(`${name}: the seeded regulation is listed`, true)
      check(`${name}: the register button shows for the administrator only`, (await page.getByRole('button', { name: 'Đăng quy chế' }).count()) === (user === 'qt.quytrinh' ? 1 : 0))
      await checkAxe(page, `${name} list`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/quy-che-list-${user}-${width}.png`, fullPage: true })
      await open.click()
      await page.getByText('Điều 4. Thẩm quyền phê duyệt').first().waitFor({ timeout: 30_000 })
      await settle(page)
      const text = await page.locator('main').innerText()
      check(`${name}: the unenforced Điều are listed`, text.includes('Chưa có luật thực thi') && text.includes('Điều 5'))
      check(`${name}: no undefined/NaN on screen`, !/\b(undefined|NaN|\[object Object\])\b/.test(text))
      check(`${name}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
      await checkAxe(page, `${name} regulation`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/quy-che-${user}-${width}.png`, fullPage: true })
      if (user === 'qt.quytrinh') await quyCheAdmin(page, name, width)
    } catch (e) {
      check(`${name}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}



// Spec 6: the change-impact page on the enterprise stack (ONLY=thay-doi, after scripts/e2e-doanh-nghiep.sh has deployed a second
// version of Mua sắm): the administrator compares two versions and reads the actual paths of version 1 at 1440 and 390 px with axe.
// At 390 px UiTable draws a hidden desktop table before the phone list, so every wait is on the visible copy. Read-only.
async function thayDoiFlow(): Promise<void> {
  for (const [user, width] of [['qt.quytrinh', 1440], ['qt.quytrinh', 390], ['giamdoc', 1440]] as [string, number][]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const name = `thay-doi ${user} ${width}`
    try {
      await signIn(page, user)
      await page.evaluate(() => { location.hash = '#/thay-doi?quyTrinh=mua-sam' })
      await settle(page)
      const go = page.getByRole('button', { name: 'Xem tác động' })
      await go.waitFor({ timeout: 30_000 })
      check(`${name}: the page opens with the form`, true)
      await checkAxe(page, `${name} form`)
      await go.click()
      await page.getByText(/phiên bản \d+ so với/).filter({ visible: true }).first().waitFor({ timeout: 30_000 }) // only the result shows it
      await settle(page)
      let text = await page.locator('main').innerText()
      check(`${name}: the four panels are shown`, ['Bước', 'Luật', 'Quy chế', 'Đang chạy'].every((h) => text.includes(h)))
      check(`${name}: no undefined/NaN on screen`, !/\b(undefined|NaN|\[object Object\])\b/.test(text))
      await checkAxe(page, `${name} impact`)
      await page.getByRole('button', { name: 'Xem đường đi' }).filter({ visible: true }).first().click()
      await page.getByText('Theo thiết kế').or(page.getByText('Ngoài thiết kế')).filter({ visible: true }).first().waitFor({ timeout: 30_000 })
      await settle(page)
      text = await page.locator('main').innerText()
      check(`${name}: the actual paths are shown`, text.includes('Đường đi thực tế') && !/\b(undefined|NaN|\[object Object\])\b/.test(text))
      check(`${name}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)))
      await checkAxe(page, `${name} paths`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/thay-doi-${user}-${width}.png`, fullPage: true })
    } catch (e) {
      check(`${name}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`${name}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 10: the digital twin explorer (ONLY=ban-sao). The skeleton loads, a search finds Marketing, selecting it opens the panel, and
// the list view shows the same rows; at 390 px the list is the only view. Waits on visible elements (the graph is hidden on a phone).
async function banSaoFlow(): Promise<void> {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    const noSideways = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    try {
      await signIn(page, 'giamdoc')
      await page.evaluate(() => { location.hash = '#/ban-sao' })
      await settle(page)
      await page.getByRole('button', { name: 'Tải JSON-LD' }).waitFor({ timeout: 30_000 })
      await page.getByRole('searchbox', { name: 'Tìm một mục' }).fill('marketing')
      const hit = page.getByRole('list', { name: 'Kết quả tìm' }).getByRole('button', { name: /^Phòng Marketing/ }).filter({ visible: true }).first()
      await hit.waitFor({ timeout: 30_000 })
      check(`ban-sao ${width}: search finds Marketing`, /Marketing/.test(await hit.innerText()))
      await hit.click()
      const more = page.getByRole('button', { name: 'Thêm các mục liên quan vào hình' })
      await more.waitFor({ timeout: 30_000 })
      check(`ban-sao ${width}: the panel opens with its links`, await more.isVisible())
      if (width >= 768) {
        await page.getByRole('button', { name: 'Xem dạng danh sách' }).click()
      }
      const row = page.getByRole('button', { name: 'Phòng Marketing', exact: true }).filter({ visible: true })
      await row.first().waitFor({ timeout: 30_000 })
      check(`ban-sao ${width}: the list view shows the unit`, (await row.count()) > 0)
      const text = await page.locator('main').innerText()
      check(`ban-sao ${width}: no undefined or NaN`, !/undefined|NaN/.test(text))
      check(`ban-sao ${width}: no sideways scroll`, await noSideways())
      await checkAxe(page, `ban-sao ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/ban-sao-${width}.png`, fullPage: true })
    } catch (e) {
      check(`ban-sao ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`ban-sao ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

// Spec 10: the live showcase (ONLY=trinh-dien). The status chip reaches "Trực tiếp" once the stream said hello.
async function trinhDienFlow(): Promise<void> {
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'vi-VN' })
    const page = await ctx.newPage()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    try {
      await signIn(page, 'giamdoc')
      await page.evaluate(() => { location.hash = '#/trinh-dien' })
      await settle(page)
      await page.getByRole('status').filter({ hasText: 'Trực tiếp', visible: true }).first().waitFor({ timeout: 30_000 })
      check(`trinh-dien ${width}: the status says Trực tiếp`, true)
      check(`trinh-dien ${width}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      await checkAxe(page, `trinh-dien ${width}`)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/trinh-dien-${width}.png` })
    } catch (e) {
      check(`trinh-dien ${width}: the flow completes`, false, `${(e as Error).message.split('\n')[0]} at ${page.url().slice(0, 80)}`)
    }
    check(`trinh-dien ${width}: no page errors`, errors.length === 0, errors.slice(0, 2).join(' | '))
    await ctx.close()
  }
}

if (!ONLY) await designAndRun()
if (ONLY?.includes('users')) await usersFlow()
if (ONLY?.includes('org')) await orgFlow()
if (ONLY?.includes('impact')) await impactFlow()
if (ONLY?.includes('lien-thong')) await lienThongFlow()
if (ONLY?.includes('hoi-dap')) await hoiDapFlow()
if (ONLY?.includes('nguon-goc')) await nguonGocFlow()
if (ONLY?.includes('hop-den')) await hopDenFlow()
if (ONLY?.includes('quy-che')) await quyCheFlow()
if (ONLY?.includes('bai-hoc')) await baiHocFlow()
if (ONLY?.includes('thay-doi')) await thayDoiFlow()
if (ONLY?.includes('ban-sao')) await banSaoFlow()
if (ONLY?.includes('trinh-dien')) await trinhDienFlow()
await browser.close()
console.log(`axe summary: critical=${axeCounts.critical}, serious=${axeCounts.serious}, moderate=${axeCounts.moderate}, minor=${axeCounts.minor}`)
console.log(failed ? `${failed} FAIL` : 'All UI checks passed')
process.exit(failed ? 1 : 0)
