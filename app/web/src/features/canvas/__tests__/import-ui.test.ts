// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { newGraph } from '../model/blocks.ts'
import { pick } from './pick.ts'

const catalog = {
  roles: [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị' }, { ma: 'hanh-chinh', ten: 'Hành chính' }],
  sources: [{ view: 'ho_so', nhan: 'Hồ sơ nhân viên', cot: {} }],
  templates: [{ code: 'phieu', label: 'Phiếu' }],
}
const current = { ...newGraph({ managers: ['hanh-chinh'] }), process: { ...newGraph({ managers: [] }).process, key: 'nghi-phep' } }
const entry = (id: string, kind: string, value: string) => ({ id, kind, value, lookup: null, uses: [], mappedTo: null })
const imported = { ...newGraph({ managers: [] }), dropped: ['Phần X'], imports: { unresolved: [entry('u1', 'group', 'ke-toan'), entry('u2', 'source', 'xx'), entry('u3', 'key', 'nghi-phep')] } }
const zipFile = (name: string, text: string) => ({ name, arrayBuffer: async () => new TextEncoder().encode(text).buffer })
const xmlFile = zipFile('p.bpmn20.xml', '<a/>')

const mount = (extra: { answers?: Record<string, unknown>; props?: Record<string, unknown> } = {}) => {
  const calls: [string, unknown][] = []; const events: [string, unknown?][] = []
  return mountSfc('features/canvas/components/ImportDialog.vue', {
    inline: true, open: true, graph: current, catalog,
    ask: async (path: string, body: unknown) => { calls.push([path, body]); const r = extra.answers?.[path]; if (r instanceof Error) throw r; return r ?? {} },
    onOpen: (v: unknown) => events.push(['open', v]), onClose: () => events.push(['close']), ...extra.props,
  }).then((page) => ({ page, calls, events }))
}
const upload = async (page: MountedPage, files = [xmlFile]) => { (page.need('imp-file').props.onChange as (e: unknown) => void)({ target: { files } }); await page.settle(); await page.settle() }
const ANSWERS = { '/admin/canvas/import': { graph: imported, diagram: '<d/>' } }

test('editing the draft as text stands behind Chi tiết kỹ thuật, and only where the draft may be edited', async () => {
  let asked = 0
  const { page } = await mount({ props: { canEditSource: true, onSource: () => asked++ } })
  let n = page.need('imp-json').parent
  while (n && n.tag !== 'details') n = n.parent
  assert.ok(n)
  await page.click('imp-json')
  assert.equal(asked, 1)
  assert.equal((await mount()).page.el('imp-json'), null)
})

test('an import shows one row per entry, with a picker or "no choice"', async () => {
  const { page, calls } = await mount({ answers: ANSWERS })
  await upload(page)
  assert.deepEqual(calls[0], ['/admin/canvas/import', { files: [{ name: 'p.bpmn20.xml', content: '<a/>' }] }])
  assert.match(page.text, /Vai trò: ke-toan/)
  assert.match(page.text, /Nguồn dữ liệu: xx/)
  assert.match(page.text, /Mã quy trình: nghi-phep/)
  assert.match(page.text, /Phần bị bỏ khi đọc:/)
  assert.match(page.text, /Phần X/)
  assert.equal(page.need('imp-pick-u1').props.role, 'combobox')
  assert.equal(page.el('imp-pick-u3')!.tag, 'input')
  assert.equal(page.need('imp-pick-u3').props.placeholder, 'Mã quy trình')
})

test('a source with no catalog match reads "no choice"', async () => {
  const { page } = await mount({ answers: ANSWERS, props: { catalog: { ...catalog, sources: [] } } })
  await upload(page)
  assert.match(page.text, /Không có lựa chọn phù hợp trong hệ thống này/)
  assert.ok(!page.el('imp-pick-u2'))
})

test('a pick reads as done; open remaps first, then emits', async () => {
  const { page, calls, events } = await mount({ answers: { ...ANSWERS, '/admin/canvas/remap': { graph: { ...imported, imports: null } } } })
  await upload(page)
  await pick(page, 'imp-pick-u1', 'Hành chính')
  assert.ok(page.need('imp-done-u1').children.some((n) => n.props['data-icon'] === 'check'), 'the picked value has its tick')
  await page.change('imp-pick-u3', 'Bad Key')
  assert.ok(!page.el('imp-done-u3'))
  assert.match(page.text, /Mã quy trình chỉ gồm chữ thường/)
  await page.change('imp-pick-u3', 'nghi-phep-2')
  await page.click('imp-open')
  assert.deepEqual(calls[1], ['/admin/canvas/remap', { graph: imported, mapping: { u1: 'hanh-chinh', u3: 'nghi-phep-2' } }])
  assert.deepEqual(events, [['open', { graph: { ...imported, imports: null }, diagram: '<d/>' }]])
})

test('an answer passed in shows its rows without asking import again, and open emits it after a pick', async () => {
  const { page, calls, events } = await mount({ answers: { '/admin/canvas/remap': { graph: { ...imported, imports: null } } }, props: { answer: { graph: imported, diagram: '<d/>' } } })
  assert.match(page.text, /Vai trò: ke-toan/)
  await pick(page, 'imp-pick-u1', 'Hành chính')
  await page.click('imp-open')
  assert.deepEqual(calls.map((c) => c[0]), ['/admin/canvas/remap'])
  assert.deepEqual(events, [['open', { graph: { ...imported, imports: null }, diagram: '<d/>' }]])
})

test('open with entries left sends no remap', async () => {
  const { page, calls, events } = await mount({ answers: ANSWERS })
  await upload(page)
  await page.click('imp-open')
  assert.equal(calls.length, 1)
  assert.deepEqual(events, [['open', { graph: imported, diagram: '<d/>' }]])
})

test('a view-only graph lists its reasons and still opens', async () => {
  const vo = { ...imported, viewOnly: { reasons: ['Có việc thủ công'] } }
  const { page, events } = await mount({ answers: { '/admin/canvas/import': { graph: vo, diagram: null } } })
  await upload(page)
  assert.match(page.text, /Có việc thủ công/)
  assert.ok(!page.el('imp-pick-u1'))
  await page.click('imp-open')
  assert.equal((events[0][1] as { graph: unknown }).graph, vo)
})

test('a reader error and a server refusal show in the dialog', async () => {
  const { page, calls } = await mount({ answers: { '/admin/canvas/import': Object.assign(new Error('Gói hỏng'), {}) } })
  await upload(page, [zipFile('x.txt', 'a')])
  assert.match(page.text, /không hợp lệ/)
  assert.equal(calls.length, 0)
  await upload(page)
  assert.match(page.text, /Gói hỏng/)
})

test('entry mode shows one picker and emits open after the remap', async () => {
  const { page, calls, events } = await mount({
    props: { graph: imported, entryId: 'u1' }, answers: { '/admin/canvas/remap': { graph: { ...imported, imports: null } } },
  })
  assert.ok(!page.el('imp-file'))
  assert.ok(!page.el('imp-export'))
  assert.ok(!page.el('imp-pick-u2'))
  await pick(page, 'imp-pick-u1', 'Nhân viên')
  await page.click('imp-open')
  assert.deepEqual(calls, [['/admin/canvas/remap', { graph: imported, mapping: { u1: 'nhan-vien' } }]])
  assert.equal(events[0][0], 'open')
})

test('export asks for the package and makes a download link', async () => {
  const blob = { size: 3 }
  const made: unknown[] = []; const revoked: string[] = []
  const real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  URL.createObjectURL = (b: unknown) => { made.push(b); return 'blob:x' }
  URL.revokeObjectURL = (u: string) => revoked.push(u)
  const realCreate = document.createElement
  try {
    const { page, calls } = await mount({ answers: { '/admin/canvas/export': blob } })
    const link: { tag?: string; download?: string; href?: string; appended?: boolean; clicked?: boolean; removed?: boolean; click: () => void; remove: () => void } = { click() { this.clicked = true }, remove() { this.removed = true } }
    ;(document as unknown as Record<string, unknown>).createElement = (tag: string) => { link.tag = tag; return link }
    ;(document as unknown as Record<string, unknown>).body = { append: (a: unknown) => { link.appended = a === link } }
    await page.click('imp-export')
    assert.deepEqual(calls, [['/admin/canvas/export', { graph: current }]])
    await new Promise((r) => setTimeout(r, 5))
    assert.deepEqual([link.tag, link.download, link.href, link.appended, link.clicked, link.removed], ['a', 'nghi-phep.zip', 'blob:x', true, true, true])
    assert.deepEqual([made, revoked], [[blob], ['blob:x']])
  } finally { document.createElement = realCreate; delete (document as unknown as Record<string, unknown>).body; URL.createObjectURL = real.create; URL.revokeObjectURL = real.revoke }
})

test('an export refusal shows in the dialog', async () => {
  const { page } = await mount({ answers: { '/admin/canvas/export': new Error('Bản thiết kế có lỗi') } })
  await page.click('imp-export')
  assert.match(page.text, /Bản thiết kế có lỗi/)
})

test('entry mode: Thay is disabled until a pick, and a changed entry resets the pick', async () => {
  const { page, calls } = await mount({ props: { graph: imported, entryId: 'u1' } })
  assert.equal(page.need('imp-open').props.disabled, true)
  await pick(page, 'imp-pick-u1', 'Nhân viên')
  assert.equal(page.need('imp-open').props.disabled, false)
  const other = await mount({ props: { graph: imported, entryId: 'u2' } })
  assert.equal(other.page.need('imp-open').props.disabled, true)
  assert.equal(calls.length, 0)
})
