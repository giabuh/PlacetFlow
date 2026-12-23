// SPDX-License-Identifier: Apache-2.0
// The install dialog as a person uses it, from the file to the draft, with register creation failing half way.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import { pack, type Package } from '../../../../../server/studio/package.ts'
import { plugins, purchase, registers, REGISTER } from '../../../../../server/studio/fixtures/purchase.ts'
import { packages } from '../../../../../server/studio/templates.ts'
import type { CanvasGraph } from '../model/types.ts'

const OTHER = '22222222-2222-4222-8222-222222222222'
const source = purchase()
source.process.workspace!.registers.push(OTHER)
source.process.workspace!.pages[1].blocks.push({ id: 'phieu', type: 'register', register: OTHER })
const shared = pack(source, { id: 'mua-hang', version: '1.0.0', plugins, registers: [...registers, { id: OTHER, name: 'Nhà cung cấp', fields: [{ name: 'Tên', type: 'text', required: true }] }] }) as Package
const roles = [{ ma: 'kho', ten: 'Kho' }, { ma: 'cat', ten: 'Cất hàng' }]
const jsonFile = (v: unknown) => { const b = new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v)); return { name: 'application.json', size: b.length, arrayBuffer: async () => b.slice().buffer } }

async function open(props: Record<string, unknown> = {}) {
  const drafts: CanvasGraph[] = []
  let reloads = 0
  const page = await mountSfc('features/canvas/components/AppInstallDialog.vue', { spec: null, inline: true, roles, createRegister: async () => { throw new Error('unexpected') },
    onInstall: (g: CanvasGraph) => drafts.push(g), onRegisters: () => { reloads++ }, ...props })
  const choose = async (v: unknown) => {
    (page.need('install-file').props.onChange as (e: unknown) => void)({ target: { files: [jsonFile(v)], value: 'x' } })
    await new Promise((r) => setTimeout(r, 30))
    await page.settle()
  }
  // UiSelect lists its options by position, so the label gives the place.
  const select = async (id: string, label: string) => {
    await page.click(id)
    const list = page.find((p) => p.role === 'listbox')!
    const all = (n: MountedElement): string => n.text + n.children.map(all).join('')
    const options = (n: MountedElement): MountedElement[] => (n.props.role === 'option' ? [n] : n.children.flatMap(options))
    const option = options(list).find((o) => all(o).trim() === label)
    assert.ok(option, label);
    (option.props.onClick as (e: unknown) => void)({ target: option })
    await page.settle()
  }
  const fill = async () => {
    // The shared group for every empty position.
    const input = page.need('install-shared-q');
    (input.props.onFocus as () => void)()
    await page.settle()
    await page.click('install-shared-o-kho')
    await page.click('install-fill')
  }
  return { page, drafts, reloads: () => reloads, choose, select, fill }
}
const disabled = (el: MountedElement) => el.props.disabled === true || el.props.disabled === ''

test('an application without data needs a file, groups and a review', async () => {
  const { page, drafts, choose, fill } = await open()
  assert.ok(disabled(page.need('install-next')))
  await choose(packages[1])
  for (const s of ['Nghỉ phép', 'Duyệt đơn, Ghi nhận ngày phép', 'Người tạo hồ sơ']) assert.ok(page.text.includes(s), s)
  await page.click('install-next')
  assert.ok(disabled(page.need('install-next')))
  await fill()
  await page.click('install-next')
  assert.ok(page.text.includes('Kiểm tra trước khi tạo bản nháp'))
  assert.equal(drafts.length, 0)
  await page.click('install-next')
  assert.equal(drafts.length, 1)
  assert.deepEqual([drafts[0].process.key, drafts[0].process.keySource, drafts[0].process.managers], ['pfapp-moi', 'imported', ['kho']])
})

