// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dateTime, shortDateTime, date, ago, number, money, hours, personName, vietnamHour } from '../format.ts'

test('date and time in Vietnam time', () => {
  // 17:05 UTC is 00:05 the next day in Vietnam (UTC+7).
  assert.equal(dateTime('2026-10-31T17:05:00Z'), '01/11/2026 00:05')
  assert.equal(dateTime(new Date('2026-03-09T02:00:00Z')), '09/03/2026 09:00')
  assert.equal(shortDateTime('2026-10-31T17:05:00Z'), '01/11 00:05')
  assert.equal(date('2026-10-31T17:05:00Z'), '01/11/2026')
  assert.equal(date('2026-12-31'), '31/12/2026')
})

test('hour in Vietnam', () => {
  assert.equal(vietnamHour('2026-10-31T17:05:00Z'), 0)
  assert.equal(vietnamHour('2026-11-01T04:59:00Z'), 11)
  assert.equal(vietnamHour('2026-11-01T11:00:00Z'), 18)
  assert.ok(Number.isNaN(vietnamHour('không phải ngày')))
})

test('unusable times give an empty string', () => {
  for (const f of [dateTime, shortDateTime, date, ago]) {
    for (const v of [null, undefined, '', 'không phải ngày']) assert.equal(f(v), '', `${f.name}(${v})`)
  }
})

test('relative time rounds into the next unit', () => {
  const now = Date.parse('2026-11-01T12:00:00Z')
  const before = (s) => new Date(now - s * 1000).toISOString()
  assert.equal(ago(before(10), now), '10 giây trước')
  assert.equal(ago(before(59.6), now), '1 phút trước')
  assert.equal(ago(before(3 * 3600), now), '3 giờ trước')
  assert.equal(ago(before(86400 * 5), now), '5 ngày trước')
  assert.equal(ago(before(86400 * 70), now), '2 tháng trước')
  assert.equal(ago(before(86400 * 800), now), '2 năm trước')
})

test('numbers, money and hours the vi-VN way', () => {
  assert.equal(number(1234), '1.234')
  assert.equal(number(20.54), '20,5')
  assert.equal(number(20.54, 0), '21')
  assert.equal(number(undefined), undefined)
  assert.equal(number('—'), '—')
  assert.equal(money(50000000), '50.000.000 đ')
  assert.equal(money(-1500), '-1.500 đ')
  assert.equal(money(null), '—')
  assert.equal(hours(20.5), '20,5 giờ')
  assert.equal(hours(NaN), '—')
  assert.equal(hours(1), '1 giờ')
  assert.equal(hours(0.3), '18 phút')
  assert.equal(hours(0), 'dưới 3 phút')
})

test('personName writes the family name first and falls back for accounts without the two parts', () => {
  assert.equal(personName({ given_name: 'Văn An', family_name: 'Nguyễn', name: 'Văn An Nguyễn' }), 'Nguyễn Văn An')
  assert.equal(personName({ name: 'Hoa', preferred_username: 'canbo.ctsv' }), 'Hoa')
  assert.equal(personName({ preferred_username: 'canbo.ctsv' }), 'canbo.ctsv')
  assert.equal(personName(undefined), '')
})
