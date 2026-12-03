// SPDX-License-Identifier: Apache-2.0
// Malware check of an uploaded file with clamd (INSTREAM over TCP), before the file reaches storage.
// Off unless SCAN_URL is set (e.g. tcp://clamav:3310); SCAN_FAIL=open stores the file when the scanner cannot answer.
import { connect } from 'node:net'
import { HttpError } from '../errors.ts'

const CHUNK = 64 * 1024
const TIMEOUT_MS = 30_000

export type ScanResult = { clean: true } | { clean: false; signature: string }

// clamd's reply to INSTREAM is "stream: OK", "stream: <name> FOUND" or "<reason> ERROR" (e.g. StreamMaxLength exceeded).
export function scanBuffer(body: Buffer, url: string, timeoutMs = TIMEOUT_MS): Promise<ScanResult> {
  const u = new URL(url)
  if (u.protocol !== 'tcp:' || !u.hostname || !u.port) return Promise.reject(new Error('SCAN_URL must look like tcp://host:3310'))
  return new Promise((resolve, reject) => {
    const sock = connect({ host: u.hostname, port: Number(u.port) })
    const parts: Buffer[] = []
    const done = (fn: () => void) => { sock.destroy(); fn() }
    // One deadline for the whole scan, so a scanner that trickles bytes cannot hold the request open.
    const deadline = setTimeout(() => done(() => reject(new Error('scanner timeout'))), timeoutMs)
    sock.on('close', () => clearTimeout(deadline))
    sock.on('error', (e) => done(() => reject(e)))
    sock.on('data', (d) => parts.push(d))
    sock.on('end', () => {
      const reply = Buffer.concat(parts).toString().replace(/\0/g, '').trim()
      const found = /^stream: (.+) FOUND$/.exec(reply)
      if (found) return done(() => resolve({ clean: false, signature: found[1] }))
      if (reply === 'stream: OK') return done(() => resolve({ clean: true }))
      done(() => reject(new Error(`scanner replied: ${reply || 'nothing'}`)))
    })
    sock.on('connect', () => {
      sock.write('zINSTREAM\0')
      for (let i = 0; i < body.length; i += CHUNK) {
        const part = body.subarray(i, i + CHUNK)
        const len = Buffer.alloc(4)
        len.writeUInt32BE(part.length)
        sock.write(len)
        sock.write(part)
      }
      sock.write(Buffer.alloc(4)) // zero-length chunk ends the stream
    })
  })
}

type Log = { warn: (obj: object, msg: string) => void }

// Throws HttpError when the file must not be stored. A no-op without SCAN_URL.
export async function screenUpload(body: Buffer, { name, user, log, timeoutMs }: { name: string; user: string; log: Log; timeoutMs?: number }): Promise<void> {
  const url = process.env.SCAN_URL
  if (!url) return
  let result: ScanResult
  try {
    result = await scanBuffer(body, url, timeoutMs)
  } catch (err) {
    if (process.env.SCAN_FAIL === 'open') return log.warn({ err, file: name, user }, 'upload stored without a malware scan: scanner unavailable (SCAN_FAIL=open)')
    log.warn({ err, file: name, user }, 'upload rejected: scanner unavailable (SCAN_FAIL=closed)')
    throw new HttpError(503, 'Chưa kiểm dịch được tệp, vui lòng thử lại sau')
  }
  if (result.clean) return
  log.warn({ file: name, user, signature: result.signature }, 'upload rejected: malware found')
  throw new HttpError(422, `Tệp bị chặn vì phát hiện mã độc (${result.signature})`)
}
