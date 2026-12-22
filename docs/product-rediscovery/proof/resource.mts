// SPDX-License-Identifier: Apache-2.0
import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { makeEnv, login, call, repoPackFiles } from '../../../hub/test/helpers.ts'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH})
const admin = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
const button = (name:string) => admin.getByRole('button',{name,exact:true})
const errors:string[] = []
admin.on('pageerror',e=>errors.push(e.message))
admin.setDefaultTimeout(12000)
const screenshot = async (name:string) => {
  assert.ok(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  if (process.env.CAPTURE_DIR) await admin.screenshot({path:process.env.CAPTURE_DIR+'/'+name+'.png'})
}
let server
try {
  const base = 'http://127.0.0.1:'+(process.env.VITE_PORT||'5196')+'/?as=admin&instant#/so-du-lieu'
  await admin.goto(base)
  await button('Dùng mẫu thiết bị').click()
  await button('Tạo sổ riêng').click()
  await button('Nhắc kiểm tra').click()
  await button('Lưu cách nhắc').click()
  await button('Kiểm tra ngay').waitFor()
  await button('Xuất mẫu Hub').click()
  await admin.locator('#hub-code').fill('asset-checks')
  await admin.getByLabel('Kèm cách chọn cột ngày và nhóm nhắc').check()
  const [exported] = await Promise.all([admin.waitForEvent('download'),button('Tải resource.json').click()])
  const content = readFileSync(await exported.path(),'utf8')
  assert.deepEqual(JSON.parse(content).inspection,{due:1,team:0})
  assert.doesNotMatch(content,/schedule|reader|owner|rows|webhook/)
  const env = await makeEnv()
  const author = await login(env,1,'tacgia'), boss = await login(env,9,'duytri')
  for (const [slug,files] of [['asset-checks',[{name:'resource.json',content}]],['three-flows',repoPackFiles()]]) {
    const upload = await call(env,'POST','/api/upload',{cookie:author,body:{kind:'pack',slug,version:'1.0.0',tags:['khac'],files}})
    assert.equal(upload.status,201,upload.text)
    assert.equal((await call(env,'POST','/api/review/'+upload.json.id+'/approve',{cookie:boss,body:{}})).status,200)
  }
  server = createServer(async (req,reply) => {
    const u = new URL(req.url,'http://localhost')
    if (u.pathname.startsWith('/api/')) {
      const res = await call(env,'GET',u.pathname+u.search)
      reply.writeHead(res.status,Object.fromEntries(res.headers.entries()))
      reply.end(res.raw)
      return
    }
    const asset = /^\/assets\/[\w.-]+\.(js|css)$/.exec(u.pathname)
    reply.setHeader('Content-Type',asset ? (asset[1]==='js'?'text/javascript':'text/css') : 'text/html')
    reply.end(readFileSync('hub/dist'+(asset?u.pathname:'/index.html')))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  await admin.goto('http://127.0.0.1:'+server.address().port+'/')
  await admin.keyboard.press('Tab')
  assert.equal(await admin.evaluate(()=>document.activeElement.getAttribute('href')),'#hub-content')
  await admin.keyboard.press('Enter')
  await admin.waitForFunction(()=>document.activeElement.id==='hub-content')
  await admin.locator('#tim').fill('xyz-no-resource')
  await admin.getByText(/Không có mục nào khớp/).waitFor()
  await admin.locator('#tim').press('Escape')
  assert.equal(await admin.locator('#tim').inputValue(),'')
  const filter = admin.getByLabel('Loại tài nguyên')
  await filter.selectOption('application')
  await admin.locator('a[href="/goi/three-flows"]').waitFor()
  await filter.selectOption('automation')
  await admin.locator('a[href="/goi/asset-checks"]').waitFor()
  await screenshot('discovery')
  await admin.locator('a[href="/goi/asset-checks"]').click()
  await admin.getByText(/Trong Sổ dữ liệu/).waitFor()
  const [archive] = await Promise.all([admin.waitForEvent('download'),admin.getByText('Tải về (.zip)').click()])
  const bytes = readFileSync(await archive.path())
  await admin.goto(base)
  await admin.locator('#register-hub-file').setInputFiles({name:'assets.zip',mimeType:'application/zip',buffer:bytes})
  await admin.getByText(/Lịch nhắc đang tắt/).waitFor()
  await screenshot('template')
  await admin.locator('#hub-book').fill('Máy tại kho')
  await button('Tạo sổ riêng').click()
  await admin.getByText(/Sổ riêng · 0 dòng/).waitFor()
  await button('Nhắc kiểm tra').click()
  assert.ok(!(await admin.getByLabel('Kiểm tra hằng ngày').isChecked()))
  await admin.keyboard.press('Escape')
  const next = {...JSON.parse(content),title:'Máy móc',version:'1.1.0'}
  next.fields[2].name = 'Nhận xét'
  await admin.locator('#register-update').setInputFiles({name:'resource.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(next))})
  assert.ok(await button('Áp dụng cập nhật').isDisabled())
  await admin.getByLabel(/Giữ tên hiện tại/).check()
  await screenshot('upgrade')
  await button('Áp dụng cập nhật').click()
  await admin.getByText('Máy móc · 1.1.0').waitFor()
  await admin.getByText('Máy tại kho',{exact:true}).last().waitFor()
  await button('Tách khỏi mẫu').click()
  await button('Xác nhận tách').click()
  await button('Tách khỏi mẫu').waitFor({state:'detached'})
  await button('Khôi phục mẫu trước').click()
  await button('Khôi phục').click()
  await button('Tách khỏi mẫu').waitFor()
  assert.deepEqual(errors,[])
  console.log('Mobile register export, Hub approval, multi-workflow and automation discovery, ZIP import and disabled schedule passed.')
} catch(e) {
  console.error(errors,(await admin.locator('body').innerText()).slice(-800))
  throw e
} finally { await browser.close(); server?.close() }
