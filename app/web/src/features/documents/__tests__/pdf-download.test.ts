// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { taskDetail } from '../../../../dev/fixtures.ts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'

const DOC = {
  id: '5cd1a0b2-1111-4444-8888-000000000001',
  doc_type_label: 'Đề nghị mua sắm',
  holder_id: 'nv.kho',
  full_name: 'Bùi Văn Tài',
  issued_at: '2026-11-19T15:40:00.000Z',
  expires_at: '2026-12-31',
  status: 'hop-le',
  can_revoke: true,
  can_reissue: false,
}

type FakeLink = { tag: string; href?: string; download?: string; appended?: boolean; clicked?: boolean; removed?: boolean; click: () => void; remove: () => void }
type FakeTab = { closed: boolean; location: { href: string }; document: { title: string }; close: () => void }
type MockEnv = { tabs: FakeTab[]; block: () => void; made: [string, unknown][]; revoked: string[]; opened: unknown[][]; links: FakeLink[]; installDoc: () => void }

function withBrowserMocks(fn: (env: MockEnv) => Promise<void> | void) {
  const realUrl = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  const realWin = globalThis.window
  const made: [string, unknown][] = []
  const revoked: string[] = []
  const opened: unknown[][] = []
  const tabs: FakeTab[] = []
  let blocked = false
  const links: FakeLink[] = []
  URL.createObjectURL = (b: Blob | MediaSource) => { const u = `blob:pdf-${made.length + 1}`; made.push([u, b]); return u }
  URL.revokeObjectURL = (u: string) => { revoked.push(u) }
  globalThis.window = { ...(realWin ?? {}), open: (...args: unknown[]) => {
    opened.push(args)
    if (blocked) return null
    tabs.push({ closed: false, location: { href: '' }, document: { title: '' }, close() { this.closed = true } })
    return tabs.at(-1)
  } } as unknown as Window & typeof globalThis
  const installDoc = () => {
    (globalThis.document as unknown as { createElement: (tag: string) => FakeLink }).createElement = (tag: string) => {
      const a: FakeLink = { tag, click() { this.clicked = true }, remove() { this.removed = true } }
      links.push(a)
      return a
    }
    ;(globalThis.document as unknown as { body: { append: (a: FakeLink) => void } }).body = { append: (a: FakeLink) => { a.appended = true } }
  }
  return Promise.resolve(fn({ tabs, block: () => { blocked = true }, made, revoked, opened, links, installDoc })).finally(() => {
    URL.createObjectURL = realUrl.create
    URL.revokeObjectURL = realUrl.revoke
    globalThis.window = realWin
  })
}

test('Documents.vue: "Tải về" downloads VB-YYYY-XXXXXXXX.pdf and revokes the URL; "Xem" opens a tab and revokes later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await withBrowserMocks(async ({ tabs, made, revoked, opened, links, installDoc }) => {
    const blob = { size: 42, type: 'application/pdf' }
    const calls: string[] = []
    const callApi = async (path: string) => {
      calls.push(path)
      if (path === '/documents') return [DOC]
      if (path === `/documents/${DOC.id}/pdf`) return blob
      throw new Error(`unexpected ${path}`)
    }
    const page = await mountSfc('features/documents/Documents.vue', {
      busy: '',
      callApi,
      provide: { [RUN]: (_label: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) },
    } as Parameters<typeof mountSfc>[1]) as Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
    installDoc()

    await page.click('them-' + DOC.id)
    await page.press('Tải về')
    assert.equal(links.length, 1)
    assert.deepEqual(
      [links[0].tag, links[0].download, links[0].href, links[0].appended, links[0].clicked, links[0].removed],
      ['a', 'VB-2026-5CD1A0B2.pdf', 'blob:pdf-1', true, true, true],
    )
    assert.equal(opened.length, 0)
    t.mock.timers.tick(1)
    assert.deepEqual(revoked, ['blob:pdf-1'])

    await page.click('xem-' + DOC.id)
    assert.deepEqual(opened, [['', '_blank']])
    assert.equal(tabs[0].location.href, 'blob:pdf-2')
    assert.deepEqual(revoked, ['blob:pdf-1'])
    t.mock.timers.tick(60_000)
    assert.deepEqual(revoked, ['blob:pdf-1', 'blob:pdf-2'])
    assert.equal(made.length, 2)
    page.unmount()
  })
})

