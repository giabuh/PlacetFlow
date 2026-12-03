// SPDX-License-Identifier: Apache-2.0
// Pixel check that the process canvas screen does not change while the rest of the app is restyled.
// Start the mock app first (`npx vite --mode mock --port 5173`).
// The palette shot is clipped to the canvas root's rect: the palette column is taller than the root, and the part below
// it is the shell's page background, which the restyle changes on purpose.
// The baseline is shot at 4122239 plus the root-background rule of theme.css (and the data-theme-legacy attribute): the
// root is opaque in the new tree, and that changes the anti-aliased edge pixels by one level against a transparent root.
// Tolerance: a pair passes when size and geometry match and every differing pixel is off by at most 1 level per channel,
// with at most 8 such pixels (the board's top-left anti-aliased corner in canvas-new varies by 1 level with render state:
// seen on the untouched old tree at cold start, the same 5 pixels). Each is printed as "tolerated". Anything more fails.
// Size independence: the shell layout may change on purpose (page title, content width, sidebar), which resizes the
// canvas root and moves it by fractions of a pixel (which changes text anti-aliasing). Every canvas shot therefore pins the root
// (`main > [data-theme-legacy]`) to 1100x720 at a fixed integer position (300,120: clear of the sidebar and the top bar) and the palette's
// viewport-based cap (.max-h-side) to 640px, so both trees render the canvas's own pixels at the same size.
// The block palette (Palette.vue) left the freeze on purpose: it is in the new look (data-theme-current) since the commit
// that added that scope, and the baseline was re-shot then (the one before is freeze/base-pre-palette). Its pixels in
// these shots are not frozen; everything around it still is. canvas-palette is clipped to the root, where the start screen
// covers the palette, so it never showed the palette itself.
// Usage: node web/dev/canvas-freeze.mts shoot <dir> | compare <baseDir> <newDir>
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { routeOf, type RouteParamValues, type RouteQueryValues } from '../src/core/router.ts'

type Rect = { x: number; y: number; width: number; height: number }
type RouteTarget = [string, RouteParamValues?, RouteQueryValues?]
type PwLocator = {
  first: () => PwLocator
  locator: (selector: string) => PwLocator
  waitFor: (opts?: { state?: string; timeout?: number }) => Promise<void>
  isVisible: () => Promise<boolean>
  click: () => Promise<void>
  evaluate: <R>(fn: (el: Element) => R) => Promise<R>
  screenshot: (opts: { path: string }) => Promise<unknown>
}
type PwPage = {
  goto: (url: string) => Promise<unknown>
  addStyleTag: (opts: { content: string }) => Promise<unknown>
  waitForTimeout: (ms: number) => Promise<void>
  evaluate: {
    <R>(fn: () => R | Promise<R>): Promise<R>
    <R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>
  }
  screenshot: (opts: { path: string; clip?: Rect; fullPage?: boolean }) => Promise<unknown>
  locator: (selector: string) => PwLocator
  getByPlaceholder: (text: string) => PwLocator
  getByRole: (role: string, opts?: { name?: string | RegExp }) => PwLocator
}
type PwBrowser = {
  version: () => string
  newPage: (opts?: { viewport?: { width: number; height: number } }) => Promise<PwPage>
  close: () => Promise<void>
}
type PwChromium = { launch: () => Promise<PwBrowser> }

// Playwright is not a project dependency: use a local or the global install.
let chromium: PwChromium | undefined
// Third place: PLAYWRIGHT_DIR, a project whose playwright matches the installed Chromium build.
for (const base of [import.meta.url, () => `${execSync('npm root -g').toString().trim()}/`, ...(process.env.PLAYWRIGHT_DIR ? [`${process.env.PLAYWRIGHT_DIR}/`] : [])]) {
  try {
    ;({ chromium } = createRequire(typeof base === 'function' ? base() : base)('playwright') as { chromium: PwChromium })
    break
  } catch { /* try the next location */ }
}
if (!chromium) {
  console.error('Cần Playwright (npm i -g playwright, hoặc đặt PLAYWRIGHT_DIR là thư mục dự án có playwright) để chụp ảnh.')
  process.exit(2)
}

const BASE = process.env.BASE ?? 'http://localhost:5173'
const FREEZE_CSS = '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}'
const PIN_CSS = 'main > [data-theme-legacy]{position:fixed!important;left:300px!important;top:120px!important;z-index:10!important;flex:none!important;width:1100px!important;height:720px!important}main:has(> [data-theme-legacy]){height:auto!important}.max-h-side{max-height:640px!important}'
const [mode, a, b] = process.argv.slice(2)

