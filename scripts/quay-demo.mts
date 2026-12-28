#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Records Act 1 of docs/DEMO_SCRIPT.md on the running stack (submit → approve → decision black box) as the README animation.
// Usage: PLAYWRIGHT_DIR=<dir with playwright> node scripts/quay-demo.mts → docs/design/demo-luong-duyet.webp
// Each run files a real request: run ./scripts/reset-demo.sh --yes afterwards.
import { createRequire } from 'node:module'
import { execSync, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Playwright is not a project dependency, so there are no types to import.
type Any = any
let chromium: Any
for (const base of [import.meta.url, () => `${execSync('npm root -g').toString().trim()}/`, ...(process.env.PLAYWRIGHT_DIR ? [`${process.env.PLAYWRIGHT_DIR}/`] : [])]) {
  try {
    ;({ chromium } = createRequire(typeof base === 'function' ? base() : base)('playwright'))
    break
  } catch { /* try the next location */ }
}
if (!chromium) {
  console.error('Cần Playwright (npm i -g playwright, hoặc đặt PLAYWRIGHT_DIR là thư mục dự án có playwright).')
  process.exit(2)
}

const APP = process.env.PLACETFLOW_URL ?? 'http://localhost:9080'
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')
  .map((l) => l.match(/^([A-Z_]+)=(.*)$/)).filter((m): m is RegExpMatchArray => !!m).map(([, k, v]) => [k, v.replace(/^"|"$/g, '')]))
const PASSWORD = process.env.DEMO_PASSWORD ?? env.DEMO_USER_PASSWORD
const OUT = new URL('../docs/design/demo-luong-duyet.webp', import.meta.url).pathname
const VIEW = { width: 1280, height: 800 }
const work = mkdtempSync(join(tmpdir(), 'quay-demo-'))
const TITLE = 'Mua máy in màu cho phòng Marketing'
const SPEED = 1.6 // played faster than recorded, so the loop stays short while typing still reads naturally
const QUALITY = 55

