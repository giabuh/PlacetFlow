// SPDX-License-Identifier: Apache-2.0
// A person who never drew a process builds a leave request as a list of steps, with the keyboard only, and it is ready to use.
// On the mock Canvas:  (cd app && npx vite --mode mock --port 5196)
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(12000)
const errors: string[] = []
page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('data-add') || document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim() || '')
// Walks with Tab as a person does; nothing is reached by its place on the screen.
const reach = async (wanted: string | RegExp, key = 'Tab') => {
  for (let i = 0; i < 90; i++) {
    const at = await focused()
    if (typeof wanted === 'string' ? at === wanted : wanted.test(at)) return at
    await page.keyboard.press(key)
  }
  throw new Error('the keyboard never reached ' + wanted)
}
const press = async (wanted: string | RegExp, key?: string) => { await reach(wanted, key); await page.keyboard.press('Enter') }
const say = async (id: string, text: string) => { await reach(id); await page.keyboard.press('Control+a'); await page.keyboard.type(text); await page.keyboard.press('Tab') }
const choose = async (id: string, label: string) => {
  await press(id)
  await page.getByRole('option', { name: label, exact: true }).waitFor()
  await page.keyboard.type(label.slice(0, 5))
  await page.keyboard.press('Enter')
}
const card = (n: number) => page.getByRole('article', { name: new RegExp('^Bước ' + n + '\\.') })
const todo = page.locator('#c-todo')
try {
  await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5196') + '/?as=admin&instant#/khung-ve')
  await page.locator('#start-blank').waitFor()
  await press('start-blank')
  await card(2).waitFor()
  assert.equal(await page.getByRole('article').count(), 2)
  console.log('a new process is two joined steps')

  await press('c-name')
  await page.locator('#p-name').waitFor()
  await say('p-name', 'Xin nghỉ phép')
  await page.keyboard.press('Escape')

  // Who approves: asked on the card, answered in place.
  await press(/^Ai duyệt bước này/)
  await reach(/^i-grp/)
  await page.keyboard.type('Trưởng bộ môn Công nghệ')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.getByText('Ai duyệt bước này?').waitFor({ state: 'detached' })
  await press('step-edit-approval1', 'Shift+Tab')

  // What the sender fills in.
  await press('step-edit-start', 'Shift+Tab')
  await press('i-open-builder')
  await press('fb-add-long')
  await say('fb-name', 'Số ngày nghỉ')
  await reach('fb-required')
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await page.getByText(/Điền: Tiêu đề, Số ngày nghỉ/).waitFor()
  await press('step-edit-start', 'Shift+Tab')

  // More than three days: another approval.
  await press('add-approval1-duyet')
  await press('branch')
  await press('i-b-add')
  await choose('i-b0-c0-op', 'lớn hơn')
  await say('i-b0-c0-value', '3')
  await page.getByText('Nếu Số ngày nghỉ lớn hơn 3').first().waitFor()
  await press(/^add-gw1-r1/, 'Shift+Tab')
  await press('approval')
  await reach(/^i-grp/)
  await page.keyboard.type('Ban Giám đốc')
  await page.keyboard.press('Enter')
  await page.getByRole('heading', { name: 'Ban Giám đốc duyệt', exact: true }).waitFor()

  await page.getByText('Sẵn sàng đưa vào sử dụng').waitFor()
  assert.ok(await page.locator('#c-deploy').isEnabled())
  console.log('the leave request is built with the keyboard, in the list only, and is ready to use')

  // The same draft in the drawing: every step is there and joined.
  await page.locator('#c-view-flow').click()
  await page.locator('.vue-flow__node[data-id=gw1]').waitFor()
  assert.equal(await page.locator('.vue-flow__node-block').count() >= 5, true)
  await page.getByText('Số ngày nghỉ > 3').waitFor()
  await page.locator('#c-view-steps').click()
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/steps.png', fullPage: true })

  // Taking the middle step out joins what was around it; undo brings it back.
  await page.locator('#step-del-gw1').click()
  await page.locator('#step-gw1').waitFor({ state: 'detached' })
  await page.locator('#c-undo').click()
  await page.locator('#step-gw1').waitFor()
  assert.deepEqual(errors, [])
  console.log('the drawing shows the same process; a step is taken out and brought back')
} catch (error) {
  console.error(await focused(), await todo.innerText().catch(() => ''), (await page.locator('body').innerText()).slice(-900))
  if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/steps-failed.png' })
  await todo.click().catch(() => {})
  console.error(await page.locator('[id^=c-finding]').allInnerTexts())
  throw error
} finally { await browser.close() }
