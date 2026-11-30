// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitSize, photoKeys, parseLocation, canScanLive, locationError, mapLink, cleanScan, fileUrl } from '../capture.ts'

test('fileUrl: bare for the uploader, ?task= for a task holder', () => {
  const k = '0b6f3c1e-2d4a-4b8c-9e1f-3a5b7c9d1e2f/anh.jpg'
  assert.equal(fileUrl(k), `/files/${k}`)
  assert.equal(fileUrl(k, ''), `/files/${k}`)
  assert.equal(fileUrl(k, 't 1&x'), `/files/${k}?task=t%201%26x`)
})

test('fitSize caps the longest side and keeps the ratio', () => {
  assert.deepEqual(fitSize(5120, 2560), { w: 2560, h: 1280 })
  assert.deepEqual(fitSize(1000, 4000), { w: 640, h: 2560 })
  assert.deepEqual(fitSize(800, 600), { w: 800, h: 600 })
})

test('photoKeys reads a JSON array and ignores anything else', () => {
  assert.deepEqual(photoKeys('["a/1","b/2"]'), ['a/1', 'b/2'])
  assert.deepEqual(photoKeys('["a",3,""]'), ['a'])
  for (const bad of ['', 'x', '{"a":1}', undefined]) assert.deepEqual(photoKeys(bad), [])
})

test('parseLocation needs numeric lat and lng', () => {
  assert.deepEqual(parseLocation('{"lat":10.5,"lng":106.7,"acc":12,"at":"t"}'), { lat: 10.5, lng: 106.7, acc: 12, at: 't' })
  for (const bad of ['', 'x', '{"lat":"1","lng":2}', '{"lat":1}', 'null']) assert.equal(parseLocation(bad), null)
})

test('canScanLive needs BarcodeDetector and a secure context', () => {
  assert.equal(canScanLive({ BarcodeDetector: class {}, isSecureContext: true }), true)
  assert.equal(canScanLive({ BarcodeDetector: class {}, isSecureContext: false }), false)
  assert.equal(canScanLive({ isSecureContext: true }), false)
})

test('locationError names the cause', () => {
  assert.match(locationError({ insecure: true }), /HTTPS/)
  assert.match(locationError({ code: 1 }), /cho phép/)
  assert.match(locationError({ code: 3 }), /quá lâu/)
  assert.match(locationError({ code: 2 }), /Không xác định/)
  assert.match(locationError(null), /Không xác định/)
})

test('mapLink opens Google Maps in the Vietnam region', () => {
  assert.equal(mapLink(1, 2), 'https://www.google.com/maps?q=1,2&hl=vi&gl=vn')
})

test('cleanScan strips control characters and caps at 500', () => {
  assert.equal(cleanScan('ab\n\u0000c\u007fd'), 'abcd')
  assert.equal(cleanScan('x'.repeat(600)).length, 500)
  assert.equal(cleanScan(undefined), '')
})