// Playwright's video has no mouse pointer: draw one, with a ripple on each click.
function fakeCursor(): void {
  const put = (): void => {
    if (document.getElementById('demo-cursor')) return
    const c = document.createElement('div')
    c.id = 'demo-cursor'
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.6L4 20z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none', transform: 'translate(640px, 400px)' })
    document.body.appendChild(c)
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)` }, true)
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div')
      Object.assign(r.style, { position: 'fixed', left: `${e.clientX - 18}px`, top: `${e.clientY - 18}px`, width: '36px', height: '36px', borderRadius: '50%',
        background: 'rgba(37,99,235,.35)', border: '2px solid rgba(37,99,235,.8)', zIndex: '2147483646', pointerEvents: 'none', transition: 'transform .45s, opacity .45s' })
      document.body.appendChild(r)
      requestAnimationFrame(() => { r.style.transform = 'scale(1.8)'; r.style.opacity = '0' })
      setTimeout(() => r.remove(), 500)
    }, true)
  }
  if (document.body) put(); else addEventListener('DOMContentLoaded', put)
  window.print = () => {} // the print dialog would stall a headless page; the scene shows print media instead
}

const pause = (page: Any, ms: number): Promise<void> => page.waitForTimeout(ms)
async function settle(page: Any): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
  await page.waitForFunction(() => !/Đang tải…|Đang mở…|Đang đo…/.test(document.body.innerText), null, { timeout: 20_000 }).catch(() => {})
}
// Glide the pointer to the element, then click, so the viewer can follow.
async function click(page: Any, loc: Any, wait = 600): Promise<void> {
  // Centre it first: at the bottom edge the floating assistant button covers the form's buttons.
  await loc.evaluate((el: Element) => el.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  // Smooth scrolling takes a moment: wait until the box stops moving. The first line box, not the bounding box:
  // the centre of a link that wraps can fall in the empty space beside its second line.
  const box = (): Promise<{ x: number; y: number; width: number; height: number } | null> =>
    loc.evaluate((el: Element) => { const r = el.getClientRects()[0]; return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null })
  let b = await box()
  for (let i = 0, still = 0; i < 40 && still < 3; i++) {
    await pause(page, 100)
    const now = await box()
    still = b && now && Math.abs(now.y - b.y) < 1 ? still + 1 : 0
    b = now
  }
  if (!b) throw new Error('không thấy phần tử để bấm')
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 18 })
  await pause(page, 180)
  await page.mouse.down(); await page.mouse.up()
  await pause(page, wait)
}
async function type(page: Any, loc: Any, text: string): Promise<void> {
  await click(page, loc, 150)
  await page.keyboard.type(text, { delay: 35 })
  await pause(page, 250)
}

async function signedIn(browser: Any, user: string): Promise<Any> {
  const ctx = await browser.newContext({ viewport: VIEW })
  const page = await ctx.newPage()
  await page.goto(`${APP}/`)
  await page.click('.top__login', { timeout: 30_000 })
  await page.fill('#username', user)
  await page.fill('#password', PASSWORD)
  await page.click('#kc-login')
  await page.waitForURL((url: URL) => url.origin === new URL(APP).origin, { timeout: 30_000 })
  await page.waitForSelector('h1', { timeout: 30_000 })
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

// One recorded scene: signs in off camera, then films only what fn does.
type Clip = { path: string; start: number }
async function scene(browser: Any, user: string, hash: string, fn: (page: Any) => Promise<void>): Promise<Clip> {
  const ctx = await browser.newContext({ viewport: VIEW, storageState: await signedIn(browser, user), recordVideo: { dir: work, size: VIEW } })
  await ctx.addInitScript(fakeCursor)
  const t0 = Date.now()
  const page = await ctx.newPage()
  await page.goto(`${APP}/${hash}`)
  await page.waitForSelector('h1', { timeout: 30_000 })
  await settle(page)
  await pause(page, 600)
  const start = (Date.now() - t0) / 1000 - 0.3
  await pause(page, 600)
  await fn(page).catch(async (e: Error) => {
    await page.screenshot({ path: join(work, `loi-${user}.png`) })
    throw new Error(`${user}: ${e.message} (ảnh lúc lỗi: ${work}/loi-${user}.png)`)
  })
  await pause(page, 800)
  const video = page.video()
  await ctx.close()
  const path = await video.path()
  console.log(`${user}: ${path}`)
  return { path, start }
}

async function submit(page: Any): Promise<void> {
  await click(page, page.getByRole('button', { name: 'Gửi đề nghị: Đề nghị mua sắm' }))
  await settle(page)
  await type(page, page.locator('#f-title'), TITLE)
  await click(page, page.locator('#f-loaiChi'), 400)
  await click(page, page.getByRole('option', { name: 'Thiết bị' }), 300)
  await type(page, page.locator('#f-soTien'), '15000000')
  await type(page, page.locator('#f-mstNcc'), '9900100003')
  await click(page, page.getByRole('button', { name: 'Kiểm tra trước khi gửi' }), 300)
  // Send stays disabled while the check runs.
  await page.getByText('Hợp lệ', { exact: true }).waitFor({ timeout: 60_000 })
  await pause(page, 1300)
  await click(page, page.getByRole('button', { name: 'Gửi đề nghị', exact: true }), 600)
  await settle(page)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }))
  await pause(page, 1800)
}

async function token(user: string): Promise<string> {
  const grant = new URLSearchParams({ grant_type: 'password', client_id: 'placetflow-web', username: user, password: PASSWORD })
  const res = await fetch(`${APP}/auth/realms/placetflow/protocol/openid-connect/token`, { method: 'POST', body: grant })
  if (!res.ok) throw new Error(`đăng nhập ${user} thất bại: ${res.status}`)
  return ((await res.json()) as { access_token: string }).access_token
}

// The request reaches the department head after the automatic checks; film scene 2 only once it is there.
async function waitForTask(since: number): Promise<string> {
  const auth = { authorization: `Bearer ${await token('tp.mkt')}` }
  for (let i = 0; i < 90; i++) {
    const tasks = await (await fetch(`${APP}/api/tasks`, { headers: auth })).json() as { id: string; title: string; createTime: string }[]
    const t = tasks.find((x) => x.title === TITLE && Date.parse(x.createTime) >= since)
    if (t) return t.id
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error('đề nghị chưa tới hộp việc của tp.mkt sau 3 phút')
}

async function approve(page: Any, taskId: string): Promise<void> {
  // Newest first: the request just filed is the first row with its title.
  await click(page, page.locator('tr', { hasText: TITLE }).first().getByRole('button', { name: 'Mở', exact: true }))
  await settle(page)
  if (!page.url().includes(taskId)) throw new Error(`mở nhầm việc: ${page.url()}`)
  await page.getByRole('region', { name: 'Gợi ý của trợ lý' }).getByRole('button', { name: 'Duyệt', exact: true }).waitFor({ timeout: 60_000 })
  await page.mouse.move(700, 300, { steps: 25 })
  await pause(page, 2600)
  await click(page, page.locator('#f-decision'), 400)
  await click(page, page.getByRole('option', { name: 'Duyệt', exact: true }), 300)
  await type(page, page.locator('#f-comment'), 'Đồng ý, còn trong ngân sách năm.')
  await click(page, page.getByRole('button', { name: 'Xác nhận' }), 600)
  await settle(page)
  await pause(page, 1200)
}

async function blackBox(page: Any): Promise<void> {
  await click(page, page.getByRole('button', { name: 'Hộp đen quyết định' }))
  await settle(page)
  await click(page, page.locator('tr', { hasText: TITLE }).first().locator('a, button').first())
  await settle(page)
  await pause(page, 1800)
  // Read down to the ledger check at a reading pace.
  const ledger = page.getByRole('heading', { name: 'Kiểm tra với sổ ghi' })
  for (let i = 0; i < 40 && ((await ledger.boundingBox())?.y ?? 9999) > 420; i++) {
    await page.mouse.wheel(0, 70)
    await pause(page, 70)
  }
  await pause(page, 1800)
  await click(page, page.getByRole('button', { name: 'In tờ căn cứ' }), 300)
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(() => scrollTo(0, 0))
  await page.mouse.move(1270, 790)
  await pause(page, 3000)
}

// ffmpeg: cut each clip's blank start, join them, and encode a looping animated WebP.
function encode(clips: Clip[]): void {
  const inputs = clips.flatMap((c) => ['-i', c.path])
  const cut = clips.map((c, i) => `[${i}:v]trim=start=${Math.max(0, c.start).toFixed(2)},setpts=PTS-STARTPTS[c${i}]`).join(';')
  const join = `${clips.map((_, i) => `[c${i}]`).join('')}concat=n=${clips.length}:v=1[v];[v]setpts=PTS/${SPEED},fps=10,scale=960:-1:flags=lanczos[o]`
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-filter_complex', `${cut};${join}`, '-map', '[o]',
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(QUALITY), '-compression_level', '6', '-loop', '0', '-an', OUT], { stdio: 'inherit' })
  console.log(`${OUT}: ${(statSync(OUT).size / 1e6).toFixed(2)} MB`)
}

const browser = await chromium.launch()
const only = process.argv.slice(2)
const clips: Clip[] = []
try {
  const since = Date.now() - 5_000
  if (!only.length || only.includes('1')) clips.push(await scene(browser, 'nv.mkt', '#/quy-trinh', submit))
  if (!only.length || only.includes('2')) {
    const taskId = await waitForTask(only.includes('1') || !only.length ? since : 0)
    clips.push(await scene(browser, 'tp.mkt', '#/viec', (p) => approve(p, taskId)))
  }
  if (!only.length || only.includes('3')) clips.push(await scene(browser, 'giamdoc', '#/tong-quan', blackBox))
} finally {
  await browser.close()
}
if (!only.length) encode(clips)
else console.log(`clips in ${work}`)
