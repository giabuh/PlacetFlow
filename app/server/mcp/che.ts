// SPDX-License-Identifier: Apache-2.0
// Masking of sensitive values on the chat side (see spec "Masking (D4)").
import { CONTACT } from '../ekg/concepts.ts'
import type { MaskKind, MaskOptions } from './types.ts'
export const KIND = { A: 'A', B: 'B', D: 'D' } as const

const norm = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
const D_RE = /secret|password|mat khau|token|chu ky|signature|passkey|attachment|tep dinh kem|dinh kem|\blinked\b|staff ?data|hinh anh|anh chan dung|anh the\b|photo|vi tri hien tai|toa do|\bgps\b|\blocation\b|\bscan\b/
// A label that is only 'Ảnh' or 'Vị trí' means a device field; inside a longer label these words are ordinary ('Tên anh chị').
const D_BARE = /^(?:anh|vi tri)$/
const B_RE = /\bmssv\b|\bmsv\b|student[ _-]?id|ma sinh vien|ma sv\b/
const A_RE = /e-?mail|dien thoai|\bsdt\b|\bphone\b|tai khoan|\bstk\b|so tk\b|account ?number|bank ?account|\bmst\b|ma so thue|tax ?(code|id)|\bcccd\b|\bcmnd\b|can cuoc/
const A_CONCEPTS = new Set([...CONTACT, 'taxCode', 'bankAccount', 'nationalId'])
const ID_KEYS = new Set(['id', 'taskId', 'processInstanceId', 'processDefinitionId', 'definitionId', 'docId', 'cardId', 'ref'])

export function kindOf(key: unknown, label?: unknown, concept?: unknown): MaskKind | null {
  // concepts look like 'Kind.concept'; 'device' and 'secret' are caller-side markers for kind D, not in concepts.ts
  const c = String(concept ?? '').split('.').pop() as string
  if (c === 'device' || c === 'secret') return KIND.D
  const s = norm(`${key} ${label}`.replace(/([a-z])([A-Z])/g, '$1 $2'))
  if (D_RE.test(s) || D_BARE.test(norm(label).trim())) return KIND.D
  if (A_CONCEPTS.has(c) || A_RE.test(s)) return KIND.A
  return B_RE.test(s) ? KIND.B : null
}

export const isId = (key: string): boolean => ID_KEYS.has(key)

const tail = (s: string, n: number): string => (s.length <= n ? '…' : '…' + s.slice(-n))

// Order matters: graph keys and e-mails first, then ids, so the phone pattern does not split them.
const PATTERNS = [
  /\b[A-Za-z]+:(?:mst|stk|sdt|phone|email|cccd):\S+/g,
  /[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+/g,
  /(?<!\d)\d{3}[ .]?\d{3}[ .]?\d{3}[ .]?\d{3}(?!\d)/g, // 12-digit CCCD
  /(?<!\d)\d{10}-?\d{3}(?!\d)/g, // 13-digit MST
  // phone: not inside a word, a decimal or an id ('8410bb2e-0123-…', '0.12345678'); 9-10 digits after the prefix
  /(?<![\w+.-])(?:(?:\(?\+84\)?|84)[ .-]?|0)\d(?:[ .-]?\d){8,9}(?!\w)/g,
]
const CMND = /(\b(?:CMND|CCCD)\W{0,3}(?:s[ốo]\W{0,3})?)(\d{3}[ .]?\d{3}[ .]?\d{3})(?!\d)/gi
export function text(s: string): string
export function text<T>(s: T): T
export function text(s: unknown): unknown {
  if (typeof s !== 'string') return s
  return PATTERNS.reduce((acc, re) => acc.replace(re, (m) => tail(m, 3)), s).replace(CMND, (_, p: string, n: string) => p + tail(n, 3))
}

const plain = (v: unknown) => v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))

const MAX_DEPTH = 50

// seen and depth are internal: a repeated object or one nested past MAX_DEPTH becomes '…' instead of overflowing the stack.
export function value(key: string, label: unknown, v: unknown, opts: MaskOptions = {}, seen: WeakSet<object> = new WeakSet(), depth = 0): unknown {
  const { concept, fromInput = false, field = false } = opts
  if (fromInput) return v
  if (!field && isId(key)) return v
  const kind = kindOf(key, label, concept)
  if (kind === KIND.D) return undefined
  if (Array.isArray(v) || plain(v)) {
    if (seen.has(v as object) || depth >= MAX_DEPTH) return '…'
    seen.add(v as object)
    if (Array.isArray(v)) return v.map((x): unknown => value(key, label, x, opts, seen, depth + 1))
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]): [string, unknown] => [k, value(k, k, x, {}, seen, depth + 1)]))
  }
  if (typeof v === 'number' && kind) v = String(v)
  if (typeof v !== 'string') return v
  if (kind === KIND.A) return tail(v, 3)
  if (kind === KIND.B) return tail(v, 4)
  return text(v)
}
