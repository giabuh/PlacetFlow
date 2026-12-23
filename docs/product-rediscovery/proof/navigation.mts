// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
import { createRequire } from 'node:module'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const page=await browser.newPage({reducedMotion:'reduce'})
const base='http://127.0.0.1:'+(process.env.VITE_PORT || '5196')+'/?as=admin&instant#/'
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('response',r=>{if(r.status()>=400) console.error(r.status(),r.url())})
page.on('requestfailed',r=>console.error(r.failure(),r.url()))
page.setDefaultTimeout(18000)
await steady(page)
const button = name=>page.getByRole('button',{name,exact:true})
const focus = locator=>page.waitForFunction(e=>document.activeElement===e,locator)
async function capture(name) {
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name)
  if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png'})
}
try {
  for (const width of [390,768,1440]) {
    await page.setViewportSize({width,height:844})
    await page.goto(base)
    const search = page.getByRole('searchbox',{name:'Tìm ứng dụng'})
    await search.fill('xyz-none')
    await page.getByText(/Không tìm thấy ứng dụng/).waitFor()
    await search.press('Escape')
    assert.equal(await search.inputValue(),'')
    await page.locator('main a[href]').first().waitFor()
    await capture('portal-'+width)
    await page.goto(base+'tong-quan')
    await page.locator('main h1').waitFor({state:'attached'})
    await button('Đến nội dung chính').focus()
    await page.keyboard.press('Enter')
    await focus(await page.locator('main').elementHandle())
    await capture('overview-'+width)
    if (width===390) {
      const menu = button('Mở menu')
      await menu.click()
      await page.waitForFunction(()=>document.activeElement?.closest('#sidebar nav')!==null)
      assert.ok(await page.locator('main').evaluate(e=>!!e.closest('[inert]')))
      await page.keyboard.press('Escape')
      await focus(await menu.elementHandle())
      await menu.click()
    }
    await page.locator('#sidebar nav button').filter({hasText:'Quản lý quy trình'}).first().click()
    await page.waitForURL(/#\/quan-ly/)
    await focus(await page.locator('main').elementHandle())
    await page.getByRole('button',{name:/^Tác động/}).first().waitFor()
    if (width===1440) assert.ok(await page.locator('main table').first().evaluate(e=>e.parentElement.scrollWidth<=e.parentElement.clientWidth))
    await capture('admin-'+width)
    await button('Tìm nhanh').click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await focus(await button('Tìm nhanh').elementHandle())
  }
  const interrupted = await browser.newPage({viewport:{width:1280,height:820}})
  await steady(interrupted)
  await interrupted.route(/\/features\/canvas\/Canvas\.vue(?:\?.*)?$/,route=>route.abort('failed'),{times:1})
  await interrupted.goto(base+'thiet-ke')
  await interrupted.getByText('Không tải được màn hình này.').waitFor()
  await interrupted.getByRole('button',{name:'Tải lại trang'}).click()
  await interrupted.locator('#start-blank').waitFor()
  await interrupted.close()
  await page.goto(base+'thiet-ke')
  await page.locator('#start-blank').waitFor()
  await page.goto(base+'thiet-ke/de-nghi-mua-sam')
  await page.locator('#c-try').click()
  await page.locator('[id^=try-run-]').first().waitFor()
  await page.keyboard.press('Escape')
  await page.goto(base+'ung-dung')
  await page.getByRole('searchbox',{name:'Tìm ứng dụng'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('Portal filtering, keyboard skip, drawer isolation, dashboard and administration focus and quick search passed at 390, 768 and 1440.')
} catch (e) {
  console.error(errors,page.url(),(await page.locator('body').innerText()).slice(0,650))
  throw e
} finally {await browser.close()}
