// SPDX-License-Identifier: Apache-2.0
// Exercise the four entry points against a disposable browser profile and the mock Canvas.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(15000)
const canvas = (role: string) => 'http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=' + role + '&instant#/khung-ve'
try {
  await page.goto(canvas('admin'))
  await page.locator('#start-blank').click()
  await page.locator('#c-view-flow').click()
  // The first fit is a pan, and a pan closes the picker.
  await page.waitForFunction(() => !/translate\(0px, ?0px\)/.test(document.querySelector<HTMLElement>('.vue-flow__transformationpane')?.style.transform ?? 'translate(0px, 0px)'))
  const board = page.locator('[aria-label="Sơ đồ"]')
  const search = page.getByRole('dialog').getByRole('searchbox')
  const target = 'Kiểm tra mã học viên'
  const node = page.locator('.vue-flow__node[data-id=plugin1]')
  const plus = page.getByRole('button', { name: 'Chèn bước vào đây' }).first()
  const choose = async (text) => { await search.fill(text); await search.press('Enter') }
  const keyboard = async () => { await board.focus(); await page.keyboard.press('/') }
  await keyboard()
  await choose('Điền thêm thông tin')
  await plus.waitFor()
  const drag = async (from, to) => {
    await from.scrollIntoViewIfNeeded()
    const b = await from.boundingBox()
    const x = b.x + b.width / 2, y = b.y + b.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 7, y)
    await page.mouse.move(to.x, to.y, { steps: 18 })
    await page.mouse.up()
  }
  const lines = await page.locator('.vue-flow__edge').count()
  for (const mode of ['plus', 'keyboard', 'connection', 'palette']) {
    // A new step opens its settings beside the board; without them the first line is in view again.
    if (await page.locator('#i-close').isVisible()) await page.locator('#i-close').click()
    await page.getByRole('button', { name: 'Vừa khung nhìn', exact: true }).click()
    await plus.waitFor()
    if (mode === 'palette') {
      const edge = await plus.boundingBox()
      const card = page.getByRole('button', { name: new RegExp(target) }).first()
      await drag(card, { x: edge.x + edge.width / 2, y: edge.y + edge.height / 2 })
    } else {
      if (mode === 'plus') await plus.click()
      if (mode === 'keyboard') await keyboard()
      if (mode === 'connection') await drag(page.locator('.vue-flow__node[data-id=start] .source'), { x: 840, y: 250 })
      await choose(target)
    }
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Chọn trường hợp đi tiếp', { exact: true }).waitFor()
    const confirm = dialog.getByRole('button', { name: 'Chèn bước', exact: true })
    assert.ok(await confirm.isDisabled())
    await dialog.getByText('Cần kiểm tra', { exact: true }).click()
    await confirm.click()
    await node.waitFor()
    assert.equal(await node.locator('[data-insert-trigger]').count(), 1)
    assert.match(await node.locator('[data-insert-trigger]').getAttribute('aria-label'), /Hợp lệ/)
    assert.equal(await page.locator('.vue-flow__edge').count(), lines + 1)
    await page.locator('#c-undo').click()
    await node.waitFor({ state: 'detached' })
    assert.equal(await page.locator('.vue-flow__edge').count(), lines)
    console.log(mode, 'insert and undo passed')
  }
  await page.locator('#c-redo').click()
  await node.dblclick()
  await page.locator('#i-pl-cf-format').waitFor()
  await page.locator('#i-pl-in-code').waitFor()
  assert.equal(await page.locator('#i-pl-cf-price').count(), 0)
  console.log('redo and operation form passed')
  const detail = page.getByRole('combobox', { name: 'Chi tiết khối' })
  const show = async (name: string) => { await detail.click(); await page.getByRole('option', { name }).click() }
  await show('Chi tiết khối: đầy đủ')
  await node.getByText(/Chưa chọn mục/).waitFor()
  await show('Chi tiết khối: thu gọn')
  await node.getByText(/Chưa chọn mục/).waitFor({ state: 'detached' })
  await page.locator('#c-more').click()
  await page.locator('[data-item=import]').click()
  await page.getByRole('dialog').getByText('Chi tiết kỹ thuật').click()
  await page.locator('#imp-json').click()
  const input = page.locator('#graph-json')
  const source = JSON.parse(await input.inputValue())
  const check = page.getByRole('button', { name: 'Kiểm tra thay đổi' })
  await input.fill('{')
  await check.click()
  await page.getByText(/^Dòng 1 viết sai JSON/).waitFor()
  const broken = structuredClone(source)
  broken.edges[0].target = 'missing'
  await input.fill(JSON.stringify(broken))
  await check.click()
  await page.getByRole('dialog').getByRole('alert').first().waitFor()
  assert.equal(await page.getByRole('button', { name: 'Áp dụng thay đổi' }).count(), 0)
  source.nodes.find((n) => n.id === 'plugin1').name = 'Xác minh mã'
  await input.fill(JSON.stringify(source))
  await check.click()
  await page.getByText('1 thay đổi', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Áp dụng thay đổi' }).click()
  await node.getByText('Xác minh mã', { exact: true }).waitFor()
  await page.locator('#c-undo').click()
  await node.getByText(target, { exact: true }).waitFor()
  await page.locator('#c-redo').click()
  await node.getByText('Xác minh mã', { exact: true }).waitFor()
  console.log('display mode and JSON error recovery, apply, undo and redo passed')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByText(/Tạo và sửa quy trình trên máy tính/).waitFor()
  assert.equal(await page.locator('#c-more, #start-blank').count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(canvas('ctsv'))
  await page.waitForLoadState('networkidle')
  assert.equal(await page.locator('#c-more, #start-blank, [data-canvas-screen]').count(), 0)
  console.log('phone guidance and staff route restrictions passed')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-450))
  throw error
} finally {
  await browser.close()
}
