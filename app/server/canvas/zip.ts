// SPDX-License-Identifier: Apache-2.0
// Store-only (no compression) zip writer used by the package export; deterministic output.
import { FILE_NAME } from '../workflow/deploy.ts'
import { VIEW_FILE } from './view-file.ts'

const MAX_FILES = 10
const MAX_SIZE = 0xffffffff
const encoder = new TextEncoder()

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export const zipStore = (files: { name: string; data: string | Uint8Array }[]): Uint8Array => {
  // the board's view file rides beside up to MAX_FILES package files
  const views = files.filter((f) => f.name === VIEW_FILE).length
  if (views > 1 || files.length - views > MAX_FILES) throw new Error('zip: too many files')
  const entries = files.map(({ name, data }) => {
    if (!FILE_NAME.test(name) && name !== VIEW_FILE) throw new Error(`zip: bad name ${name}`)
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    return { name: encoder.encode(name), bytes, crc: crc32(bytes) }
  })
  const total = entries.reduce((n, e) => n + e.bytes.length + 2 * e.name.length + 76, 22)
  if (total > MAX_SIZE) throw new Error('zip: too large')

  const out = new Uint8Array(total)
  const v = new DataView(out.buffer)
  let p = 0
  const u16 = (x: number): void => { v.setUint16(p, x, true); p += 2 }
  const u32 = (x: number): void => { v.setUint32(p, x, true); p += 4 }
  const put = (b: Uint8Array): void => { out.set(b, p); p += b.length }

  const offsets = entries.map((e) => {
    const off = p
    u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021)
    u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length); u16(0)
    put(e.name); put(e.bytes)
    return off
  })
  const cdStart = p
  entries.forEach((e, i) => {
    u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(0); u16(0x0021)
    u32(e.crc); u32(e.bytes.length); u32(e.bytes.length); u16(e.name.length)
    u16(0); u16(0); u16(0); u16(0); u32(0); u32(offsets[i])
    put(e.name)
  })
  const cdSize = p - cdStart
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(cdSize); u32(cdStart); u16(0)
  return out
}
