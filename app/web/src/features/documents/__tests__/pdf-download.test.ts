// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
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
type MockEnv = { made: [string, unknown][]; revoked: string[]; opened: unknown[][]; links: FakeLink[]; installDoc: () => void }

function withBrowserMocks(fn: (env: MockEnv) => Promise<void> | void) {
  const realUrl = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  const realWin = globalThis.window
  const made: [string, unknown][] = []
  const revoked: string[] = []
  const opened: unknown[][] = []
  const links: FakeLink[] = []
  URL.createObjectURL = (b: Blob | MediaSource) => { const u = `blob:pdf-${made.length + 1}`; made.push([u, b]); return u }
  URL.revokeObjectURL = (u: string) => { revoked.push(u) }
  globalThis.window = { ...(realWin ?? {}), open: (...args: unknown[]) => { opened.push(args) } } as unknown as Window & typeof globalThis
  const installDoc = () => {
    (globalThis.document as unknown as { createElement: (tag: string) => FakeLink }).createElement = (tag: string) => {
      const a: FakeLink = { tag, click() { this.clicked = true }, remove() { this.removed = true } }
      links.push(a)
      return a
    }
    ;(globalThis.document as unknown as { body: { append: (a: FakeLink) => void } }).body = { append: (a: FakeLink) => { a.appended = true } }
  }
  return Promise.resolve(fn({ made, revoked, opened, links, installDoc })).finally(() => {
    URL.createObjectURL = realUrl.create
    URL.revokeObjectURL = realUrl.revoke
    globalThis.window = realWin
  })
}

test('Documents.vue: "Tải PDF" downloads VB-YYYY-XXXX.pdf and revokes the URL; "Xem PDF" opens a tab and revokes later', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await withBrowserMocks(async ({ made, revoked, opened, links, installDoc }) => {
    const blob = { size: 42 }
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

    await page.press('Tải PDF')
    assert.equal(links.length, 1)
    assert.deepEqual(
      [links[0].tag, links[0].download, links[0].href, links[0].appended, links[0].clicked, links[0].removed],
      ['a', 'VB-2026-5CD1.pdf', 'blob:pdf-1', true, true, true],
    )
    assert.equal(opened.length, 0)
    t.mock.timers.tick(1)
    assert.deepEqual(revoked, ['blob:pdf-1'])

    await page.press('Xem PDF')
    assert.deepEqual(opened, [['blob:pdf-2', '_blank', 'noopener']])
    assert.deepEqual(revoked, ['blob:pdf-1'])
    t.mock.timers.tick(60_000)
    assert.deepEqual(revoked, ['blob:pdf-1', 'blob:pdf-2'])
    assert.equal(made.length, 2)
    page.unmount()
  })
})

test('RequestTrack.vue: recipient page offers both "Tải PDF" (named by document code) and "Xem văn bản" (new tab)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await withBrowserMocks(async ({ revoked, opened, links, installDoc }) => {
    const blob = { size: 99 }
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
    assert.equal(links[0].download, 'VB-2026-AB5B.pdf')
    assert.equal(opened.length, 0)
    t.mock.timers.tick(1)
    assert.deepEqual(revoked, ['blob:pdf-1'])

    await page.press('Xem văn bản')
    assert.deepEqual(opened, [['blob:pdf-2', '_blank', 'noopener']])
    t.mock.timers.tick(60_000)
    assert.deepEqual(revoked, ['blob:pdf-1', 'blob:pdf-2'])
    page.unmount()
  })
})
