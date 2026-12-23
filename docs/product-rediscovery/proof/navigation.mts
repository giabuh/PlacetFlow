// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { steady } from './steady.mts'
import { createRequire } from 'node:module'
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const page=await browser.newPage({reducedMotion:'reduce'})
const site=(as)=>'http://127.0.0.1:'+(process.env.VITE_PORT || '5196')+'/?as='+as+'&instant#/'
const base=site('admin')
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('response',r=>{if(r.status()>=400) console.error(r.status(),r.url())})
page.on('requestfailed',r=>console.error(r.failure(),r.url()))
page.setDefaultTimeout(18000)
await steady(page)
const button = name=>page.getByRole('button',{name,exact:true})
const focus = locator=>page.waitForFunction(e=>document.activeElement===e,locator)
const onHeading = ()=>page.waitForFunction(()=>document.activeElement?.tagName==='H1')
const open = async(as,path='')=>{await page.goto('about:blank'); await page.goto(site(as)+path)}
async function capture(name) {
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name)
  if (process.env.CAPTURE_DIR) await page.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png'})
}
try {
  for (const width of [390,768,1440]) {
    await page.setViewportSize({width,height:844})
    await page.goto(base)
    await page.getByRole('heading',{level:1,name:/^Chào /}).waitFor()
    await page.locator('#needs a').first().waitFor()
    assert.equal(await page.locator('#bottom-nav').isVisible(),width===390)
    await capture('home-'+width)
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
    await page.locator('#sidebar nav a').filter({hasText:'Quản lý quy trình'}).click()
    await page.waitForURL(/#\/quan-ly/)
    await onHeading()
    await page.getByRole('button',{name:/^Tác động/}).first().waitFor()
    if (width===1440) assert.ok(await page.locator('main table').first().evaluate(e=>e.parentElement.scrollWidth<=e.parentElement.clientWidth))
    await capture('admin-'+width)
    await button('Tìm nhanh').click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    await focus(await button('Tìm nhanh').elementHandle())

    // A row opened with the keyboard: the focus starts at the name of the page, and Back finds the row at the height it had.
    await open('ctsv','viec')
    const row = page.locator('.task-open:visible').last()
    await row.waitFor()
    const id = await row.getAttribute('id')
    await row.focus()
    await row.scrollIntoViewIfNeeded()
    const height = await page.evaluate(()=>scrollY)
    await page.keyboard.press('Enter')
    await page.waitForURL(/#\/viec\/./)
    await onHeading()
    assert.equal(await page.evaluate(()=>scrollY),0,'a new page starts at its top')
    if (width===390) assert.equal(await page.locator('#bottom-nav').isVisible(),!await page.locator('[data-action-bar]').count(),'one bar at the bottom')
    await page.goBack()
    await page.waitForFunction(x=>document.activeElement?.id===x,id)
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-height)<4,'the list is where it was')
    // The way back in the page does the same as Back.
    await page.keyboard.press('Enter')
    await page.waitForURL(/#\/viec\/./)
    await page.locator('main').getByRole('link',{name:'Việc cần làm',exact:true}).click()
    await page.waitForFunction(x=>document.activeElement?.id===x,id)

    // An address that leads nowhere, and one this person may not open, say so on Trang chính.
    await open('sv','khong-co')
    await page.getByText('Không tìm thấy trang này').waitFor()
    await page.waitForURL(/#\/$/)
    await open('sv','quan-ly')
    await page.getByText(/không mở được trang đó/).waitFor()
    // The same account menu for everybody.
    if (width===390) await button('Mở menu').click()
    await page.locator('#account').click()
    for (const name of ['Tài khoản và mật khẩu','Xác nhận bằng vân tay hoặc khuôn mặt','Kết nối trợ lý AI','Chat']) await page.locator('#account-menu').getByRole('link',{name}).waitFor()
    await capture('account-'+width)
    await page.locator('#account-menu a').first().focus()
    await page.keyboard.press('Escape')
    await focus(await page.locator('#account').elementHandle())
  }
  // An older name still finds the page.
  await page.goto(base)
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox',{name:'Tìm nhanh'}).fill('hop den')
  await page.getByRole('option',{name:/Nhật ký quyết định/}).click()
  await page.waitForURL(/#\/hop-den$/)
  await onHeading()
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
  assert.deepEqual(errors,[])
  console.log('Trang chính, keyboard skip, drawer isolation, focus on opening and on Back, unknown addresses, account menu and quick search passed at 390, 768 and 1440.')
} catch (e) {
  console.error(errors,page.url(),(await page.locator('body').innerText()).slice(0,650))
  throw e
} finally {await browser.close()}
