// SPDX-License-Identifier: Apache-2.0
// What a person types or pastes to check a paper: the long code printed beside the QR, or the whole address behind it.
// The code may have lost its dashes or gained spaces on the way out of a PDF.
const CODE = /(?<![0-9a-f])([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?![0-9a-f])/i
const SHORT = /^\s*VB-\d{4}-(?:[0-9a-f]{4}){1,2}\s*$/i

// The page that checks this paper, or null. The ledger anchor of a pasted address goes along: without it the check is weaker.
export function paperPath(input: string): string | null {
  const joined = input.replace(/\s+/g, '')
  const code = input.match(CODE) ?? joined.match(CODE)
  if (!code) return null
  const anchor = joined.match(/[?&]moc=([\w.-]+)/)?.[1]
  return `/v/${code.slice(1).join('-').toLowerCase()}${anchor ? `?moc=${anchor}` : ''}`
}

export function codeProblem(input: string): string {
  if (!input.trim()) return 'Hãy nhập mã hoặc dán đường dẫn của tờ giấy.'
  if (SHORT.test(input)) return 'Đây là mã rút gọn, chưa đủ để kiểm tra. Hãy dùng mã dài 36 ký tự in cạnh mã QR của tờ giấy.'
  return 'Chưa nhận ra mã này. Mã đúng dài 36 ký tự, in cạnh mã QR, có dạng 1b4e28ba-2fa1-11d2-883f-0016d3cca427.'
}
