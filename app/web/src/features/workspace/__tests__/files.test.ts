// SPDX-License-Identifier: Apache-2.0
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import type { ResolvedBlock, ResolvedPage } from '../../../../../server/studio/app.ts'
import type { RecordRow, WorkspaceView } from '../../../../../server/workspaces/types.ts'
import { tallyOf } from '../../../../../server/workspaces/tally.ts'
import { sampleData, type BlockData } from '../data.ts'
import { liveData } from '../live.ts'

const FIELDS = [{ id: 'title', name: 'Tên', type: 'string', required: true }, { id: 'scene', name: 'Ảnh hiện trường', type: 'photo', required: true },
  { id: 'attachment', name: 'Báo giá', type: 'file', required: false }, { id: 'sign', name: 'Người nhận ký', type: 'signature', required: false }]
const row = (id: string, values: RecordRow['values']) => ({ id, title: 'Máy ' + id, step: null, outcome: 'approved', startedAt: '2026-12-01T01:00:00Z', since: null, endedAt: '2026-12-02T01:00:00Z', mine: true, taskId: null, values }) as RecordRow
const FULL = row('c1', { title: 'Máy c1', scene: 2, attachment: 'bao-gia.pdf', sign: 1 }), BARE = row('c2', { title: 'Máy c2', scene: null, attachment: null, sign: null })
type Asked = [id: string, field: string, at: number | undefined]
async function show(t: TestContext, block: Partial<ResolvedBlock>, { file, device = 'desktop', attachment = 'bao-gia.pdf' }: { file?: BlockData['file'] | null; device?: string; attachment?: string } = {}) {
  const made: Blob[] = [], gone: string[] = [], asked: Asked[] = [], acts: unknown[] = []
  t.mock.method(URL, 'createObjectURL', (b: Blob) => `blob:${made.push(b)}`)
  t.mock.method(URL, 'revokeObjectURL', (u: string) => { gone.push(u) })
  const page: ResolvedPage = { id: 'p', kind: 'record', title: '', audience: [], nav: false, generated: false, blocks: [{ id: 'b', type: 'summary', fields: FIELDS, ...block } as ResolvedBlock] }
  const app: WorkspaceView = { key: 'x', name: 'X', subject: 'Phiếu', create: 'Tạo', palette: 'teal', waiting: 0, canStart: true, manage: false, definition: 'x:1', open: 'page', steps: [], pages: [page] }
  const answer = file === undefined ? async () => new Blob(['x'], { type: 'image/png' }) : file
  const data: BlockData = { ...sampleData(app), record: { row: { ...FULL, values: { ...FULL.values, attachment } }, events: [], done: [], steps: [] }, records: async () => ({ rows: [FULL, BARE], total: 2, counts: {}, tally: tallyOf([FULL, BARE]), truncated: false }), act: (a) => { acts.push(a) },
    ...(answer && { file: (id, field, at) => { asked.push([id, field, at]); return answer(id, field, at) } }) }
  const view = await mountSfc('features/workspace/PageView.vue', { page, app, data, device })
  t.after(() => view.unmount())
  await view.settle()
  await view.settle()
  const images = () => { const all: Record<string, unknown>[] = []; view.find((p) => { if (p.src) all.push(p); return false }); return all }
  return { view, asked, made, gone, acts, images }
}

test('the page of a case shows its photos and signature by name', async (t) => {
  const { view, asked, images, gone } = await show(t, {})
  assert.deepEqual(asked.toSorted(), [['c1', 'scene', 0], ['c1', 'scene', 1], ['c1', 'sign', 0]])
  assert.deepEqual(images().map((i) => i.alt), ['Ảnh hiện trường 1', 'Ảnh hiện trường 2', 'Người nhận ký'])
  assert.doesNotMatch(view.text, /2 ảnh|Đang tải/)
  view.unmount()
  assert.equal(gone.length, 3)
})

test('a supplier from the list, or the name of one who is not in it: the other is not said to be missing', async (t) => {
  const fields = [{ id: 'sign', name: 'Nhà cung cấp', type: 'string', required: false }, { id: 'title', name: 'Tên nhà cung cấp', type: 'string', required: false, insteadOf: 'sign' }]
  assert.doesNotMatch((await show(t, { fields: [fields[0]!, { ...fields[1]!, id: 'khac' }] })).view.text, /Chưa có/)
  assert.doesNotMatch((await show(t, { fields: [{ ...fields[0]!, id: 'mst' }, { ...fields[1]!, insteadOf: 'mst' }] })).view.text, /Chưa có/)
})

test('a photo that does not load says so and can be tried again', async (t) => {
  let down = true
  const { view, images } = await show(t, { fields: [FIELDS[3]!] }, { file: async () => { if (down) throw new Error('mạng'); return new Blob(['x']) } })
  assert.match(view.text, /Không tải được ảnh/)
  down = false
  await view.press('Thử lại')
  await view.settle()
  assert.equal(images().length, 1)
  assert.doesNotMatch(view.text, /Không tải được/)
})