test('a group is described by what the graph gives it, not by what the file says', async () => {
  const { page, choose, fill } = await open()
  const lying = structuredClone(packages[1])
  for (const s of lying.slots) Object.assign(s, { name: 'Người tạo hồ sơ', use: 'Chỉ xem' })
  await choose(lying)
  await page.click('install-next')
  for (const s of ['“Người tạo hồ sơ”', 'Tên trong ngoặc kép do người làm gói đặt', 'Duyệt bước “Duyệt đơn”', 'Quản lý ứng dụng']) assert.ok(page.text.includes(s), s)
  assert.ok(!page.text.includes('Chỉ xem'))
  await fill()
  await page.click('install-next')
  assert.ok(page.text.includes('Duyệt bước “Duyệt đơn”'))
})

test('public access and deletion wait for a tick of their own, again for every file', async () => {
  const g = purchase()
  Object.assign(g.process, { starters: null, luuTru: 30, congKhai: { ma: 'mua-hang', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 } })
  g.process.workspace = undefined
  delete g.process.workspace
  const risky = pack(g, { id: 'mua-hang', version: '1.0.0', plugins, registers })
  assert.ok(!('problems' in risky), JSON.stringify(risky))
  const { page, drafts, choose, fill } = await open()
  const reach = async () => { await choose(risky); await page.click('install-next'); await fill(); await page.click('install-next'); await page.click('install-next') }
  const tick = async (i: number, on = true) => {
    const el = page.need('install-agree-' + i);
    (el.props['onUpdate:modelValue'] as (v: string[]) => void)(on ? [...ticked, el.props.value as string] : ticked.filter((x) => x !== el.props.value))
    ticked = on ? [...ticked, el.props.value as string] : ticked.filter((x) => x !== el.props.value)
    await page.settle()
  }
  let ticked: string[] = []
  await reach()
  for (const s of ['Mọi người có tài khoản đều tạo được', 'mà không cần đăng nhập', 'bị xóa hẳn sau 30 ngày', 'thêm dòng vào “Nguồn dữ liệu 2”', 'tiện ích “mst-check”']) assert.ok(page.text.includes(s), s)
  assert.ok(disabled(page.need('install-next')))
  await tick(0)
  assert.ok(disabled(page.need('install-next')))
  await tick(1)
  assert.ok(!disabled(page.need('install-next')))
  for (let i = 0; i < 3; i++) await page.click('install-back')
  ticked = []
  await reach()
  assert.ok(disabled(page.need('install-next')))
  assert.equal(drafts.length, 0)
})

test('a bad file explains itself and leaves nothing behind', async () => {
  const { page, choose } = await open()
  await choose('{')
  assert.ok(page.text.includes('JSON'))
  await choose(packages[0])
  assert.ok(page.text.includes('Bảo trì thiết bị'))
  await choose({ ...shared, format: 'placetflow-application/4' })
  assert.ok(page.text.includes('mới hơn'))
  assert.ok(!page.text.includes('Bảo trì thiết bị'))
  assert.ok(disabled(page.need('install-next')))
})

test('a group with the same name is offered, never chosen', async () => {
  const { page, choose } = await open()
  await choose(shared)
  assert.ok(page.text.includes('Chưa cài hoặc đang tắt'))
  await page.click('install-next')
  const slot = shared.slots.find((s) => s.name === 'Cất hàng')!
  assert.ok(disabled(page.need('install-next')))
  await page.click('install-suggest-' + slot.id)
  assert.equal(page.el('install-suggest-' + slot.id), null)
})

