// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fingerprintGroups, formatSize, fileKind, isPdf } from '../verify-format.ts'

const hex = '9f2c81d0' + 'a'.repeat(48) + '03b7a71e'

test('fingerprintGroups keeps the first and last 8 hex characters in groups of 4', () => {
  assert.deepEqual(fingerprintGroups(hex), ['9f2c', '81d0', '03b7', 'a71e'])
  assert.deepEqual(fingerprintGroups(hex.toUpperCase()), ['9f2c', '81d0', '03b7', 'a71e'])
})

test('fingerprintGroups does not throw on a short or empty value', () => {
  assert.deepEqual(fingerprintGroups(''), ['', '', '', ''])
  assert.deepEqual(fingerprintGroups('abcd1234'), ['abcd', '1234', '', ''])
})

test('formatSize writes B, KB and MB', () => {
  assert.equal(formatSize(512), '512 B')
  assert.equal(formatSize(184 * 1024), '184 KB')
  assert.equal(formatSize(1.5 * 1024 * 1024), '1,5 MB')
  assert.equal(formatSize(38 * 1024 * 1024), '38 MB')
  assert.equal(formatSize(-1), '')
})

test('fileKind names the kind and the extension', () => {
  assert.deepEqual(fileKind('giay-xac-nhan.PDF'), { label: 'PDF', ext: 'PDF' })
  assert.deepEqual(fileKind('don.docx'), { label: 'Word', ext: 'DOCX' })
  assert.deepEqual(fileKind('a.weirdext'), { label: 'Tệp', ext: '' })
  assert.deepEqual(fileKind('no-extension'), { label: 'Tệp', ext: '' })
  assert.deepEqual(fileKind('.hidden'), { label: 'Tệp', ext: '' })
  assert.equal(isPdf('x.pdf'), true)
  assert.equal(isPdf('x.pdf.exe'), false)
})
