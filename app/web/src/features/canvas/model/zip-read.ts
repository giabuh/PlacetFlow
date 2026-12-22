// SPDX-License-Identifier: Apache-2.0
// Bounded zip reader for package import. Reads untrusted bytes: every offset is checked, output is capped.
import { FILE_NAME } from './contract.ts'

const MAX_ENTRIES = 10
// The board's view file (block groups) an export writes beside the package; equal to server/canvas/view-file.ts.
export const VIEW_FILE = 'canvas-view.json'
const MAX_SIZE = 262144
// application.json may be as large as server/studio/package.ts reads.
const MAX_APPLICATION = 524288
const SLICE = 16384
const EOCD_SPAN = 22 + 0xffff
// The server takes at most 3 MB of package JSON, so a bigger .zip cannot be a valid package: refuse before reading it all.
export type ZipEntry = {
  name: string
  content: string
}

export type PickedFile = {
  name: string
  size?: number
  arrayBuffer: () => Promise<ArrayBuffer>
}

const MAX_ZIP = 3 * 1024 * 1024
const fail: (m: string) => never = (m) => { throw new Error(m) }
const BAD = 'Tệp nén không đọc được'
const UNSUPPORTED = 'Tệp nén dùng định dạng chưa hỗ trợ'

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff
  for (const b of bytes) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// Inflates raw deflate, refusing as soon as the output passes max (the header's size is not trusted).
async function inflate(data: Uint8Array, name: string, max: number): Promise<Uint8Array> {
  const tooBig = (): never => fail(`Tệp "${name}" vượt quá ${max / 1024} KB`)
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  // Feed small slices so a bomb cannot expand inside one transform before the cap is checked.
  ;(async () => {
    for (let i = 0; i < data.length; i += SLICE) await writer.write(data.subarray(i, i + SLICE) as Uint8Array<ArrayBuffer>)
    await writer.close()
  })().catch(() => {})
  const reader = ds.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > max) { reader.cancel().catch(() => {}); tooBig() }
      chunks.push(value)
    }
  } catch (e) {
    if (total > max) throw e
    fail(`Tệp "${name}" bị hỏng`)
  }
  const out = new Uint8Array(total)
  let p = 0
  for (const c of chunks) { out.set(c, p); p += c.length }
  return out
}

