// SPDX-License-Identifier: Apache-2.0
// Finds personal and network details in what is about to be shared. A name or a password typed into a label looks like any
// other word, so the person sharing still has to read the text.
const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)'
// Shaped like nothing an identifier or a sentence of a workflow contains, so these are looked for everywhere.
const ANYWHERE: [RegExp, string][] = [
  [/(?<![A-Za-z0-9])(?:[spr]k[-_](?:live|test|ant|proj)[-_][\w-]{6,}|sk-[A-Za-z0-9]{20,}|whsec_\w{16,}|gh[opsur]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|xox[a-z]-[\w-]{10,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.[\w-]{10,}|\d{8,10}:[\w-]{30,})|-----BEGIN /, 'khóa truy cập'],
  [/(?<![\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,62})\.){1,8}(?:com|net|org|info|biz|io|dev|app|cloud|site|online|xyz|vn|gov|edu|local|lan|internal|intranet|corp|localdomain|example)(?![\w-])/i, 'địa chỉ mạng'],
  // Four small numbers are a heading in a regulation; an address of a network has a larger one or a private start.
  [new RegExp('(?<![\\w.,])(?=10\\.|127\\.|[\\d.]*\\d{3})(?:' + OCTET + '\\.){3}' + OCTET + '(?![\\w]|[.,]\\d)'), 'địa chỉ mạng'],
]
const PRIVATE: [RegExp, string][] = [
  [/(?<![A-Za-z0-9])(?:(?=[a-zA-Z]*\d)(?=[a-z\d]*[A-Z])(?=[A-Z\d]*[a-z])[A-Za-z0-9]{32,}|[a-f0-9]{32,})(?![A-Za-z0-9])/, 'khóa truy cập'],
  [/[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/i, 'địa chỉ email'],
  [/:\/\/|\bwww\.|\blocalhost\b/i, 'địa chỉ mạng'],
  [/(?<![\d.,])(?:\+\d{1,2}|0)\)?(?:[ .()-]{0,3}\d){8,11}(?!\d)|(?<!\d)1[89]00[ .-]?\d{4}(?:\d{2})?(?!\d)/, 'số điện thoại hoặc số giấy tờ'],
  [/(?<![\d.,])(?:\d{9,19}|\d{3,6}(?:[ -]\d{3,6}){2,4})(?![\d.,]*\d)/, 'số tài khoản hoặc số giấy tờ'],
]
// An amount a rule compares with is a number, however long it is.
const AMOUNT = /^\s*(?:(?:[<>]=?|[=!]=)\s*)?-?\d+\s*$/
// Identifiers are held to their own grammar. Everything else is text a person wrote, and so is one word where a name belongs.
const IDENTIFIER = /^[A-Za-z_][\w.-]*$/
const WRITTEN = ['name', 'title', 'label', 'hint', 'text', 'description', 'subject', 'create', 'reason', 'criteria', 'normal', 'copyright']
// The labels of a form are kept by field.
const under = (key: string, k: string) => (key === 'labels' ? 'label' : k)
export function privateText(v: unknown, out: string[] = [], key = ''): string[] {
  if (typeof v === 'string') {
    const plain = AMOUNT.test(v) || (IDENTIFIER.test(v) && !WRITTEN.includes(key))
    for (const [re, what] of plain ? ANYWHERE : [...ANYWHERE, ...PRIVATE]) if (re.test(v))
      out.push('Nội dung “' + (v.length > 60 ? v.slice(0, 60) + '…' : v) + '” có ' + what + '. Hãy xóa trước khi chia sẻ.')
  } else if (Array.isArray(v)) for (const x of v) privateText(x, out, key)
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) privateText(x, out, under(key, k))
  return out
}

// Every text a person wrote, once and in the order of the file, to read before it leaves.
export function writtenText(v: unknown): string[] {
  const out = new Set<string>()
  const walk = (x: unknown, key: string) => {
    if (typeof x === 'string') { if (x.trim() && WRITTEN.includes(key)) out.add(x) }
    else if (Array.isArray(x)) for (const y of x) walk(y, key)
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, under(key, k))
  }
  walk(v, '')
  return [...out]
}