test('a register that was created is named and used again after a later one fails', async () => {
  const sent: string[] = []
  let fail: Error | null = Object.assign(new Error('Bạn không có quyền thực hiện thao tác này.'), { status: 403 })
  const { page, drafts, reloads, choose, select, fill } = await open({ createRegister: async (body: { name: string; fields: unknown[] }) => {
    sent.push(body.name)
    if (body.name === 'Nhà cung cấp' && fail) throw fail
    return { id: body.name === 'Nhà cung cấp' ? OTHER : REGISTER, name: body.name, fields: body.fields }
  } })
  await choose(shared)
  await page.click('install-next')
  await fill()
  await page.click('install-next')
  assert.ok(disabled(page.need('install-next')))
  for (const r of shared.registers) await select('install-reg-' + r.id, 'Tạo sổ mới')
  await page.click('install-next')
  for (const s of ['Tạo sổ mới “Danh mục vật tư”', 'Nguồn dữ liệu 1: Chọn nguồn dữ liệu', 'mst-check: Chưa cài hoặc đang tắt']) assert.ok(page.text.includes(s), s)
  await page.click('install-next')
  await page.settle()
  assert.equal(drafts.length, 0)
  for (const s of ['Chưa tạo được sổ “Nhà cung cấp”: Bạn không có quyền', 'Đã tạo sổ: Danh mục vật tư']) assert.ok(page.text.includes(s), s)
  assert.ok(!page.text.includes('có thể đã được tạo'))
  // No answer at all: the register may exist, so the list is read again.
  fail = new Error('Failed to fetch')
  const before = reloads()
  await page.click('install-next')
  await page.settle()
  assert.ok(page.text.includes('có thể đã được tạo'))
  assert.equal(reloads(), before + 1)
  fail = null
  await page.click('install-next')
  await page.settle()
  assert.deepEqual(sent, ['Danh mục vật tư', 'Nhà cung cấp', 'Nhà cung cấp', 'Nhà cung cấp'])
  assert.deepEqual(drafts[0].process.workspace!.registers, [REGISTER, OTHER])
})

test('an existing register that does not fit is explained and stops the step', async () => {
  const wrong = { id: OTHER, name: 'Sổ khách', parent: null, manage: true, fields: [{ name: 'Ngày', type: 'date', required: true }] }
  const { page, choose, select, fill } = await open({ registers: [wrong, { ...wrong, id: REGISTER, name: 'Vật tư', fields: registers[0].fields }] })
  await choose(shared)
  await page.click('install-next')
  await fill()
  await page.click('install-next')
  await select('install-reg-so-2', 'Vật tư')
  await select('install-reg-so-1', 'Sổ khách')
  assert.ok(page.text.includes('Chưa dùng được sổ này'))
  assert.ok(page.text.includes('Cột 1 là “Ngày” (Ngày), gói cần “Tên vật tư” (Văn bản).'))
  assert.ok(disabled(page.need('install-next')))
  await select('install-reg-so-1', 'Vật tư')
  assert.ok(!disabled(page.need('install-next')))
})

test('a register created before the dialog was closed is named and offered when it opens again', async () => {
  const sent: string[] = []
  const book = { id: REGISTER, name: 'Vật tư của tôi', fields: registers[0].fields, parent: null, manage: true }
  const create = (fail: boolean) => async (body: { name: string }) => {
    sent.push(body.name)
    if (body.name === 'Nhà cung cấp' && fail) throw Object.assign(new Error('Không có quyền'), { status: 403 })
    return body.name === 'Nhà cung cấp' ? { ...book, id: OTHER, name: body.name } : book
  }
  const run = async (d: Awaited<ReturnType<typeof open>>, first: string) => {
    await d.choose(shared)
    await d.page.click('install-next')
    await d.fill()
    await d.page.click('install-next')
    await d.select('install-reg-so-1', first)
    await d.select('install-reg-so-2', 'Tạo sổ mới')
    await d.page.click('install-next')
    await d.page.click('install-next')
    await d.page.settle()
  }
  await run(await open({ createRegister: create(true) }), 'Tạo sổ mới')
  const again = await open({ createRegister: create(false), registers: [book] })
  await run(again, 'Dùng sổ vừa tạo')
  assert.deepEqual(sent, ['Danh mục vật tư', 'Nhà cung cấp', 'Nhà cung cấp'])
  assert.deepEqual(again.drafts[0].process.workspace!.registers, [REGISTER, OTHER])
  // Installed now, so the next copy starts from nothing. One that is no longer in the list is not offered either.
  const next = await open({ registers: [book] })
  await next.choose(shared)
  assert.ok(!next.page.text.includes('Đã tạo sổ'))
})
