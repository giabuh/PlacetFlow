// SPDX-License-Identifier: Apache-2.0
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { openEarlierVersion } from './earlier-version.mts'
import { steady } from './steady.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const ctx = await browser.newContext({ viewport: { width: Number(process.env.WIDTH || 1440), height: 900 }, reducedMotion: 'reduce' })
ctx.setDefaultTimeout(12000)
const admin = await ctx.newPage()
await steady(admin)
const errors: string[] = []
admin.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const studio = (name: string) => admin.locator('#studio-' + name)
const capture = async (page, name) => {
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '.png' })
}
try {
  await admin.goto(base + '/?as=admin&instant#/khung-ve')
  await openEarlierVersion(admin)
  await studio('roles').click()
  await studio('payment').click()
  await admin.getByRole('button',{name:'Về bản nháp',exact:true}).click()
  const block = (id:string) => admin.locator('.vue-flow__node[data-id="'+id+'"]')
  await block('payment').click()
  // The settings of the first block take a part of the board: the second one is brought back into view.
  await admin.getByRole('button',{name:'Vừa khung nhìn',exact:true}).click()
  await block('placement').click({modifiers:['Control']})
  await admin.locator('#sel-group').click()
  await admin.locator('#gp-reuse').click()
  await admin.locator('#gp-version').fill('1.2.0')
  await admin.locator('#gp-copy').click()
  const snapshot = await admin.evaluate(() => JSON.parse(localStorage.getItem('placetflow.canvas.clipboard')!))
  assert.equal(snapshot.nodes.length,2)
  assert.equal(snapshot.groups[0].collapsed,true)
  assert.ok(snapshot.nodes.every(n => n.props.groups === null))
  await admin.getByText('Khai báo dữ liệu cho bản nháp').click()
  await admin.getByLabel('Học viên',{exact:true}).check()
  await admin.getByLabel('Tên lớp',{exact:true}).check()
  const pending = admin.waitForEvent('download')
  await admin.locator('#gp-download').click()
  const download = await pending
  const json = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(),'utf8'))
  assert.deepEqual(json.inputs.map(f => f.id),['title'])
  assert.deepEqual(json.outputs,['lop'])
  assert.equal(json.version,'1.2.0')
  await capture(admin,'child')
  await admin.locator('[aria-label="Sơ đồ"]').focus()
  await admin.keyboard.press('Control+v')
  await admin.locator('[data-notice]:visible').getByText('Đã dán 2 khối',{exact:true}).waitFor()
  await admin.locator('.vue-flow__node[data-id="group:nhom2"]').waitFor()
  assert.deepEqual(errors,[])
  console.log('Grouped staff steps, copied a reusable block and downloaded a draft with selected ports.')
} catch(e) {
  console.error(admin.url(),(await admin.locator('body').innerText()).slice(-1100))
  throw e
} finally { await browser.close() }
