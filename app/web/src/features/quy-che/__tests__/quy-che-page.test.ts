// SPDX-License-Identifier: Apache-2.0
// Publishing a regulation as a person does it: the split and what would be taken away come before anything is written.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import * as F from '../../../../dev/fixtures.ts'
import { RELOAD, RUN } from '../../../core/run.ts'

register(`data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, next) {
    if (url.endsWith('/src/core/api.ts')) return { format: 'module', shortCircuit: true, source: 'export const api = (...a) => globalThis.pageApi(...a)' }
    return next(url, context)
  }`)}`)
async function open(answer: (path: string, method: string, body: Record<string, unknown>) => unknown) {
  const sent: string[] = []
  ;(globalThis as unknown as { pageApi: unknown }).pageApi = async (path: string, options: { method?: string; body?: Record<string, unknown> } = {}) => { if (options.method) sent.push(path); return answer(path, options.method ?? 'GET', options.body ?? {}) }
  const page = await mountSfc('features/quy-che/QuyChe.vue', { userRoles: ['quan-tri-quy-trinh'], provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) } })
  return { page, sent }
}

test('a new version shows the clauses it would remove and where they are enforced, and is published only then', async () => {
  const store = F.quyCheSeed()
  const { page, sent } = await open((path, method, body) => path === '/quy-che' ? method === 'GET' ? F.quyCheList('admin', store) : F.quyCheRegister('admin', store, body)
    : path === '/quy-che/xem-truoc' ? F.quyChePreview('admin', store, body) : F.quyCheDetail('admin', store, store.ma))
  ;(page.find((p) => String(p['aria-label']).startsWith('Mở Quy chế'))!.props.onClick as () => void)()
  await page.settle()
  await page.press('Đăng phiên bản mới')
  const box = page.need('qc-text')
  ;(box.props['onUpdate:modelValue'] as (v: string) => void)('Điều 1. Phạm vi áp dụng\nNội dung mới.')
  await page.settle()
  await page.press('Xem trước')
  assert.match(page.text, /5 điều đang có sẽ bị bỏ: Điều 2, /)
  assert.match(page.text, /Đang thực thi trong: /)
  assert.deepEqual(sent, ['/quy-che/xem-truoc'])
  await page.press('Sửa lại')
  assert.ok(page.el('qc-text'))
  await page.press('Xem trước')
  await page.press('Đăng phiên bản 2')
  assert.deepEqual(sent, ['/quy-che/xem-truoc', '/quy-che/xem-truoc', '/quy-che'])
  assert.match(page.text, /Phiên bản 2/)
})

test('a list that failed says so with a way to try again, never that there is none', async () => {
  let down = true
  const { page } = await open(() => { if (down) throw new Error('Mất kết nối'); return F.quyCheList('admin', F.quyCheSeed()) })
  assert.match(page.text, /Chưa tải được danh sách quy chế: Mất kết nối/)
  assert.doesNotMatch(page.text, /Chưa đăng quy chế nào/)
  down = false
  await page.press('Thử lại')
  assert.match(page.text, /Quy chế chi tiêu nội bộ/)
})
