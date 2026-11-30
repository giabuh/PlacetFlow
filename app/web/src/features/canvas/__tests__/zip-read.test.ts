// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync } from 'node:zlib'
import { randomBytes } from 'node:crypto'
import { zipStore, crc32 } from '../../../../../server/canvas/zip.ts'
import { readZip, readPicked, type PickedFile } from '../model/zip-read.ts'

type BuildEntry = { name: string; data: string | Uint8Array; method?: number; usize?: number; crc?: number; flags?: number; disk?: number }
const enc = new TextEncoder()
// Builds a zip from entries { name, data(bytes), method, usize?, crc?, flags?, disk? }; patch(eocdView) tweaks the end record.
const build = (entries: BuildEntry[], patch?: (eocdView: Buffer) => void) => {
  const parts: Uint8Array[] = []
  let off = 0
  const cd: Uint8Array[] = []
  for (const e of entries) {
    const nm = enc.encode(e.name)
    const raw = typeof e.data === 'string' ? enc.encode(e.data) : e.data
    const method = e.method ?? 8
    const body = method === 8 ? deflateRawSync(raw) : raw
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(e.flags ?? 0, 6); h.writeUInt16LE(method, 8)
    h.writeUInt32LE(e.crc ?? crc32(raw), 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(e.usize ?? raw.length, 22)
    h.writeUInt16LE(nm.length, 26)
    parts.push(h, nm, body)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(e.flags ?? 0, 8); c.writeUInt16LE(method, 10)
    c.writeUInt32LE(e.crc ?? crc32(raw), 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(e.usize ?? raw.length, 24)
    c.writeUInt16LE(nm.length, 28); c.writeUInt16LE(e.disk ?? 0, 34); c.writeUInt32LE(off, 42)
    cd.push(c, nm)
    off += 30 + nm.length + body.length
  }
  const cdBuf = Buffer.concat(cd)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16)
  patch?.(end)
  return new Uint8Array(Buffer.concat([...parts, cdBuf, end]))
}
const refuses = (bytes: Uint8Array, msg: string) => assert.rejects(readZip(bytes), { message: msg })
const ok = { name: 'a.bpmn20.xml', data: '<x/>' }

test('reads stored and deflated packages', async () => {
  const stored = zipStore([{ name: 'a.bpmn20.xml', data: '<a/>' }, { name: 'b.dmn', data: 'đ' }])
  assert.deepEqual(await readZip(stored), [{ name: 'a.bpmn20.xml', content: '<a/>' }, { name: 'b.dmn', content: 'đ' }])
  const def = build([ok, { name: 'b.dmn', data: 'x'.repeat(5000) }])
  assert.deepEqual((await readZip(def)).map((f) => f.content.length), [4, 5000])
})

test('refusals', async () => {
  await refuses(new Uint8Array(10), 'Tệp nén không đọc được')
  await refuses(build(Array.from({ length: 11 }, (_, i) => ({ name: `a${i}.dmn`, data: 'x' }))), 'Gói có quá 10 tệp')
  await refuses(build([ok], (e) => e.writeUInt16LE(0xffff, 10)), 'Tệp nén dùng định dạng chưa hỗ trợ')
  await refuses(build([ok], (e) => e.writeUInt16LE(1, 4)), 'Tệp nén dùng định dạng chưa hỗ trợ')
  await refuses(build([{ ...ok, disk: 1 }]), 'Tệp nén dùng định dạng chưa hỗ trợ')
  await refuses(build([ok], (e) => e.writeUInt32LE(9999, 16)), 'Tệp nén không đọc được')
  await refuses(build([{ ...ok, flags: 1 }]), 'Tệp nén có mật khẩu: hãy nén lại không mật khẩu')
  await refuses(build([{ ...ok, method: 12 }]), 'Tệp nén dùng cách nén chưa hỗ trợ')
  for (const name of ['../a.dmn', 'x/a.dmn', 'x\\a.dmn', 'a.txt']) await refuses(build([{ name, data: 'x', method: 0 }]), `Tên tệp "${name}" không hợp lệ`)
  await refuses(build([{ ...ok, usize: 262145 }]), 'Tệp "a.bpmn20.xml" vượt quá 256 KB')
  await refuses(build([{ ...ok, crc: 1 }]), 'Tệp "a.bpmn20.xml" bị hỏng')
  await refuses(build([{ ...ok, data: new Uint8Array([0xff, 0xfe]) }]), 'Tệp "a.bpmn20.xml" không phải văn bản UTF-8')
  await refuses(build([ok, ok]), 'Tên tệp "a.bpmn20.xml" bị trùng')
  const z = build([ok]); z.fill(0xaa, 40, 44)
  await refuses(z, 'Tệp "a.bpmn20.xml" bị hỏng')
})

test('a zip bomb is stopped by the real output size', async () => {
  await refuses(build([{ name: 'a.dmn', data: new Uint8Array(300 * 1024).fill(97), usize: 100 }]), 'Tệp "a.dmn" vượt quá 256 KB')
})

test('readPicked', async () => {
  const f = (name: string, body: string | Uint8Array): PickedFile => { const b = typeof body === 'string' ? enc.encode(body) : body; return { name, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer } }
  const zip = zipStore([{ name: 'a.dmn', data: 'z' }])
  assert.deepEqual(await readPicked([f('p.zip', zip)]), [{ name: 'a.dmn', content: 'z' }])
  assert.deepEqual(await readPicked([f('a.dmn', 'q')]), [{ name: 'a.dmn', content: 'q' }])
  await assert.rejects(readPicked([f('a.dmn', new Uint8Array([0xff]))]), { message: 'Tệp "a.dmn" không phải văn bản UTF-8' })
  await assert.rejects(readPicked([f('a.dmn', new Uint8Array(262145))]), { message: 'Tệp "a.dmn" vượt quá 256 KB' })
  await assert.rejects(readPicked(Array.from({ length: 11 }, (_, i) => f(`a${i}.dmn`, 'x'))), { message: 'Gói có quá 10 tệp' })
  let read = false
  const big = { name: 'a.dmn', size: 262145, arrayBuffer: async () => { read = true; return new ArrayBuffer(1) } }
  await assert.rejects(readPicked([big]), { message: 'Tệp "a.dmn" vượt quá 256 KB' })
  assert.equal(read, false)
  const hugeZip = { name: 'p.zip', size: 3 * 1024 * 1024 + 1, arrayBuffer: async () => { read = true; return new ArrayBuffer(1) } }
  await assert.rejects(readPicked([hugeZip]), { message: 'Tệp nén vượt quá 3 MB' })
  assert.equal(read, false)
  await assert.rejects(readPicked([]), { message: 'Hãy chọn tệp gói' })
  await assert.rejects(readPicked([f('a.txt', 'q')]), { message: 'Tên tệp "a.txt" không hợp lệ' })
  await assert.rejects(readPicked([f('p.zip', zip), f('a.dmn', 'q')]), { message: 'Chỉ chọn một tệp .zip hoặc các tệp .bpmn20.xml và .dmn' })
})

test('record bounds and size edges', async () => {
  const F = 'Tệp nén dùng định dạng chưa hỗ trợ', B = 'Tệp nén không đọc được'
  const one = () => build([ok])
  // ZIP64 locator right before the end record
  const z = one(); const loc = new Uint8Array(20); new DataView(loc.buffer).setUint32(0, 0x07064b50, true)
  await refuses(new Uint8Array([...z.subarray(0, z.length - 22), ...loc, ...z.subarray(z.length - 22)]), F)
  await refuses(build([ok], (e) => e.writeUInt32LE(0xffffffff, 12)), F)
  await refuses(build([ok], (e) => e.writeUInt32LE(0xffffffff, 16)), F)
  for (const off of [20, 24, 42]) { const y = one(); const i = y.length - 22 - 46 - 12; new DataView(y.buffer).setUint32(i + off, 0xffffffff, true); await refuses(y, F) }
  const y = one(); new DataView(y.buffer).setUint32(y.length - 22 - 46 - 12 + 42, 5000, true); await refuses(y, B)
  const tr = one(); new DataView(tr.buffer).setUint16(tr.length - 22 - 46 - 12 + 28, 500, true); await refuses(tr, B)
  await refuses(build([{ name: 'a.dmn', data: new Uint8Array(262145), method: 0, usize: 5 }]), 'Tệp "a.dmn" vượt quá 256 KB')
  const exact = await readZip(build([{ name: 'a.dmn', data: 'x'.repeat(262144) }]))
  assert.equal(exact[0].content.length, 262144)
  // incompressible: compressed size alone is over the cap, so no inflate may start
  const Real = globalThis.DecompressionStream; let made = 0
  globalThis.DecompressionStream = class extends Real { constructor(...a: ConstructorParameters<typeof Real>) { super(...a); made++ } }
  try { await refuses(build([{ name: 'a.dmn', data: randomBytes(300000) }]), 'Tệp "a.dmn" vượt quá 256 KB') } finally { globalThis.DecompressionStream = Real }
  assert.equal(made, 0)
  const tail = one(); await refuses(new Uint8Array([...tail, 1, 2, 3]), B)
  await refuses(build([]), 'Hãy chọn tệp gói')
})