test('RequestTrack.vue: recipient page offers both "Tải PDF" (named by document code) and "Xem văn bản" (new tab)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await withBrowserMocks(async ({ tabs, revoked, opened, links, installDoc }) => {
    const blob = { size: 99, type: 'application/pdf' }
    const docId = 'ab5b9900-2222-4444-8888-000000000002'
    const callApi = async (path: string) => {
      if (path === '/requests/p1/timeline') {
        return {
          processInstanceId: 'p1',
          process: 'Đề nghị mua sắm',
          title: 'Mua giấy in',
          status: 'Đã duyệt',
          done: true,
          running: false,
          taskId: null,
          documentId: docId,
          steps: [],
          progress: null,
          events: [{ at: '2026-11-19T15:41:00.000Z', text: 'Đã cấp văn bản' }],
          seals: [],
        }
      }
      if (path === `/documents/${docId}/pdf`) return blob
      throw new Error(`unexpected ${path}`)
    }
    const page = await mountSfc('features/requests/RequestTrack.vue', {
      id: 'p1',
      busy: '',
      leader: false,
      callApi,
      provide: { [RUN]: (_label: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} },
    } as Parameters<typeof mountSfc>[1]) as Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
    installDoc()

    await page.press('Tải PDF')
    assert.equal(links.length, 1)
    assert.equal(links[0].download, 'VB-2026-AB5B9900.pdf')
    assert.equal(opened.length, 0)
    t.mock.timers.tick(1)
    assert.deepEqual(revoked, ['blob:pdf-1'])

    await page.press('Xem văn bản')
    assert.deepEqual(opened, [['', '_blank']])
    assert.equal(tabs[0].location.href, 'blob:pdf-2')
    t.mock.timers.tick(60_000)
    assert.deepEqual(revoked, ['blob:pdf-1', 'blob:pdf-2'])
    page.unmount()
  })
})

type Page = Awaited<ReturnType<typeof mountSfc>> & { unmount: () => void }
const TIMELINE = { processInstanceId: 'p1', process: 'Quy trình', title: 'Mua giấy in', status: 'Đã duyệt', done: true, running: false, taskId: null, documentId: DOC.id, steps: [], progress: null, events: [], seals: [] }
// The three screens that open a file they must fetch first: what each needs, and the button that opens it.
const SCREENS = [
  { file: 'features/documents/Documents.vue', button: 'XemVB-2026-5CD1A0B2', props: {} },
  { file: 'features/requests/RequestTrack.vue', button: 'Xem văn bản', props: { id: 'p1', leader: false } },
  { file: 'features/requests/TaskDetail.vue', button: 'bao-gia.pdf', props: { task: { ...taskDetail('task-1'), details: [{ id: 'attachment', name: 'Báo giá', value: '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/bao-gia.pdf' }] } } },
]
for (const { file, button, props } of SCREENS) {
  const mount = async (settle: () => Promise<unknown>) => {
    const failures: string[] = []
    const page = await mountSfc(file, { busy: '', ...props,
      callApi: async (path: string) => path === '/documents' ? [DOC] : path.endsWith('/timeline') ? TIMELINE : /^\/(documents\/.*\/pdf|files\/)/.test(path) ? settle() : {},
      provide: { [RUN]: async (_label: string, fn: () => unknown) => { try { return await fn() } catch (e) { failures.push((e as Error).message) } }, [RELOAD]: ref(0), [NAVIGATE]: () => {} },
    } as Parameters<typeof mountSfc>[1]) as Page
    await page.settle()
    return { page, failures }
  }
  const pdf = async () => ({ size: 1, type: 'application/pdf' })

  test(`${file}: a blocked tab is told, with a link that opens the file`, () => withBrowserMocks(async ({ block, revoked }) => {
    const { page } = await mount(pdf)
    block()
    await page.press(button)
    await page.settle()
    assert.match(page.text, /Trình duyệt đã chặn thẻ mới/)
    assert.ok(page.find((x) => x.href === 'blob:pdf-1' && x.target === '_blank'))
    page.unmount()
    assert.deepEqual(revoked, ['blob:pdf-1'])
  }))

  test(`${file}: the tab is made by the press; it is closed when the file does not come or the screen is left`, () => withBrowserMocks(async ({ tabs, made }) => {
    let settle!: { yes: (b: unknown) => void; no: (e: Error) => void }
    const { page, failures } = await mount(() => new Promise((yes, no) => { settle = { yes, no } }))
    await page.press(button)
    assert.deepEqual([tabs.length, tabs[0].location.href, tabs[0].closed], [1, '', false])
    settle.no(new Error('Không tìm thấy tệp'))
    await page.settle()
    assert.deepEqual([tabs[0].closed, failures], [true, ['Không tìm thấy tệp']])
    await page.press(button)
    page.unmount()
    assert.equal(tabs[1].closed, true)
    settle.yes(await pdf())
    await page.settle()
    assert.equal(made.length, 0)
  }))
}
