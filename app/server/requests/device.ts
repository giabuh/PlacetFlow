// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Device field values (photo, signature, location, scan) at the trust boundary: the browser sends them, so the shape,
// ranges and file keys are checked here before they become process variables (spec 2026-11-23-thiet-bi §3).
import { HttpError } from '../errors.ts'
import { KEY } from '../infra/pdftext.ts'
import { DEVICE_KINDS } from '../canvas/shape.ts'

export { DEVICE_KINDS }

const MAX_STORED = 2000
const MAX_SCAN = 500
const MAX_PHOTOS = 5
// Bytes the black box will read back from storage to hash one stored file (uploads are capped at 10 MB).
export const MAX_FILE_BYTES = { photo: 10 * 1024 * 1024, signature: 1024 * 1024 }
const DAY = 24 * 3600_000
const AHEAD = 5 * 60_000
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

const parse = (raw) => {
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return undefined }
}
const inRange = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi

// The value to store for one device field, or HttpError(400). `previous` is the value already stored: an unchanged
// location carried onto a later step keeps its old time.
export function deviceValue(kind, raw, { previous, now = Date.now(), label = 'Giá trị' } = {}) {
  const bad = (why) => new HttpError(400, `"${label}" ${why}`)
  const key = (k) => {
    if (typeof k !== 'string' || !KEY.test(k)) throw bad('có tệp không hợp lệ')
    return k
  }
  let out
  if (kind === 'photo') {
    const list = parse(raw)
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_PHOTOS) throw bad(`cần từ 1 đến ${MAX_PHOTOS} ảnh`)
    if (new Set(list).size !== list.length) throw bad('có ảnh trùng nhau')
    out = JSON.stringify(list.map(key))
  } else if (kind === 'signature') {
    out = key(raw)
    if (!/\.png$/i.test(out)) throw bad('phải là ảnh PNG')
  } else if (kind === 'location') {
    const v = parse(raw)
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('không phải vị trí hợp lệ')
    const { lat, lng, acc, at } = v
    if (!inRange(lat, -90, 90) || !inRange(lng, -180, 180) || !inRange(acc, 0, 100000)) throw bad('có toạ độ ngoài phạm vi')
    if (typeof at !== 'string' || !ISO.test(at) || !Number.isFinite(Date.parse(at))) throw bad('thiếu thời điểm lấy vị trí')
    out = JSON.stringify({ lat, lng, acc, at: new Date(at).toISOString() })
    const t = Date.parse(at)
    if (out !== previous && (t < now - DAY || t > now + AHEAD)) throw bad('có thời điểm lấy vị trí quá cũ hoặc chưa tới')
  } else if (kind === 'scan') {
    out = typeof raw === 'string' ? raw.trim() : ''
    if (!out || out.length > MAX_SCAN) throw bad(`cần từ 1 đến ${MAX_SCAN} ký tự`)
    if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(out)) throw bad('có ký tự không hợp lệ')
  } else throw bad('không hợp lệ')
  if (out.length > MAX_STORED) throw bad('quá dài')
  return out
}

const keysOf = (kind, stored) => (kind === 'photo' ? parse(stored) : [stored])
export const BAD_FILE = 'Tệp đính kèm không hợp lệ, hãy tải lại tệp'

// The file keys a request holds: its attachment and its photo/signature values (kinds: deviceFields). A key in any other
// variable (typed into a text field) is not a file of the request.
export function instanceFiles(kinds, values) {
  const out = new Set()
  if (typeof values.attachment === 'string' && values.attachment) out.add(values.attachment)
  for (const [id, kind] of Object.entries(kinds)) {
    if ((kind !== 'photo' && kind !== 'signature') || typeof values[id] !== 'string' || !values[id]) continue
    for (const k of [keysOf(kind, values[id])].flat()) if (typeof k === 'string') out.add(k)
  }
  return out
}

// Every photo/signature key must exist in storage, and every file key (these and the attachment) must be the sender's own
// upload or one the request already holds (kept): attaching a key grants reading it to the request's task holders.
// getHead(key) resolves { mine } when the key exists, false when not.
export async function checkDeviceFiles(getHead, props, values, kept = new Set()) {
  const check = async (k, missing) => {
    const head = await getHead(k)
    if (!head) throw new HttpError(400, missing)
    if (!head.mine && !kept.has(k)) throw new HttpError(400, BAD_FILE)
  }
  for (const p of props) {
    if ((p.device !== 'photo' && p.device !== 'signature') || values[p.id] == null || values[p.id] === '') continue
    for (const k of [keysOf(p.device, values[p.id])].flat()) await check(k, `Không tìm thấy tệp đã tải lên cho mục ${p.name}`)
  }
  if (values.attachment) await check(values.attachment, BAD_FILE)
}

// A getHead from the app's getFile (it throws HttpError 404 for a missing key); mine(res) says the sender uploaded it. The body is not read.
// shortcut: platform.js has no HEAD helper (T6 owns it), so this is a GET whose body is cancelled; add headFile there to make it a real HEAD.
export const headFrom = (getFile, mine) => async (key) => {
  try {
    const res = await getFile(key)
    await res.body?.cancel()
    return { mine: mine(res) }
  } catch (err) {
    if (err?.status === 404) return false
    throw err
  }
}