export async function readZip(bytes: Uint8Array, application:boolean|'resource' = false): Promise<ZipEntry[]> {
  const max = application === true ? MAX_APPLICATION : MAX_SIZE
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const len = bytes.length
  let eocd = -1
  for (let i = len - 22; i >= Math.max(0, len - EOCD_SPAN); i--) {
    if (v.getUint32(i, true) === 0x06054b50 && i + 22 + v.getUint16(i + 20, true) === len) { eocd = i; break }
  }
  if (eocd < 0) fail(BAD)
  if (eocd >= 20 && v.getUint32(eocd - 20, true) === 0x07064b50) fail(UNSUPPORTED)
  const count = v.getUint16(eocd + 10, true)
  const cdSize = v.getUint32(eocd + 12, true)
  const cdOff = v.getUint32(eocd + 16, true)
  if (v.getUint16(eocd + 4, true) !== 0 || v.getUint16(eocd + 6, true) !== 0 || v.getUint16(eocd + 8, true) !== count) fail(UNSUPPORTED)
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) fail(UNSUPPORTED)
  if (count === 0) fail('Hãy chọn tệp gói')
  if (count > MAX_ENTRIES + 1) fail('Gói có quá 10 tệp')
  if (cdOff + cdSize > eocd) fail(BAD)

  const entries: { name: string; flags: number; method: number; crc: number; csize: number; usize: number; local: number }[] = []
  let p = cdOff
  for (let i = 0; i < count; i++) {
    if (p + 46 > cdOff + cdSize || v.getUint32(p, true) !== 0x02014b50) fail(BAD)
    const flags = v.getUint16(p + 8, true)
    const method = v.getUint16(p + 10, true)
    const crc = v.getUint32(p + 16, true)
    const csize = v.getUint32(p + 20, true)
    const usize = v.getUint32(p + 24, true)
    const nameLen = v.getUint16(p + 28, true)
    const extraLen = v.getUint16(p + 30, true)
    const commentLen = v.getUint16(p + 32, true)
    const disk = v.getUint16(p + 34, true)
    const local = v.getUint32(p + 42, true)
    const next = p + 46 + nameLen + extraLen + commentLen
    if (next > cdOff + cdSize) fail(BAD)
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff || disk === 0xffff || disk !== 0) fail(UNSUPPORTED)
    const raw = bytes.subarray(p + 46, p + 46 + nameLen)
    const name = new TextDecoder('utf-8').decode(raw)
    entries.push({ name, flags, method, crc, csize, usize, local })
    p = next
  }

  for (const e of entries) {
    if (e.flags & 1) fail('Tệp nén có mật khẩu: hãy nén lại không mật khẩu')
    if (e.method !== 0 && e.method !== 8) fail('Tệp nén dùng cách nén chưa hỗ trợ')
    if (/[/\\]|\.\./.test(e.name) || !(application ? e.name === (application === 'resource' ? 'resource.json' : 'application.json') : FILE_NAME.test(e.name) || e.name === VIEW_FILE)) fail(`Tên tệp "${e.name}" không hợp lệ`)
    if (e.usize > max) fail(`Tệp "${e.name}" vượt quá ${max / 1024} KB`)
  }
  if (new Set(entries.map((e) => e.name)).size !== entries.length) {
    const seen = new Set<string>()
    for (const e of entries) { if (seen.has(e.name)) fail(`Tên tệp "${e.name}" bị trùng`); seen.add(e.name) }
  }

  const out: ZipEntry[] = []
  for (const e of entries) {
    if (e.local + 30 > len || v.getUint32(e.local, true) !== 0x04034b50) fail(BAD)
    const start = e.local + 30 + v.getUint16(e.local + 26, true) + v.getUint16(e.local + 28, true)
    if (start + e.csize > len) fail(BAD)
    const data = bytes.subarray(start, start + e.csize)
    if (e.method === 8 && e.csize > max + 1024) fail(`Tệp "${e.name}" vượt quá ${max / 1024} KB`)
    let plain: Uint8Array
    if (e.method === 0) {
      if (data.length > max) fail(`Tệp "${e.name}" vượt quá ${max / 1024} KB`)
      plain = data
    } else plain = await inflate(data, e.name, max)
    if (plain.length !== e.usize || crc32(plain) !== e.crc) fail(`Tệp "${e.name}" bị hỏng`)
    let content: string
    try { content = new TextDecoder('utf-8', { fatal: true }).decode(plain) } catch { fail(`Tệp "${e.name}" không phải văn bản UTF-8`) }
    out.push({ name: e.name, content })
  }
  if (out.filter((f) => f.name !== VIEW_FILE).length > MAX_ENTRIES) fail('Gói có quá 10 tệp')
  return out
}

const isZip = (f: PickedFile): boolean => /\.zip$/i.test(f.name)

export async function readPicked(files: PickedFile[]): Promise<ZipEntry[]> {
  if (!files.length) fail('Hãy chọn tệp gói')
  if (files.some(isZip)) {
    if (files.length > 1) fail('Chỉ chọn một tệp .zip hoặc các tệp .bpmn20.xml và .dmn')
    if (files[0].size! > MAX_ZIP) fail('Tệp nén vượt quá 3 MB')
    return readZip(new Uint8Array(await files[0].arrayBuffer()))
  }
  if (files.length > MAX_ENTRIES) fail('Gói có quá 10 tệp')
  const bad = files.find((f) => !FILE_NAME.test(f.name))
  if (bad) fail(`Tên tệp "${bad.name}" không hợp lệ`)
  return Promise.all(files.map(async (f) => {
    if (f.size! > MAX_SIZE) fail(`Tệp "${f.name}" vượt quá 256 KB`)
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (bytes.length > MAX_SIZE) fail(`Tệp "${f.name}" vượt quá 256 KB`)
    try { return { name: f.name, content: new TextDecoder('utf-8', { fatal: true }).decode(bytes) } } catch { fail(`Tệp "${f.name}" không phải văn bản UTF-8`) }
  }))
}
