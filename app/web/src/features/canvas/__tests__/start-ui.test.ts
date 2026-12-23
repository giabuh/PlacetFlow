// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { CATALOG } from './test-catalog.ts'

const OK = { units: 3, unitsWithoutHead: [], usersWithoutUnit: 0, rolesWithoutHolder: [], myGroups: ['hanh-chinh'], canManageOrg: true }
const BAD = {
  units: 0, unitsWithoutHead: ['A', 'B', 'C', 'D'].map((ten) => ({ ma: ten, ten })), usersWithoutUnit: 2,
  rolesWithoutHolder: [1, 2, 3, 4, 5, 6].map((n) => ({ ma: `r${n}`, ten: `R${n}` })), myGroups: [], canManageOrg: true,
}
const card = (data: unknown, extra: Record<string, unknown> = {}) => { const gone: string[] = []; return mountSfc('features/canvas/components/ReadinessCard.vue', { spec: null, data, catalog: CATALOG, userRoles: [], onGo: (r: string) => gone.push(r), ...extra }).then((page) => ({ page, gone })) }

// How many icons of this name the card draws.
const ticks = (page: MountedPage, name: string) => { let n = 0; page.find((p) => { if (p['data-icon'] === name) n++; return false }); return n }

test('every line is a tick when the organization is ready', async () => {
  const { page } = await card(OK)
  for (const s of ['Tổ chức đã sẵn sàng chưa?', 'Có 3 đơn vị', 'Mọi đơn vị đều có trưởng', 'Mọi người dùng đều thuộc một đơn vị', 'Mọi vai trò đều có người giữ', 'Bạn thuộc nhóm Hành chính: quy trình mới sẽ do nhóm này quản lý.']) assert.ok(page.text.includes(s), s)
  assert.equal(ticks(page, 'triangle-alert'), 0)
  assert.equal(ticks(page, 'check'), 4)
})

test('every problem is a warning with a link to the page that fixes it', async () => {
  const { page, gone } = await card(BAD)
  for (const s of ['Chưa có đơn vị nào', '4 đơn vị chưa có trưởng: A, B, C, …', '2 người dùng chưa thuộc đơn vị nào', 'Vai trò R5 chưa có ai giữ: không ai nhận được việc', 'Bạn chưa thuộc nhóm nào quản lý được quy trình. Hãy nhờ quản trị hệ thống thêm bạn vào một nhóm.']) assert.ok(page.text.includes(s), s)
  assert.ok(!page.text.includes('R6'))
  assert.equal(ticks(page, 'check'), 0)
  for (const b of ['Mở Đơn vị', 'Mở Người dùng', 'Mở Vai trò']) assert.ok(page.text.includes(b), b)
  await page.click('go-0'); await page.click('go-1'); await page.click('go-2'); await page.click('go-3')
  assert.deepEqual(gone, ['units', 'units', 'users', 'roles'])
  assert.equal(page.need('go-3').props['aria-label'], 'Mở Vai trò R1')
  assert.ok(page.text.includes('Chưa sẵn sàng'))
})

test('without canManageOrg the lines ask the system administrator', async () => {
  const { page } = await card({ ...BAD, canManageOrg: false })
  assert.ok(!page.text.includes('Mở '))
  assert.equal(page.text.split('Nhờ quản trị hệ thống').length - 1, 8)
})

test('a failed read shows one line', async () => {
  const { page } = await card(null)
  assert.ok(page.text.includes('Chưa đọc được tình trạng tổ chức.'))
})

