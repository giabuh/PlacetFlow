// SPDX-License-Identifier: Apache-2.0
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'
import { register } from 'node:module'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RUN, RELOAD } from '../../../core/run.ts'
import { newGraph } from '../../canvas/model/blocks.ts'

// Registered after mount-sfc's own hook, so it runs first: the page's api answers by path from `answers`.
register(`data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, next) {
    if (url.endsWith('/src/core/api.ts')) return { format: 'module', shortCircuit: true, source: 'export const api = (...a) => globalThis.adminApi(...a)' }
    return next(url, context)
  }`)}`)
let answers: Record<string, () => unknown> = {}
const calls: [string, string][] = []
;(globalThis as unknown as { adminApi: (path: string, options?: { method?: string }) => Promise<unknown> }).adminApi = async (path, options = {}) => { calls.push([options.method ?? 'GET', path]); return (answers[path] ?? (() => (path === '/admin/processes' ? [] : ({}))))() }

const KEY = 'placetflow.canvas.an.+moi'
const stored = (name = 'Của tôi') => { const g = newGraph({ managers: [] }); return JSON.stringify({ graph: { ...g, process: { ...g.process, name } }, baseVersion: null }) }

const items = new Map<string, string>()
globalThis.localStorage = { get length() { return items.size }, key: (i: number) => [...items.keys()][i] ?? null, getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => items.set(k, v), removeItem: (k: string) => items.delete(k) } as unknown as Storage
afterEach(() => { failures.length = 0; items.clear(); answers = {}; calls.length = 0 })

const failures: string[] = []
async function open() {
  const navigated: unknown[][] = []
  const page = await mountSfc('features/workflow/Admin.vue', {
    spec: null, username: 'an', roles: [], busy: '',
    provide: { [NAVIGATE]: (...a: unknown[]) => navigated.push(a), [RUN]: async (_label: string, fn: () => Promise<unknown> | unknown) => { try { await fn() } catch (e) { failures.push((e as Error).message) } }, [RELOAD]: ref(0) },
  })
  return { page, navigated }
}

test('no draft: "Tạo quy trình" goes straight to the canvas', async () => {
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  assert.deepEqual(navigated, [['canvas']])
  assert.ok(!page.text.includes('Có bản nháp'))
})

test('a draft asks first and nothing moves until the person answers', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  assert.ok(page.text.includes('Có bản nháp chưa triển khai'))
  assert.ok(page.text.includes('Của tôi'))
  assert.deepEqual(navigated, [])
  assert.ok(items.has(KEY))
})

test('"Vẽ tiếp bản nháp" opens the canvas on the draft and keeps it', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  await page.press('Vẽ tiếp bản nháp')
  assert.deepEqual(navigated, [['canvas', {}, { nhap: 'tiep' }]])
  assert.ok(items.has(KEY))
})

test('"Bỏ nháp, tạo mới" clears the draft and opens the canvas start screen', async () => {
  items.set(KEY, stored())
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  await page.press('Bỏ nháp, tạo mới')
  assert.deepEqual(navigated, [['canvas']])
  assert.equal(items.has(KEY), false)
})

test('the draft of a tab is found too, and can be left for later; several are asked about on the canvas', async () => {
  items.set(KEY + '~a', stored('Một'))
  const { page, navigated } = await open()
  await page.press('Tạo quy trình')
  assert.ok(page.text.includes('Một'))
  await page.press('Để lại, tạo mới')
  assert.deepEqual([navigated, items.size], [[['canvas', {}, { nhap: 'moi' }]], 1])
  items.set(KEY + '~b', stored('Hai'))
  await page.press('Tạo quy trình')
  assert.deepEqual(navigated.at(-1), ['canvas'])
  assert.equal(items.size, 2)
})

const DRAFTS = '/admin/canvas/nhap'
const SERVER = { items: [{ id: 'd1', ten: 'Mua sắm', capNhat: '2026-11-15T03:00:00Z' }] }

test('the management page lists server drafts, opens one and deletes one', async () => {
  answers[DRAFTS] = () => SERVER
  answers[`${DRAFTS}/d1`] = () => ({ ok: true })
  const { page, navigated } = await open()
  assert.ok(page.text.includes('Bản nháp từ trợ lý AI'))
  assert.ok(page.text.includes('Mua sắm'))
  await page.press('Mở trên khung vẽMua sắm')
  assert.deepEqual(navigated, [['canvas', {}, { 'ban-nhap': 'd1' }]])
  answers[DRAFTS] = () => ({ items: [] })
  await page.press('XóaMua sắm')
  assert.ok(calls.some(([m, p]) => m === 'DELETE' && p === `${DRAFTS}/d1`))
  assert.ok(!page.text.includes('Bản nháp từ trợ lý AI'))
})

test('the management page shows no block when there is no draft', async () => {
  answers[DRAFTS] = () => ({ items: [] })
  assert.ok(!(await open()).page.text.includes('Bản nháp từ trợ lý AI'))
  answers[DRAFTS] = () => { throw new Error('boom') }
  assert.ok(!(await open()).page.text.includes('Bản nháp từ trợ lý AI'))
})

test('a failed delete goes to the page\'s run, and the list is read again', async () => {
  answers[DRAFTS] = () => SERVER
  answers[`${DRAFTS}/d1`] = () => { throw new Error('Không xóa được') }
  const { page } = await open()
  await page.press('XóaMua sắm')
  assert.deepEqual(failures, ['Không xóa được'])
  assert.equal(calls.filter(([, p]) => p === DRAFTS).length, 2)
})
