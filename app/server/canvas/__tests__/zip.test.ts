// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Tests for the store-only zip writer and CRC32.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zipStore, crc32 } from '../zip.ts'

const enc = new TextEncoder()
const dec = new TextDecoder()

// Minimal reader: walks the central directory from the EOCD.
const readZip = (z) => {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength)
  const eocd = z.length - 22
  assert.equal(v.getUint32(eocd, true), 0x06054b50)
  const count = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  const out = []
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50)
    const method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true)
    const csize = v.getUint32(p + 20, true)
    const size = v.getUint32(p + 24, true)
    const nlen = v.getUint16(p + 28, true)
    const off = v.getUint32(p + 42, true)
    const name = dec.decode(z.subarray(p + 46, p + 46 + nlen))
    const lnlen = v.getUint16(off + 26, true)
    const start = off + 30 + lnlen
    out.push({ name, method, crc, csize, size, data: z.subarray(start, start + size) })
    p += 46 + nlen
  }
  return out
}

test('crc32 known vectors', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926)
  assert.equal(crc32(new Uint8Array()), 0)
})

test('zipStore round-trips two files deterministically', () => {
  const files = [
    { name: 'a.bpmn20.xml', data: '<x/>' },
    { name: 'a.t1.dmn', data: 'Đơn vị' },
  ]
  const z = zipStore(files)
  const e = readZip(z)
  assert.deepEqual(e.map((f) => f.name), ['a.bpmn20.xml', 'a.t1.dmn'])
  files.forEach((f, i) => {
    const bytes = enc.encode(f.data)
    assert.equal(e[i].method, 0)
    assert.equal(e[i].size, bytes.length)
    assert.equal(e[i].csize, bytes.length)
    assert.equal(e[i].crc, crc32(bytes))
    assert.equal(dec.decode(e[i].data), f.data)
  })
  assert.deepEqual(zipStore(files), z)
})

test('zipStore accepts Uint8Array data', () => {
  const e = readZip(zipStore([{ name: 'b.dmn', data: new Uint8Array([1, 2, 3]) }]))
  assert.deepEqual([...e[0].data], [1, 2, 3])
})

test('zipStore rejects bad names and too many files', () => {
  assert.throws(() => zipStore([{ name: '../a.dmn', data: '' }]), /zip: bad name \.\.\/a\.dmn/)
  assert.throws(() => zipStore([{ name: 'a.txt', data: '' }]), /zip: bad name a\.txt/)
  const many = Array.from({ length: 11 }, (_, i) => ({ name: `f${i}.dmn`, data: '' }))
  assert.throws(() => zipStore(many), /zip: too many files/)
})
