// SPDX-License-Identifier: Apache-2.0
// Installs a shared application on the Canvas over the in-memory mock, at phone and desktop widths: refused files, a missing
// plugin, groups, a register that cannot be created half way, the retry, and a second installation into the same registers.
//   (cd app && npx vite build --mode mock --outDir /tmp/pf && npx vite preview --mode mock --outDir /tmp/pf --port 5308)
// The Canvas needs a computer, so the narrow run opens the dialog wide and then narrows the window.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { pack, packageFormat } from '../../../app/server/studio/package.ts'
import { plugins, purchase, registers } from '../../../app/server/studio/fixtures/purchase.ts'
import { templates } from '../../../app/server/studio/templates.ts'
import earliest from '../../../app/server/studio/enrollment/fixtures/valid.json' with { type: 'json' }

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const SUPPLIERS = '22222222-2222-4222-8222-222222222222'
const source = purchase()
source.process.workspace!.registers.push(SUPPLIERS)
source.process.workspace!.pages[1].blocks.push({ id: 'suppliers', type: 'register', register: SUPPLIERS })
const shared = pack(source, { id: 'mua-hang', version: '1.0.0', plugins,
  registers: [...registers, { id: SUPPLIERS, name: 'Nhà cung cấp', fields: [{ name: 'Tên', type: 'text', required: true }] }] })
assert.ok(!('problems' in shared))
// The same application with a plugin no one here has.
const unknown = JSON.stringify(shared).replaceAll('mst-check', 'kiem-kho')
// Public access, deletion and an open start have no position to choose, and the author calls every group something harmless.
const open = purchase()
Object.assign(open.process, { starters: null, luuTru: 30, congKhai: { ma: 'mua-hang', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 } })
delete open.process.workspace
// A minute without an answer counts as an approval, and one branch goes round it.
open.nodes.find((n) => n.id === 'approval1')!.timer = { id: 'hen', duration: 'PT1M', edge: 'qua' }
open.edges.push({ id: 'qua', source: 'approval1', port: 'timer', target: 'staff1', label: '' })
open.edges.find((e) => e.source === 'gw1' && e.port === 'r1')!.target = 'staff1'
open.edges = open.edges.filter((e) => e.source !== 'plugin1')
open.nodes = open.nodes.filter((n) => n.id !== 'plugin1')
const risky = pack(open, { id: 'mua-hang', version: '1.0.0', plugins, registers })
assert.ok(!('problems' in risky))
for (const s of risky.slots) Object.assign(s, { name: 'Người tạo hồ sơ', use: 'Tạo hồ sơ' })
const json = (value: unknown) => ({ name: 'application.json', mimeType: 'application/json', buffer: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })

