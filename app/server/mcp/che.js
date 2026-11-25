// Masking of sensitive values on the chat side (see spec "Masking (D4)").
import { CONTACT } from '../ekg/concepts.js'
export const KIND = { A: 'A', B: 'B', D: 'D' }

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
const D_RE = /secret|password|mat khau|token|chu ky|signature|passkey|attachment|tep dinh kem|dinh kem|\blinked\b|staff ?data|\banh\b|photo|vi tri|\blocation\b|\bscan\b/
const B_RE = /\bmssv\b|\bmsv\b|student[ _-]?id|ma sinh vien|ma sv\b/
const A_RE = /e-?mail|dien thoai|\bsdt\b|\bphone\b|tai khoan|\bstk\b|so tk\b|account ?number|bank ?account|\bmst\b|ma so thue|tax ?(code|id)|\bcccd\b|\bcmnd\b|can cuoc/
const A_CONCEPTS = new Set([...CONTACT, 'taxCode', 'bankAccount', 'nationalId'])
const ID_KEYS = new Set(['id', 'taskId', 'processInstanceId', 'processDefinitionId', 'definitionId', 'docId', 'cardId', 'ref'])

export function kindOf(key, label, concept) {
  // concepts look like 'Kind.concept'; 'device' and 'secret' are caller-side markers for kind D, not in concepts.js
  const c = String(concept ?? '').split('.').pop()
  if (c === 'device' || c === 'secret') return KIND.D
  const s = norm(`${key} ${label}`.replace(/([a-z])([A-Z])/g, '$1 $2'))
  if (D_RE.test(s)) return KIND.D
  if (A_CONCEPTS.has(c) || A_RE.test(s)) return KIND.A
  return B_RE.test(s) ? KIND.B : null
}

export const isId = (key) => ID_KEYS.has(key)

const tail = (s, n) => (s.length <= n ? '…' : '…' + s.slice(-n))

// Order matters: graph keys and e-mails first, then ids, so the phone pattern does not split them.
const PATTERNS = [
  /\b[A-Za-z]+:(?:mst|stk|sdt|phone|email|cccd):\S+/g,
  /[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+/g,
  /(?<!\d)\d{3}[ .]?\d{3}[ .]?\d{3}[ .]?\d{3}(?!\d)/g, // 12-digit CCCD
  /(?<!\d)\d{10}-?\d{3}(?!\d)/g, // 13-digit MST
  /(?<![\d+])(?:\(?\+84\)?|84|0)[ .-]?\d(?:[ .-]?\d){7,9}(?!\d)/g, // phone
]
const CMND = /(\b(?:CMND|CCCD)\W{0,3}(?:s[ốo]\W{0,3})?)(\d{3}[ .]?\d{3}[ .]?\d{3})(?!\d)/gi
export function text(s) {
  if (typeof s !== 'string') return s
  return PATTERNS.reduce((acc, re) => acc.replace(re, (m) => tail(m, 3)), s).replace(CMND, (_, p, n) => p + tail(n, 3))
}

const plain = (v) => v && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))

export function value(key, label, v, opts = {}) {
  const { concept, fromInput = false, field = false } = opts
  if (fromInput) return v
  if (!field && isId(key)) return v
  const kind = kindOf(key, label, concept)
  if (kind === KIND.D) return undefined
  if (Array.isArray(v)) return v.map((x) => value(key, label, x, opts))
  if (plain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(k, k, x)]))
  if (typeof v === 'number' && kind) v = String(v)
  if (typeof v !== 'string') return v
  if (kind === KIND.A) return tail(v, 3)
  if (kind === KIND.B) return tail(v, 4)
  return text(v)
}
