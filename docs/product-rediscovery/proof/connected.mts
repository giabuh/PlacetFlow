// SPDX-License-Identifier: Apache-2.0
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(30000)
const errors: string[] = []
page.on('pageerror', err => errors.push(err.message))
page.on("console", msg=>{if(msg.type()==="error") console.error(msg.text().slice(0,300))})
const base = 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196')
const open = (role, path) => page.goto(base + '/?as=' + role + '&instant&intake#/' + path)
const button = name => page.getByRole('button', {name})
const check = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
try {
  for (const path of ['quy-trinh','bang-cong-viec','viec']) {
    await open('ctsv', path)
    await button(/Ghi danh học viên/).first().click()
    await page.locator('#enroll-phone:enabled').waitFor()
    assert.ok(page.url().includes(path+'?ghiDanh='))
    await check()
    await page.keyboard.press('Escape')
    await page.waitForURL(url=>url.hash==='#/'+path)
  }
  await open('ctsv','de-nghi')
  await button(/Màu nước/).click()
  await page.getByText('Đã xếp lớp',{exact:true}).waitFor()
  await check()
  const link = page.url().split('#/')[1]
  assert.match(link,/^de-nghi\?dangKy=/)
  if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/tracking.png'})
  await page.reload()
  await page.getByText('Đã xếp lớp',{exact:true}).waitFor()
  await button('Về danh sách').first().click()
  await button(/Màu nước/).waitFor()
  await open('tp',link)
  await page.getByText('Không tìm thấy yêu cầu đăng ký của bạn.').waitFor()
  assert.ok(!(await page.locator('body').innerText()).includes('Màu nước'))
  await open('tp','quy-trinh')
  await page.getByRole('heading',{level:1,name:'Tạo đề nghị'}).waitFor()
  assert.equal(await button(/Ghi danh học viên/).count(),0)
  assert.deepEqual(errors,[])
  console.log('Catalog, dashboard, inbox, personal history, reload and a different account passed.')
} catch (e) {
  console.error(page.url(),(await page.locator('body').innerText()).slice(-430), errors)
  throw e
} finally { await browser.close() }
