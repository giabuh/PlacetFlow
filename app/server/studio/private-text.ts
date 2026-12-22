// SPDX-License-Identifier: Apache-2.0
// Finds personal and network details in what is about to be shared. A name or a password typed into a label looks like any
// other word, so the person sharing still has to read the text.
const PRIVATE: [RegExp, string][] = [
  [/[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/i, 'địa chỉ email'],
  [/:\/\/|\bwww\./i, 'địa chỉ mạng'],
  [/(?<![\d.,])(?:\+\d{1,2}|0)(?:[ .-]?\d){8,11}(?!\d)/, 'số điện thoại hoặc số giấy tờ'],
]
// Identifiers are held to their own grammar. Everything else is text a person wrote.
export function privateText(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') {
    if (!/^[A-Za-z_][\w.-]*$/.test(v)) for (const [re, what] of PRIVATE) if (re.test(v))
      out.push('Nội dung “' + (v.length > 60 ? v.slice(0, 60) + '…' : v) + '” có ' + what + '. Hãy xóa trước khi chia sẻ.')
  } else if (v && typeof v === 'object') for (const x of Object.values(v)) privateText(x, out)
  return out
}
