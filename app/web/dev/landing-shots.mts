// SPDX-License-Identifier: Apache-2.0
// Takes the pictures of the demo page (features/landing) from the mock app again, after a screen has changed. Start the app first
// (`npm run dev:mock`), then: PLAYWRIGHT_DIR=<a project with playwright> BASE=http://localhost:5173 node web/dev/landing-shots.mts
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { startable, tasks } from './fixtures.ts'
import { SCREENS } from '../src/features/landing/sample.ts'
import { routeOf } from '../src/core/router.ts'

const { chromium } = createRequire(`${process.env.PLAYWRIGHT_DIR ?? '.'}/`)('playwright')
const BASE = process.env.BASE ?? 'http://localhost:5173'
const OUT = fileURLToPath(new URL('../public/landing/', import.meta.url))
const OPEN: Record<string, string> = {
  'trang-chinh': `?as=tp${routeOf('home')}`,
  gui: `?as=sv${routeOf('start', { key: startable('sv')[0].key })}`,
  duyet: `?as=tp${routeOf('task', { id: tasks('tp')[0].id })}`,
  'quy-trinh': `?as=admin${routeOf('canvasOpen', { key: 'de-nghi-chi-phi' })}`,
}

const browser = await chromium.launch()
for (const { id, phone } of SCREENS) {
  for (const [name, options] of [[id, { viewport: { width: 1440, height: 860 } }], ...(phone ? [[`${id}-390`, { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]] as const : [])] as const) {
    const context = await browser.newContext({ ...options, reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto(`${BASE}/${OPEN[id]}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${OUT}${name}.png`, animations: 'disabled' })
    await context.close()
    console.log(name)
  }
}
await browser.close()