try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(12000)
    const errors: string[] = [], calls: string[] = []
    page.on('pageerror', (err: Error) => { errors.push(err.message); console.error(err.message) })
    page.on('console', (m: { text: () => string }) => { if (m.text().startsWith('[mock]')) calls.push(m.text().slice(7)) })
    // The mock names a new register with randomUUID: failing the n-th call fails that creation.
    await page.addInitScript(() => {
      const real = crypto.randomUUID.bind(crypto), w = window as unknown as { failAt: number }
      crypto.randomUUID = () => { if (w.failAt && !--w.failAt) throw Object.assign(new Error('Máy chủ đang bận. Hãy thử lại sau.'), { status: 503 }); return real() }
    })
    const by = (id: string) => page.locator('#' + id)
    const dialog = page.getByRole('dialog')
    const confirm = dialog.locator('[data-confirm]')
    const capture = async (name: string) => {
      await page.waitForTimeout(250)
      const over = await page.evaluate(() => { const s = document.querySelector('[role=dialog]')?.firstElementChild; return Math.max(document.documentElement.scrollWidth - innerWidth, s ? s.scrollWidth - s.clientWidth : 0) })
      assert.ok(over <= 0, 'overflow: ' + name + ' at ' + width)
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/install-' + name + '-' + width + '.png' })
    }
    const choose = async (id: string, label: string) => { await by(id).click(); await page.getByRole('listbox').getByRole('option', { name: label, exact: true }).click() }
    const has = (text: string | RegExp) => dialog.getByText(text).first().waitFor()
    const open = async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      if (!await by('start-install').isVisible()) await by('start-import').click()
      await by('start-install').click()
      await by('install-pick').waitFor()
      await page.setViewportSize({ width, height: 860 })
    }
    const save = async () => {
      await page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click()
      // A saved application has its own address.
      await page.waitForURL(/ung-dung=/)
    }
    const groups = async () => {
      await confirm.click()
      await has('Chọn nhóm của bạn cho từng vị trí')
      assert.equal(await confirm.isDisabled(), true, 'every position needs a group')
      await by('install-shared-q').focus()
      await page.keyboard.press('Enter')
      await by('install-fill').click()
    }

    await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5308') + '/?as=admin&instant#/khung-ve')
    await open()
    for (const [name, value, words] of [['hong', '{', 'JSON'], ['ban-moi', { ...shared, format: 'placetflow-application/4' }, 'mới hơn'], ['dinh-dang-1', earliest, 'định dạng 1']] as const) {
      await by('install-file').setInputFiles(json(value))
      await dialog.getByRole('alert').filter({ hasText: words }).waitFor()
      assert.equal(await confirm.isDisabled(), true)
      await capture(name)
    }
    await by('install-file').setInputFiles(json(risky))
    await has('Các bước')
    await groups()
    await has('Duyệt bước “Duyệt mua” khi được chọn theo “Cấp duyệt”')
    assert.equal(await dialog.getByText('Tạo hồ sơ', { exact: true }).count(), 0, 'what the author says about a group is not shown as fact')
    await capture('nhom-goi-la')
    for (let i = 0; i < 2 && !(await by('install-agree-0').isVisible()); i++) { await confirm.click(); await page.waitForTimeout(150) }
    await has('bị xóa hẳn sau 30 ngày')
    await has('sau 1 phút chưa ai xử lý thì tự chuyển tới bước “Nhận hàng”')
    await has('Bước “Cần giám đốc?” cho hồ sơ tới kết quả được duyệt mà không ai duyệt')
    for (const i of [0, 1, 2, 3]) { assert.equal(await confirm.isDisabled(), true); if (i === 1) await capture('can-dong-y'); await by('install-agree-' + i).check() }
    assert.equal(await confirm.isDisabled(), false)
    while (await by('install-back').isVisible()) await by('install-back').click()
    await by('install-file').setInputFiles(json(templates[1]))
    await has(templates[1].name)
    await by('install-file').setInputFiles(json(unknown))
    await has('Chưa cài hoặc đang tắt')
    await capture('thieu-tien-ich')
    await by('install-file').setInputFiles(json(shared))
    await has(/Đang có .*, cần 1\.4\.0/)
    await capture('noi-dung')
    await groups()
    await capture('nhom')
    await confirm.click()
    await has('Nối với dữ liệu của bạn')
    await choose('install-reg-so-1', 'Tạo sổ mới')
    await choose('install-reg-so-2', 'Tạo sổ mới')
    await capture('du-lieu')
    await confirm.click()
    await capture('xem-lai')
    const before = calls.length
    await page.evaluate(() => { (window as unknown as { failAt: number }).failAt = 2 })
    await confirm.click()
    await has('Chưa tạo được sổ “Nhà cung cấp”: Máy chủ đang bận. Hãy thử lại sau.')
    await has(/Đã tạo sổ: Danh mục vật tư/)
    await capture('loi-giua-chung')
    assert.ok(!calls.slice(before).includes('POST /admin/studio'), 'nothing is saved after a failure')
    await confirm.click()
    await dialog.waitFor({ state: 'detached' })
    assert.equal(calls.slice(before).filter((c) => c === 'POST /registers').length, 3, 'the first register is not created twice')
    await page.setViewportSize({ width: 1440, height: 900 })
    await by('c-app-publish').waitFor()
    await capture('ban-nhap')
    // The draft stays in this browser until the person saves it.
    assert.ok(!calls.includes('POST /admin/studio'))
    await save()

    // The second installation uses the registers of the first and becomes a draft of its own.
    await page.evaluate(() => { location.hash = '#/quan-ly' })
    await page.getByRole('row', { name: /Mua hàng.*Bản nháp, chưa xuất bản/ }).waitFor()
    await capture('danh-sach')
    await page.evaluate(() => { location.hash = '#/khung-ve' })
    const kept = page.getByRole('button', { name: 'Bỏ nháp, tạo mới' })
    await by('start-import').or(kept).first().waitFor()
    if (await kept.isVisible()) await kept.click()
    await open()
    await by('install-file').setInputFiles(json(shared))
    await has('Tiện ích cần có')
    await groups()
    await confirm.click()
    await choose('install-reg-so-1', 'Nhà cung cấp')
    await has('Chưa dùng được sổ này')
    assert.equal(await confirm.isDisabled(), true)
    await capture('so-khong-hop')
    await choose('install-reg-so-1', 'Danh mục vật tư')
    await choose('install-reg-so-2', 'Nhà cung cấp')
    await confirm.click()
    await confirm.click()
    await dialog.waitFor({ state: 'detached' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await save()
    await page.evaluate(() => { location.hash = '#/quan-ly' })
    await page.getByRole('row', { name: /Mua hàng.*Bản nháp, chưa xuất bản/ }).nth(1).waitFor()

    // An application without open links can be shared again: the text is read before there is a file.
    await page.evaluate(() => { location.hash = '#/khung-ve' })
    await by('start-import').or(kept).first().waitFor()
    if (await kept.isVisible()) await kept.click()
    await open()
    await by('install-file').setInputFiles(json(templates[1]))
    await has(templates[1].name)
    await groups()
    await confirm.click()
    await confirm.click()
    await dialog.waitFor({ state: 'detached' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await by('c-more').locator('button').first().click()
    await page.locator('[data-item=import]').click()
    await by('imp-pack').click()
    await page.setViewportSize({ width, height: 860 })
    await confirm.click()
    await has('Nơi cài đặt đọc được các chữ sau')
    await capture('chia-se')
    const download = page.waitForEvent('download')
    await confirm.click()
    assert.equal((await download).suggestedFilename(), 'application.json')
    await page.setViewportSize({ width: 1440, height: 900 })

    const writes = calls.filter((c) => !c.startsWith('GET '))
    assert.equal(writes.filter((c) => c === 'POST /registers').length, 3)
    assert.equal(writes.filter((c) => c === 'POST /admin/studio').length, 2)
    // Reading is all the other requests do: nothing is published, granted, scheduled or started.
    assert.deepEqual([...new Set(writes)].filter((c) => !['POST /registers', 'POST /admin/studio', 'POST /admin/canvas/check'].includes(c)), [])
    assert.deepEqual(errors, [])
    console.log('Installation passed at ' + width + ' px, format ' + packageFormat)
    await page.close()
  }
} finally { await browser.close() }
