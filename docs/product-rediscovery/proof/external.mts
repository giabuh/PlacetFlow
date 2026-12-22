// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

export async function externalPage(app,task) {
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH})
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}})
    page.setDefaultTimeout(6000)
    let actor = 'outsider'
    let writes = 0
    const html = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{font:16px system-ui;margin:24px;color:#192d37} input,button{font:inherit;width:100%;padding:12px;border-radius:6px;box-sizing:border-box;margin:6px 0 18px}button{background:#115e59;color:white;border:0}</style>
      <main></main><script type="module">
      import {mountPlacement} from '/placement.mjs'
      window.request = async (url,body) => {
        const res=await fetch(url,body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
        if(!res.ok) throw Object.assign(new Error('HTTP'),{status:res.status})
        return res.json()
      }
      mountPlacement(document.querySelector('main'),location.hash.slice(1),request)
      </script></html>`
    await page.route('**/*', async route => {
      const req = route.request()
      const url = new URL(req.url()).pathname
      if (url==='/') return route.fulfill({contentType:'text/html',body:html})
      if (url==='/placement.mjs') return route.fulfill({contentType:'text/javascript',body:readFileSync('docs/examples/placement.mts')})
      if (url !== '/api/tasks/'+task) return route.abort()
      const response = await app.inject({url,method:req.method(),headers:{authorization:'Bearer '+actor},
        ...(req.method()==='POST' && {payload:req.postDataJSON()})})
      assert.doesNotMatch(response.body,/91234321|PT-007/)
      if (req.method()==='POST' && response.statusCode===200) writes++
      return route.fulfill({status:response.statusCode,contentType:'application/json',body:response.rawPayload})
    })
    await page.goto('http://127.0.0.1/#'+task)
    await page.getByText('Không mở được việc này.').waitFor()
    assert.equal(await page.locator('input').count(),0)
    actor='teacher'
    await page.reload()
    await page.locator('[name=lop]').fill('D2')
    await page.locator('[name=soBuoi]').fill('4')
    const blocked = await page.evaluate(async id => {
      try { await window.request('/api/tasks/'+id,{values:{lop:'D2',soBuoi:'4',fee:1}}) }
      catch(e) { return e.status }
    },task)
    assert.equal(blocked,400)
    await page.getByRole('button').click()
    await page.getByText('Đã xếp lớp.').waitFor()
    assert.equal(writes,1)
    console.log('Custom frontend verified outsider denial, projected fields, blocked fee and a single successful submission.')
  } finally { await browser.close() }
}
