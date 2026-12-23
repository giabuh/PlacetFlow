// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { readAmount, wireValues } from '../amount.ts'

const amount = { id: 'soTien', name: 'Số tiền', type: 'long', required: true, readable: true, writable: true }

test('an amount is read as people write it, and what could mean something else is not', () => {
  for (const [text, n] of [['12.500.000', 12_500_000], ['12.500.000 đ', 12_500_000], ['12.500.000đ', 12_500_000], [' 12 500 000 VNĐ ', 12_500_000], ['12500000', 12_500_000], ['0', 0], ['-5', -5]] as const) assert.equal(readAmount(text), n, text)
  for (const text of ['', '1,5', '12.50', '1,200,000', 'mười triệu', 'đ', '1e5', '99999999999999999999']) assert.equal(readAmount(text), null, text)
})

test('only the fields of the form are sent, and nothing but numbers is rewritten', () => {
  assert.deepEqual(wireValues([amount, { id: 'ma', type: 'string' }, { id: 'thieu', type: 'string' }], { soTien: '', ma: '1.200', la: 'x' }), { soTien: '', ma: '1.200' })
})

test('the check of the form and what it sends agree', async () => {
  const sent: Record<string, unknown>[] = []
  const process = { id: 'tien:1', key: 'tien', name: 'Tờ trình', fields: [amount], steps: [], starters: [], description: '', department: '', document: null, congKhai: null }
  const page = await mountSfc('features/requests/NewRequest.vue', { processKey: 'tien', processes: [process], loaded: true, busy: '',
    callApi: async (path: string, o?: { body?: { values: Record<string, unknown> } }) => { if (path === '/requests') sent.push({ ...o!.body!.values }); return {} },
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { await fn() } } })
  await page.settle()
  const type = async (text: string) => { const el = page.need('f-soTien'); el.value = text; (el.props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle(); await page.press('Gửi đề nghị'); await page.settle() }
  await type('12,5 triệu')
  assert.match(page.text, /Nhập số nguyên, ví dụ 12\.500\.000\./)
  assert.equal(sent.length, 0)
  await type('12.500.000 đ')
  assert.deepEqual(sent, [{ soTien: '12500000' }])
  page.unmount()
})