test('the start card emits its three ways, the describe button needs 20 to 4000 characters', async () => {
  const seen: unknown[] = []
  const page = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, onDescribe: (x: unknown) => seen.push(['describe', x]), onBlank: () => seen.push(['blank']), onFiles: (x: unknown) => seen.push(['files', x]) })
  assert.equal(page.need('start-describe-go').props.disabled, true)
  await page.input('start-describe', 'ngắn quá')
  assert.equal(page.need('start-describe-go').props.disabled, true)
  await page.input('start-describe', '  Nghỉ phép: nhân viên gửi,\ttrưởng nhóm ${x} duyệt  ')
  await page.click('start-describe-go')
  await page.click('start-blank')
  const input = page.need('start-files') as MountedElement & { click?: () => void }
  assert.equal(input.props.accept, '.zip,.xml,.dmn')
  assert.equal(input.props['aria-label'], 'Chọn tệp')
  assert.match(input.props.class as string, /\bsr-only\b/)
  assert.ok('multiple' in input.props)
  let opened = 0
  input.click = () => { opened++ }
  await page.click('start-drop');
  (page.need('start-drop').props.onKeydown as (e: unknown) => void)({ key: 'Enter', preventDefault() {} });
  (page.need('start-drop').props.onKeydown as (e: unknown) => void)({ key: ' ', preventDefault() {} })
  await page.click('start-pick')
  assert.equal(opened, 4)
  const target = { files: ['a.zip'], value: 'a.zip' };
  (input.props.onChange as (e: unknown) => void)({ target })
  assert.equal(target.value, '');
  (page.need('start-drop').props.onDrop as (e: unknown) => void)({ preventDefault() {}, dataTransfer: { files: ['b.xml'] } })
  assert.deepEqual(seen, [['describe', 'Nghỉ phép: nhân viên gửi, trưởng nhóm $ {x} duyệt'], ['blank'], ['files', ['a.zip']], ['files', ['b.xml']]])
  await page.input('start-describe', 'x'.repeat(4001))
  assert.equal(page.need('start-describe-go').props.disabled, true)
})

test('everything that comes from a file stands behind one "Nhập từ tệp", an application package only where it can be installed', async () => {
  const open = async (canInstall: boolean) => {
    let installs = 0
    const page = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, canInstall, onInstall: () => installs++ })
    const behind = (id: string) => { let n: MountedElement | null = page.need(id); while (n && n.tag !== 'details') n = n.parent; return !!n }
    return { page, behind, installs: () => installs }
  }
  const full = await open(true)
  for (const id of ['start-install', 'start-drop', 'start-files', 'start-pick']) assert.ok(full.behind(id), id)
  for (const id of ['start-app-nhap-kho', 'start-blank', 'start-describe']) assert.ok(!full.behind(id), id)
  await full.page.click('start-install')
  assert.equal(full.installs(), 1)
  const files = await open(false)
  assert.equal(files.page.el('start-install') === null, true)
  assert.ok(files.behind('start-pick'))
})

test('the start card lists every application template with its subject and steps', async () => {
  const seen: string[] = []
  const page = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, onApp: (id: string) => seen.push(id) })
  for (const s of ['Tuyển sinh', 'Nhập kho', 'Theo dõi: Lô hàng', 'Kiểm đếm → Cất hàng', 'Kiểm tra → Duyệt chi phí → Sửa chữa', 'Cơ hội bán hàng', 'Tuyển dụng']) assert.ok(page.text.includes(s), s)
  await page.click('start-app-tuyen-dung')
  assert.deepEqual(seen, ['tuyen-dung'])
})

test('the start card lists the bundled templates and emits the chosen id', async () => {
  const seen: string[] = []
  const templates = [{ id: 'mua-sam', name: 'Mua sắm', description: 'Đề nghị mua hàng' }, { id: 'nghi-phep', name: 'Nghỉ phép', description: '' }]
  const page = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, templates, onTemplate: (id: string) => seen.push(id) })
  assert.ok(page.text.includes('Mở quy trình mẫu') && page.text.includes('Đề nghị mua hàng'))
  await page.click('start-template-nghi-phep')
  await page.click('start-template-mua-sam')
  assert.deepEqual(seen, ['nghi-phep', 'mua-sam'])
  const none = await mountSfc('features/canvas/components/StartCard.vue', { spec: null, templates: [] })
  assert.ok(!none.text.includes('Mở quy trình mẫu'))
})
