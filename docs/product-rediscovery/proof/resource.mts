// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { login, call, repoPackFiles } from '../../../hub/test/helpers.ts'
import { serveHub } from '../../../hub/test/serve.mts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH})
const admin = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
const button = (name:string) => admin.getByRole('button',{name,exact:true})
const menu = async (name:string) => { await admin.locator('#register-menu').click(); await admin.getByRole('menuitem',{name,exact:true}).click() }
const errors:string[] = []
admin.on('pageerror',e=>errors.push(e.message))
admin.setDefaultTimeout(12000)
const screenshot = async (name:string) => {
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.CAPTURE_DIR) await admin.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png'})
}
let hub: Awaited<ReturnType<typeof serveHub>> | undefined
try {
  const base = 'http://127.0.0.1:'+(process.env.VITE_PORT||'5196')+'/?as=admin&instant#/so-du-lieu'
  await admin.goto(base)
  await admin.getByRole('link',{name:'Tạo sổ từ bảng Excel'}).click()
  await button('Dùng mẫu theo dõi thiết bị').click()
  await button('Tạo sổ').click()
  await menu('Nhắc đến hạn')
  await admin.locator('#inspection-date').click()
  await admin.getByRole('option').filter({hasText:'Ngày'}).first().click()
  await button('Lưu').click()
  await admin.getByRole('dialog').waitFor({state:'detached'})
  await menu('Lưu làm mẫu…')
  await admin.getByText('Chi tiết kỹ thuật').click()
  await admin.locator('#hub-code').fill('asset-checks')
  await admin.getByLabel('Kèm cách nhắc đến hạn').check()
  const [exported] = await Promise.all([admin.waitForEvent('download'),button('Tải tệp mẫu').click()])
  const content = readFileSync(await exported.path(),'utf8')
  assert.deepEqual(JSON.parse(content).inspection,{due:2,team:1})
  assert.doesNotMatch(content,/schedule|reader|owner|rows|webhook/)
  hub = await serveHub()
  const { env } = hub
  const author = await login(env,1,'tacgia'), boss = await login(env,9,'duytri')
  for (const [slug,files] of [['asset-checks',[{name:'resource.json',content}]],['three-flows',repoPackFiles()]]) {
    const upload = await call(env,'POST','/api/upload',{cookie:author,body:{kind:'pack',slug,version:'1.0.0',tags:['khac'],files}})
    assert.equal(upload.status,201,upload.text)
    assert.equal((await call(env,'POST','/api/review/'+upload.json.id+'/approve',{cookie:boss,body:{}})).status,200)
  }
  await admin.goto(hub.url+'/')
  await admin.keyboard.press('Tab')
  assert.equal(await admin.evaluate(()=>document.activeElement.getAttribute('href')),'#hub-content')
  await admin.keyboard.press('Enter')
  await admin.waitForFunction(()=>document.activeElement.id==='hub-content')
  await admin.locator('#tim').fill('xyz-no-resource')
  await admin.getByText('Không có mẫu nào khớp').waitFor()
  await admin.locator('#tim').press('Escape')
  assert.equal(await admin.locator('#tim').inputValue(),'')
  const kinds = admin.getByRole('group',{name:'Loại mẫu'})
  await kinds.getByRole('button',{name:/Quy trình và ứng dụng/}).click()
  await admin.locator('a[href="/goi/three-flows"]').waitFor()
  await kinds.getByRole('button',{name:/Sổ và lịch nhắc/}).click()
  await admin.locator('a[href="/goi/three-flows"]').waitFor({state:'detached'})
  await admin.locator('a[href="/goi/asset-checks"]').waitFor()
  await screenshot('discovery')
  await admin.locator('a[href="/goi/asset-checks"]').click()
  await admin.getByText('Bấm nút nhập mẫu rồi chọn tệp vừa tải').waitFor()
  const [archive] = await Promise.all([admin.waitForEvent('download'),admin.getByText('Tải về (.zip)').click()])
  const bytes = readFileSync(await archive.path())
  await admin.goto(base)
  await admin.locator('#register-hub-file').setInputFiles({name:'assets.zip',mimeType:'application/zip',buffer:bytes})
  await admin.getByText(/Lời nhắc đang tắt/).waitFor()
  await screenshot('template')
  await admin.locator('#hub-book').fill('Máy tại kho')
  await button('Tạo sổ').click()
  await admin.getByText('0 dòng. Chỉ bạn thấy sổ này.').waitFor()
  await menu('Nhắc đến hạn')
  await admin.locator('#save-reminder').waitFor()
  assert.equal(await admin.locator('#remind-stop').count(),0,'not on until its owner saves it')
  await admin.keyboard.press('Escape')
  const next = {...JSON.parse(content),title:'Máy móc',version:'1.1.0'}
  next.fields[3].name = 'Nhận xét'
  await admin.locator('#register-update').setInputFiles({name:'resource.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(next))})
  assert.ok(await button('Cập nhật').isDisabled())
  await admin.getByLabel(/Giữ tên hiện tại/).check()
  await screenshot('upgrade')
  await button('Cập nhật').click()
  await admin.locator('[data-notice]:visible').getByText('Đã cập nhật theo mẫu').waitFor()
  await admin.getByRole('heading',{level:1,name:'Máy tại kho'}).waitFor()
  await menu('Ngừng nhận cập nhật từ mẫu')
  await button('Ngừng nhận').click()
  await admin.locator('[data-notice]:visible').getByText('Sổ không còn nhận cập nhật từ mẫu').waitFor()
  await menu('Khôi phục mẫu trước')
  await button('Khôi phục').click()
  await admin.locator('[data-notice]:visible').getByText('Đã khôi phục mẫu trước').waitFor()
  await admin.locator('#register-menu').click()
  await admin.getByRole('menuitem',{name:'Ngừng nhận cập nhật từ mẫu'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('Mobile register export, Hub approval, multi-workflow and automation discovery, ZIP import and disabled schedule passed.')
} catch(e) {
  console.error(errors,(await admin.locator('body').innerText()).slice(-800))
  throw e
} finally { await browser.close(); hub?.close() }
