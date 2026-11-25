// Masking of sensitive values on the chat side (see spec "Masking (D4)").
export const KIND = { A: 'A', B: 'B', D: 'D' }

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
const D_RE = /secret|password|mat khau|token|chu ky|signature|passkey|attachment|tep dinh kem|\blinked\b|staffdata/
const B_RE = /\bmssv\b|student[ _-]?id|ma sinh vien/
const A_RE = /e-?mail|dien thoai|\bsdt\b|\bphone\b|tai khoan|\bstk\b|bank ?account|\bmst\b|ma so thue|tax ?(code|id)|\bcccd\b|\bcmnd\b|can cuoc/
const A_CONCEPTS = new Set(['phone', 'email', 'bankAccount', 'taxCode', 'nationalId'])
const ID_KEYS = new Set(['id', 'taskId', 'processInstanceId', 'processDefinitionId', 'definitionId', 'docId', 'cardId', 'ref'])

export function kindOf(key, label, concept) {
  if (concept === 'device' || concept === 'secret') return KIND.D
  const s = norm(`${key} ${label}`.replace(/([a-z])([A-Z])/g, '$1 $2'))
  if (D_RE.test(s)) return KIND.D
  if (A_CONCEPTS.has(concept) || A_RE.test(s)) return KIND.A
  return B_RE.test(s) ? KIND.B : null
}

export const isId = (key) => ID_KEYS.has(key)

const tail = (s, n) => (s.length <= n ? '…' : '…' + s.slice(-n))

// Order matters: graph keys and e-mails first so the phone/id patterns do not split them.
const PATTERNS = [
  /\b[A-Za-z]+:(?:mst|stk|sdt|phone|email|cccd):\S+/g,
  /[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+/g,
  /(?<!\d)\d{12}(?!\d)/g,
  /(?<![\d+])(?:\+84|0)\d{8,10}(?!\d)/g,
]
export function text(s) {
  if (typeof s !== 'string') return s
  return PATTERNS.reduce((acc, re) => acc.replace(re, (m) => tail(m, 3)), s)
}

export function value(key, label, v, { concept, fromInput = false, field = false } = {}) {
  if (typeof v === 'number' || fromInput) return v
  if (!field && isId(key)) return v
  const kind = kindOf(key, label, concept)
  if (kind === KIND.D) return undefined
  if (typeof v !== 'string') return v
  if (kind === KIND.A) return tail(v, 3)
  if (kind === KIND.B) return tail(v, 4)
  return text(v)
}
