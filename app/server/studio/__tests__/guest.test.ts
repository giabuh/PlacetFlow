// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guestForm, guestInput } from '../guest.ts'

const form = { heading: 'Đăng ký khóa học', courses: ['Vẽ cơ bản', 'Màu nước'] }
const input = { request: crypto.randomUUID(), course: form.courses[0], name: 'Mai An', phone: '0900000000' }
test('guest page has its own limited contract and keeps the course order', () => {
  assert.deepEqual(guestForm({ heading: '  Đăng ký khóa học ', courses: ['Vẽ cơ bản', ' Màu nước '] }), form)
  for (const extra of [{ courses: [] }, { courses: ['Vẽ', ' vẽ '] }, { courses: [' '] },
    { courses: Array.from({length:11},(_,i) => 'Vẽ '+i) }, { courses: [1] }, { heading: null },
    { heading: '<script>' }, { heading: 'https://invalid.test' }, { action: 'task.complete' }, { roles: ['ctsv'] }])
    assert.equal(guestForm({ ...form, ...extra }), null)
  assert.equal(guestForm(null),null)
})
test('signed-out visitors provide exactly one contact and course, never accounting or directory controls', () => {
  assert.deepEqual(guestInput({ ...input, name: ' Mai An ', phone: '0900-000 000' }), input)
  for (const extra of [{ fee: 0 }, { id: crypto.randomUUID() }, { student: input.request }, { revision: 8 }, { create: true },
    { name: '<b>Mai</b>' }, { name: '-' }, { name: 'A'.repeat(121) }, { request: 'invalid' }, { course: null },
    { phone: '123' }, { phone: 12345678 }, { phone: '0900/000000' }])
    assert.equal(guestInput({ ...input, ...extra }), null)
  assert.equal(guestInput([]), null)
})

import { shareOptions } from '../guest.ts'
import { makeVerifier, matchesVerifier } from '../guest-secrets.ts'

test('access options reject ambiguous modes, missing recipients, weak passwords and unbounded private shares', () => {
  assert.deepEqual(shareOptions(undefined), { mode: 'public', minutes: null })
  for (const candidate of [null, {}, { mode: '__proto__', minutes: 1 }, { mode: 'customer', minutes: 60, recipient: 'abc' },
    { mode: 'password', minutes: 10, password: 'short' }, { mode: 'otp', minutes: 11 }, { mode: 'otp', minutes: 0 },
    { mode: 'link', minutes: null }, { mode: 'link', minutes: -1 }, { mode: 'link', minutes: 1.5 }, { mode: 'public', minutes: 43201 }])
    assert.equal(shareOptions(candidate),null)
  const recipient = crypto.randomUUID()
  assert.deepEqual(shareOptions({ mode: 'customer', recipient, minutes: 10, password: 'ignore' }), { mode: 'customer', recipient, minutes: 10 })
})
test('a password is never returned as a generated value and separate publications have different verifiers', async () => {
  const options = { mode: 'password' as const, minutes: 10, password: 'Only for this test' }
  const one = await makeVerifier(options)
  const two = await makeVerifier(options)
  assert.ok(one.verifier)
  assert.notEqual(one.verifier,two.verifier)
  assert.equal(one.secret,undefined)
  assert.ok(await matchesVerifier(options.password,one.verifier))
  assert.ok(!await matchesVerifier('other',one.verifier))
})
