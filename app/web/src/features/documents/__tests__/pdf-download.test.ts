// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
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

function withBrowserMocks(fn) {
  const realUrl = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  const realWin = globalThis.window
  const made = []
  const revoked = []
  const opened = []
  const links = []
  URL.createObjectURL = (b) => { const u = `blob:pdf-${made.length + 1}`; made.push([u, b]); return u }
  URL.revokeObjectURL = (u) => { revoked.push(u) }
  globalThis.window = { ...(realWin ?? {}), open: (...args) => { opened.push(args) } }
  const installDoc = () => {
    globalThis.document.createElement = (tag) => {
      const a = { tag, click() { this.clicked = true }, remove() { this.removed = true } }
      links.push(a)
      return a
    }
    globalThis.document.body = { append: (a) => { a.appended = true } }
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
    const calls = []
    const callApi = async (path) => {
      calls.push(path)
      if (path === '/documents') return [DOC]
      if (path === `/documents/${DOC.id}/pdf`) return blob
      throw new Error(`unexpected ${path}`)
    }
    const page = await mountSfc('features/documents/Documents.vue', {
      busy: '',
      callApi,
      provide: { [RUN]: (_label, fn) => fn(), [RELOAD]: ref(0) },
    })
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
    const callApi = async (path) => {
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
      provide: { [RUN]: (_label, fn) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} },
    })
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
