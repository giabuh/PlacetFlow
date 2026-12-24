// SPDX-License-Identifier: Apache-2.0
// The client only draws what the server sent for this viewer. Hiding a block or a page here is presentation: the value is
// still in the answer, so whatever must stay secret has to be left out by the server (server/workspaces/__tests__).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { apiError } from '../../../core/api-error.ts'
import { parseRoute, routeOf } from '../../../core/router.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import type { ResolvedBlock, ResolvedPage } from '../../../../../server/studio/app.ts'
import type { RecordDetail, WorkspaceView } from '../../../../../server/workspaces/types.ts'

const FIELD = { id: 'luong', name: 'Mức lương', type: 'long', required: false }
const pageOf = (id: string, kind: ResolvedPage['kind'], blocks: ResolvedBlock[], over: Partial<ResolvedPage> = {}): ResolvedPage => ({ id, kind, title: 'Trang ' + id, audience: [], nav: kind !== 'record', generated: false, blocks, ...over })
const summary = (over: Partial<ResolvedBlock> = {}): ResolvedBlock => ({ id: 'tt', type: 'summary', fields: [FIELD], ...over })
const app = (pages: ResolvedPage[]): WorkspaceView => ({ key: 'x', name: 'X', subject: 'Phiếu', create: 'Tạo', palette: 'blue', waiting: 0, canStart: false, manage: false, definition: 'x:1', open: 'page', steps: [], pages })
const detail = (values: RecordDetail['row']['values']): RecordDetail => ({ events: [], done: [], steps: [], row: { id: '1', title: 'Phiếu 1', step: null, outcome: 'approved', ending: 'Hoàn thành', startedAt: '2026-01-05T02:00:00Z', since: null, endedAt: null, mine: false, taskId: null, holder: null, values } })
async function open(hash: string, view: WorkspaceView, record?: RecordDetail) {
  const answers: unknown[] = []
  const callApi = async (path: string) => {
    const found = path === '/workspaces/x' ? view : path === '/workspaces/x/records/1' ? record : undefined
    if (!found) throw apiError(404, { message: 'Không có' })
    answers.push(found)
    return structuredClone(found)
  }
  const route = ref(parseRoute(hash))
  const m = await mountSfc('features/workspace/AppWorkspace.vue', { processes: [], loaded: true, busy: '', callApi,
    provide: { [ROUTE]: route, [NAVIGATE]: (n: string, p = {}, q = {}) => { route.value = parseRoute(routeOf(n, p, q)) }, [REFRESH]: async () => {}, [RELOAD]: ref(0), [RUN]: async (_: string, fn: () => unknown) => { await fn() } } })
  for (let i = 0; i < 5; i++) await m.settle()
  return { m, answers: JSON.stringify(answers) }
}

test('a block hidden on this page is not drawn, but its value did reach the browser: hiding protects nothing', async () => {
  for (const over of [{ hideOn: ['desktop' as const, 'tablet' as const, 'phone' as const] }, { when: [{ field: 'luong', op: 'empty' as const }] }]) {
    const { m, answers } = await open('#/ung-dung/x/ho-so/1', app([pageOf('home', 'home', []), pageOf('record', 'record', [summary(over)])]), detail({ luong: 987654 }))
    assert.ok(!m.text.includes('987.654') && !m.text.includes('Mức lương'))
    assert.ok(answers.includes('987654'))
    m.unmount()
  }
})

test('what the server left out cannot be reached: no page by its address, no case, no value', async () => {
  const view = app([pageOf('home', 'home', []), pageOf('record', 'record', [summary()])])
  const secret = await open('#/ung-dung/x/bi-mat', view)
  assert.ok(secret.m.text.includes('Trang này không còn'))
  secret.m.unmount()
  const none = await open('#/ung-dung/x/ho-so/1', view)
  assert.ok(none.m.text.includes('không còn quyền xem'))
  none.m.unmount()
  const { m } = await open('#/ung-dung/x/ho-so/1', view, detail({}))
  assert.ok(m.text.includes('Chưa có: Mức lương.'))
  m.unmount()
})

test('a person who is told of a result reads who sent it, the result and why it opens for them, and no list of steps', async () => {
  const view = app([pageOf('record', 'record', [summary()])]), told = { ...detail({ luong: 5 }), told: { sender: 'Nguyễn Văn An', read: false } }
  const { m } = await open('#/ung-dung/x/ho-so/1', view, told)
  assert.match(m.text, /Nguyễn Văn An gửi lúc[\s\S]*Hoàn thành[\s\S]*Nhóm của bạn được báo kết quả này\. Bạn không phải làm gì/)
  assert.doesNotMatch(m.text, /Các bước/)
  await m.click('told-read')
  await m.settle()
  assert.match(m.text, /Chưa đánh dấu được: Không có/)
  assert.ok(m.el('told-read'))
  m.unmount()
  assert.ok((await open('#/ung-dung/x/ho-so/1', view, told)).m.find((p) => p.href === '#/'), 'the way back is the home page: this reader has no page in the application')
  const seen = await open('#/ung-dung/x/ho-so/1', view, { ...told, told: { sender: null, read: true } })
  assert.match(seen.m.text, /Bạn đã đọc\./)
  assert.equal(seen.m.el('told-read'), null)
  seen.m.unmount()
})

test('no screen of an application looks at who the viewer is', () => {
  const root = new URL('../', import.meta.url)
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(vue|ts)$/.test(f) && !f.includes('__tests__'))
  assert.ok(files.length > 20)
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /realm_access|preferred_username|tokenParsed|\broles\b|\.audience\b/, f)
})
