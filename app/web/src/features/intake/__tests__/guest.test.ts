// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

const FORM = { heading: 'Đăng ký học', courses: ['Tiếng Anh', 'Tin học'] }
const ORG = { orgName: 'Trung tâm Mẫu', phone: '0236 3.841.000', terms: {}, mau: null }
async function open(org: object | null = ORG) {
  const sent: unknown[] = []
  const m = await mountSfc('features/intake/GuestIntake.vue', { org, send: async (body?: unknown) => { if (!body) return FORM; sent.push(body); return { received: true } } })
  await m.settle()
  const type = async (id: string, value: string) => {
    const el = m.need(id)
    el.value = value
    ;(el.props['onUpdate:modelValue'] as (v: string) => void)(value)
    await m.settle()
  }
  return { m, sent, type }
}

test('a guest sees whose form it is and whom to call', async () => {
  const { m } = await open()
  assert.match(m.text, /Trung tâm Mẫu/)
  assert.ok(m.find((p) => p.href === 'tel:02363841000'))
  m.unmount()
  const without = await open({ ...ORG, phone: '' })
  assert.ok(!without.m.find((p) => String(p.href).startsWith('tel:')))
  without.m.unmount()
})

test('every wrong field says so at once, below itself, and the first gets the keyboard', async () => {
  const { m, sent, type } = await open()
  await m.press('Gửi yêu cầu')
  for (const id of ['course', 'name', 'phone']) assert.ok(m.el(`guest-${id}-error`), id)
  assert.equal(m.need('guest-phone').props['aria-describedby'], 'guest-phone-error')
  assert.equal(m.focused, 'guest-course')
  await type('guest-phone', '12')
  await m.press('Gửi yêu cầu')
  assert.match(m.need('guest-phone-error').children.map((c) => c.text).join('') + m.need('guest-phone-error').text, /từ 8 đến 15 chữ số/)
  assert.equal(sent.length, 0)
  m.unmount()
})

test('the confirmation repeats the number that will be called', async () => {
  const { m, sent, type } = await open()
  ;(m.need('guest-course').props['onUpdate:modelValue'] as (v: string) => void)('Tin học')
  await type('guest-name', 'Lê An')
  await type('guest-phone', '0905 123 456')
  await m.press('Gửi yêu cầu')
  await m.settle()
  assert.equal((sent[0] as { phone: string }).phone, '0905123456')
  assert.match(m.text, /0905 123 456/)
  assert.match(m.text, /hãy gọi 0236 3\.841\.000/)
  m.unmount()
})