// One full run of the four shots; with dir null nothing is written (the discarded warm-up run).
async function run(dir: string | null): Promise<void> {
  if (dir) mkdirSync(dir, { recursive: true })
  const browser = await chromium!.launch()
  try {
    if (dir) writeFileSync(`${dir}/browser.txt`, browser.version())
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const go = async (route: RouteTarget) => {
      await page.goto(`${BASE}/?as=admin${routeOf(...route)}`)
      await page.addStyleTag({ content: FREEZE_CSS + PIN_CSS })
      await page.waitForTimeout(800)
      await page.evaluate(() => document.fonts.ready)
    }
    const take = async (name: string, el: PwLocator, within?: PwLocator) => {
      await el.waitFor({ state: 'visible' })
      await page.evaluate(() => document.fonts.ready)
      if (!dir) return
      const rect = (n: Element): Rect => { const { x, y, width, height } = n.getBoundingClientRect(); return { x: x + scrollX, y: y + scrollY, width, height } }
      let r = await el.evaluate(rect)
      if (within) {
        const w = await within.evaluate(rect)
        const [x, y] = [Math.max(r.x, w.x), Math.max(r.y, w.y)]
        r = { x, y, width: Math.min(r.x + r.width, w.x + w.width) - x, height: Math.min(r.y + r.height, w.y + w.height) - y }
        if (r.width <= 0 || r.height <= 0) throw new Error(`${name}: the shot does not overlap the canvas root`)
      }
      writeFileSync(`${dir}/${name}.json`, JSON.stringify(r, null, 1))
      if (within) await page.screenshot({ path: `${dir}/${name}.png`, clip: r, fullPage: true })
      else await el.screenshot({ path: `${dir}/${name}.png` })
      console.log(`${name}.png`, JSON.stringify(r))
    }
    const root = () => page.locator('main > [data-theme-legacy]').first()

    await go(['canvas'])
    await take('canvas-new', root())
    const search = page.getByPlaceholder('Tìm khối')
    if (await search.isVisible().catch(() => false)) await take('canvas-palette', search.locator('xpath=ancestor::section[1]'), root())
    else console.log('SKIP canvas-palette (no visible block palette)')

    await go(['canvasOpen', { key: 'de-nghi-chi-phi' }])
    await take('canvas-open', root())
    await page.getByRole('button', { name: /Nạp \/ Xuất/ }).click()
    await page.waitForTimeout(400)
    await take('canvas-dialog', page.getByRole('dialog'))
  } finally {
    await browser.close()
  }
}

// A fresh vite renders the first run differently (a few edge pixels): run everything once, discarded, then shoot.
async function shoot(dir: string): Promise<void> {
  await run(null)
  await run(dir)
}

type DiffResult =
  | { size: [number, number, number, number]; n?: undefined }
  | { size?: undefined; n: number; max: number; px: { x: number; y: number; a: number[]; b: number[] }[] }

// Differing RGBA pixels of two PNGs, decoded by the browser (-1: sizes differ).
async function diffPixels(page: PwPage, fileA: string, fileB: string): Promise<DiffResult> {
  const url = (f: string) => `data:image/png;base64,${readFileSync(f).toString('base64')}`
  return page.evaluate(async ([ua, ub]: [string, string]): Promise<DiffResult> => {
    const load = (u: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u })
    const data = (i: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height) }
    const [ia, ib] = [await load(ua), await load(ub)]
    if (ia.width !== ib.width || ia.height !== ib.height) return { size: [ia.width, ia.height, ib.width, ib.height] }
    const [da, db] = [data(ia).data, data(ib).data]
    let n = 0, max = 0
    const px: { x: number; y: number; a: number[]; b: number[] }[] = []
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(da[i + k] - db[i + k])))
      if (!d) continue
      n++
      max = Math.max(max, d)
      if (px.length < 9) px.push({ x: (i / 4) % ia.width, y: Math.floor(i / 4 / ia.width), a: [...da.slice(i, i + 4)], b: [...db.slice(i, i + 4)] })
    }
    return { n, max, px }
  }, [url(fileA), url(fileB)])
}

async function compare(base: string, next: string): Promise<void> {
  const names = [...new Set([...readdirSync(base), ...readdirSync(next)])].filter((f) => f.endsWith('.png')).sort()
  const same = (f: string) => { try { return readFileSync(f) } catch { return null } }
  const bad: string[] = []
  const version = (d: string) => { try { return readFileSync(`${d}/browser.txt`, 'utf8').trim() } catch { return null } }
  const [va, vb] = [version(base), version(next)]
  if (!va || !vb) { console.error(`browser.txt missing in ${va ? next : base}: re-shoot it`); process.exit(2) }
  if (va !== vb) { console.error(`baseline shot with Chromium ${va}, new with ${vb}`); process.exit(2) }
  let browser: PwBrowser | undefined, page: PwPage | undefined
  for (const f of names) {
    const [pa, pb] = [same(`${base}/${f}`), same(`${next}/${f}`)]
    if (!pa || !pb) { bad.push(`${f}: missing in ${pa ? next : base}`); continue }
    const j = f.replace('.png', '.json')
    let ga: Rect, gb: Rect
    try { [ga, gb] = [JSON.parse(readFileSync(`${base}/${j}`) as unknown as string), JSON.parse(readFileSync(`${next}/${j}`) as unknown as string)] } catch { bad.push(`${f}: ${j} missing or unreadable`); continue }
    const moved = ['x' as const, 'y' as const, 'width' as const, 'height' as const].filter((k) => ga[k] !== gb[k]).map((k) => `${k} ${ga[k]} -> ${gb[k]} (Δ${(gb[k] - ga[k]).toFixed(2)})`)
    if (moved.length) bad.push(`${f}: canvas root moved/resized by ${moved.join(', ')}`)
    if (pa.equals(pb)) continue
    browser ??= await chromium!.launch()
    page ??= await browser.newPage()
    const d = await diffPixels(page, `${base}/${f}`, `${next}/${f}`)
    // Same pixels in different PNG bytes (encoder) pass.
    if (d.size) bad.push(`${f}: image size ${d.size[0]}x${d.size[1]} vs ${d.size[2]}x${d.size[3]}`)
    else if (d.n && d.max <= 1 && d.n <= 8) for (const p of d.px) console.log(`${f}: tolerated pixel (${p.x},${p.y}) ${p.a} -> ${p.b}`)
    else if (d.n) bad.push(`${f}: ${d.n} pixels differ (max level delta ${d.max})`)
  }
  await browser?.close()
  if (bad.length) { console.log(bad.join('\n')); process.exit(1) }
  console.log(`identical: ${names.length} images`)
}

if (mode === 'shoot' && a) await shoot(a)
else if (mode === 'compare' && a && b) await compare(a, b)
else { console.error('usage: shoot <dir> | compare <baseDir> <newDir>'); process.exit(2) }
