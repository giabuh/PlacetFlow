// SPDX-License-Identifier: Apache-2.0
// Optional isolated React editor trial. Production builds never import the trial or React.
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { openEarlierVersion } from './earlier-version.mts'
import { steady } from './steady.mts'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright')
const { build } = require('../../../app/node_modules/esbuild')
const modules = resolve(process.env.REACT_TRIAL || 'docs/product-rediscovery/prototype/studio')
const adapter = `
  import React from 'react'
  import { createRoot } from 'react-dom/client'
  const source = document.querySelector('#studio-mobile')
  const holder = document.createElement('div')
  source.after(holder)
  source.hidden = true
  const choices = Array.from(source.options).map(({value,label})=>({value,label}))
  function Order() {
    const [key, set] = React.useState(source.value)
    return <label>Thứ tự trên điện thoại
      <select id="trial-order" className={source.className} value={key} onChange={event=>{
        source.value = event.target.value
        set(source.value)
        source.dispatchEvent(new Event('change',{bubbles:true}))
      }}>
        {choices.map(o=><option value={o.value} key={o.value}>{o.label}</option>)}
      </select>
    </label>
  }
  const root = createRoot(holder)
  root.render(<Order/>)
  window.endTrial = () => {root.unmount(); holder.remove(); source.hidden=false}
`
const bundle = (await build({ stdin: { contents: adapter, loader: 'jsx', resolveDir: modules },
  bundle: true, minify: true, write: false, define: { 'process.env.NODE_ENV': '"production"' } })).outputFiles[0]
console.log('Isolated React control bytes (minified / gzip)', bundle.contents.length, gzipSync(bundle.contents).length)
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport:{ width:1440,height:900 }, reducedMotion:'reduce' })
page.setDefaultTimeout(10000)
await steady(page)
const errors: string[] = []
page.on('pageerror', e => errors.push(e.message))
const el = (name: string) => page.locator('#studio-' + name)
const click = (name: string) => el(name).click()
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve')
  await openEarlierVersion(page)
  await click('layout')
  await el('columns').selectOption('1')
  await el('density').selectOption('compact')
  await click('note-add')
  await el('note-0').fill('Kiểm tra tên lớp trước khi lưu')
  await page.locator('#style-0').selectOption('accent')
  const preview = page.getByRole('region',{name:'Xem trước trang nhân viên'})
  await preview.getByText('Kiểm tra tên lớp trước khi lưu').waitFor()
  await click('phone-preview')
  await page.locator('#preview-field-soBuoi').dragTo(page.locator('#preview-field-lop'))
  assert.equal(await el('mobile').inputValue(),'soBuoi')
  await page.getByRole('button',{name:/Đưa lên đầu Tên lớp/}).click()
  assert.equal(await el('mobile').inputValue(),'lop')
  const samples = { Vue: [], React: [] }
  for (const kind of ['Vue','React','React','Vue']) {
    if (kind === 'React') await page.addScriptTag({ content: bundle.text })
    const selector = kind === 'React' ? '#trial-order' : '#studio-mobile'
    await page.locator(selector).waitFor()
    for (let i = 0; i < 12; i++) {
      const target = i%2 === 0 ? 'soBuoi' : 'lop'
      const elapsed = await page.locator(selector).evaluate(async (s: HTMLSelectElement, target: string) => {
        const start = performance.now()
        s.value = target
        s.dispatchEvent(new Event('change',{bubbles:true}))
        await new Promise(requestAnimationFrame)
        return performance.now()-start
      }, target)
      assert.equal(await el('mobile').inputValue(),target)
      assert.match(await preview.locator('li').first().innerText(),target==='lop'?/Tên lớp/:/Số buổi/)
      if(i>=2) samples[kind].push(elapsed)
    }
    if(kind==='React') await page.evaluate(()=>window.endTrial())
  }
  for(const [name,ms] of Object.entries(samples)){
    ms.sort((a,b)=>a-b)
    console.log(name, 'median ms to next animation frame', ((ms[9]+ms[10])/2).toFixed(2), 'n', ms.length)
  }
  await el('mobile').selectOption('soBuoi')
  await click('phone-preview')
  assert.match(await preview.locator('li').first().innerText(),/Tên lớp/)
  await click('roles')
  for(const name of ['manager','starter','handler']) await el(name).selectOption('ctsv')
  await el('local').check()
  await click('review')
  await el('result').waitFor()
  await page.getByText(/Bố cục mới có 1 cột/).waitFor()
  assert.equal(await el('publish').isDisabled(),false)
  await click('publish')
  await page.getByText('Đang dùng bản 2',{exact:true}).waitFor()
  await click('page')
  assert.equal(await el('columns').inputValue(),'1')
  assert.equal(await el('note-0').inputValue(),'Kiểm tra tên lớp trước khi lưu')
  assert.deepEqual(errors,[])
  console.log('Layout validation, preview, isolated adapters and publication passed in the mock administrator workspace.')
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-1100))
  throw e
} finally { await browser.close() }