type Tab = { closed: boolean; opener: unknown; location: { href: string }; document: { title: string }; close: () => void }
// The browser's tabs: blocked, window.open answers null as a popup blocker makes it.
async function openable(t: TestContext, { blocked = false, name = 'bao-gia.pdf' } = {}) {
  const tabs: Tab[] = [], before = globalThis.window
  const tab = (): Tab => ({ closed: false, opener: 'page', location: { href: '' }, document: { title: '' }, close() { this.closed = true } })
  globalThis.window = { open: () => { if (blocked) return null; tabs.push(tab()); return tabs.at(-1) } } as unknown as typeof window
  t.after(() => { globalThis.window = before })
  const answer = {} as { yes: (b: Blob) => void; no: (e: Error) => void }
  const shown = await show(t, { fields: [FIELDS[2]!] }, { attachment: name, file: () => new Promise((yes, no) => { Object.assign(answer, { yes, no }) }) })
  return { ...shown, tabs, answer }
}
const PDF = () => new Blob(['x'], { type: 'application/pdf' })

test('a file opens in a tab made by the press itself and filled when the file is there', async (t) => {
  const { view, asked, tabs, answer } = await openable(t)
  assert.deepEqual(asked, [])
  await view.press('bao-gia.pdf')
  assert.deepEqual([tabs.length, tabs[0]!.opener, tabs[0]!.location.href], [1, null, ''])
  assert.match(view.text, /Đang mở/)
  answer.yes(PDF())
  await view.settle()
  assert.deepEqual([tabs[0]!.location.href, tabs[0]!.closed], ['blob:1', false])
  assert.doesNotMatch(view.text, /Đang mở|chặn/)
})

test('when the file does not come its empty tab is closed and the page says so', async (t) => {
  const { view, asked, tabs, answer } = await openable(t)
  await view.press('bao-gia.pdf')
  answer.no(new Error('Không tìm thấy'))
  await view.settle()
  assert.equal(tabs[0]!.closed, true)
  assert.match(view.text, /Chưa mở được tệp/)
  await view.press('bao-gia.pdf')
  answer.yes(PDF())
  await view.settle()
  assert.deepEqual([asked.length, tabs[1]!.location.href], [2, 'blob:1'])
  assert.doesNotMatch(view.text, /Chưa mở được/)
})

test('leaving the page while a file is on its way closes its empty tab', async (t) => {
  const { view, tabs, answer, made } = await openable(t)
  await view.press('bao-gia.pdf')
  view.unmount()
  assert.equal(tabs[0]!.closed, true)
  answer.yes(PDF())
  await view.settle()
  assert.equal(made.length, 0)
})

test('a blocked tab is told, with a link that opens the file', async (t) => {
  const { view, answer, gone } = await openable(t, { blocked: true })
  await view.press('bao-gia.pdf')
  answer.yes(PDF())
  await view.settle()
  assert.match(view.text, /Trình duyệt đã chặn thẻ mới/)
  assert.ok(view.find((p) => p.href === 'blob:1' && p.target === '_blank'))
  view.unmount()
  assert.deepEqual(gone, ['blob:1'])
})

test('a file the browser does not draw is saved, with no empty tab', async (t) => {
  const { view, tabs, answer } = await openable(t, { name: 'ghi-chu.txt' })
  const before = globalThis.document, saved: { download?: string }[] = []
  globalThis.document = { ...before, createElement: () => { const a: { click(): void; download?: string } = { click() {} }; saved.push(a); return a } } as unknown as Document
  t.after(() => { globalThis.document = before })
  await view.press('ghi-chu.txt')
  answer.yes(new Blob(['x'], { type: 'text/plain' }))
  await view.settle()
  assert.deepEqual([tabs.length, saved.map((a) => a.download)], [0, ['ghi-chu.txt']])
})

test('the table asks for a picture only when it is opened', async (t) => {
  const { view, asked, images, acts } = await show(t, { type: 'records', view: 'table' })
  assert.deepEqual(asked, [])
  await view.press('2 ảnh')
  await view.settle()
  assert.deepEqual(asked, [['c1', 'scene', 0], ['c1', 'scene', 1]])
  assert.equal(images().length, 2)
  assert.match(view.text, /Ảnh hiện trường: Máy c1/)
  await view.press('Đóng')
  assert.equal(images().length, 0)
  assert.deepEqual(acts, [])
})

test('a card of the gallery starts with the first photo of its case', async (t) => {
  const { asked, images, acts, view } = await show(t, { type: 'records', view: 'gallery' })
  assert.deepEqual(asked, [['c1', 'scene', 0]])
  assert.deepEqual(images().map((i) => i.alt), ['Ảnh hiện trường 1'])
  ;(view.find((p) => p['data-case'] === 'c1')!.props.onClick as () => void)()
  assert.deepEqual(acts, [{ kind: 'record', id: 'c1' }])
})

test('a preview has no files, so it keeps the count and the name', async (t) => {
  const { view, images } = await show(t, {}, { file: null })
  assert.equal(images().length, 0)
  assert.match(view.text, /2 ảnh/)
  assert.match(view.text, /bao-gia\.pdf/)
  assert.match(view.text, /Đã ký/)
})

test('a file is asked for by its field, never by where it is stored', async () => {
  const paths: string[] = []
  const data = liveData('kho a', (async (path: string) => { paths.push(path); return new Blob() }) as never, () => {}, () => false)
  await data.file!('c/1', 'scene', 1)
  await data.file!('c1', 'attachment')
  assert.deepEqual(paths, ['/workspaces/kho%20a/records/c%2F1/files/scene/1', '/workspaces/kho%20a/records/c1/files/attachment'])
})
