// SPDX-License-Identifier: Apache-2.0
// The search box over the sealed decisions, typed in on the mounted screen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RELOAD, RUN } from '../../../core/run.ts'

register('./api-feed-hook.mts', import.meta.url)

test('typing narrows the decisions, without accents, and a word that fits none leaves none', async () => {
  const row = (seq: number, title: string, name: string) => ({ seq, title, process: 'Mua sắm', decision: 'duyet', by: { username: 'u' + seq, name }, at: '2026-12-01T00:00:00Z', level: null })
  ;(globalThis as unknown as { __api: unknown }).__api = async (path: string) => (path === '/hop-den' ? { items: [row(1, 'Mua máy in', 'Trần Bình'), row(2, 'Thuê xe', 'Lê An')], next: null } : null)
  const page = await mountSfc('features/ekg/HopDen.vue', { busy: '', provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [NAVIGATE]: () => {} } })
  await page.settle()
  const type = async (text: string) => { (page.find((p) => p['aria-label'] === 'Tìm theo nội dung, người quyết định…')!.props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle() }
  await type('tran binh')
  assert.match(page.text, /Mua máy in/)
  assert.doesNotMatch(page.text, /Thuê xe/)
  await type('zzzz')
  assert.doesNotMatch(page.text, /Mua máy in|Thuê xe/)
})
