// SPDX-License-Identifier: Apache-2.0
// What a person types or pastes to check a paper: the long code printed beside the QR, or the whole address behind it.
import { t } from '../../core/terms.ts'

// The code may have lost its dashes or gained spaces on the way out of a PDF, and an eye takes 1 for l and 0 for O.
const CODE = /(?<![0-9a-f])([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?![0-9a-f])/i
// The code of the lists (server/documents/code.ts), with or without its beginning. It opens no paper: too few characters to protect one.
export const isShortCode = (input: string): boolean => /^\s*(?:VB[-\s]*(?:\d{4}[-\s]*)?(?:[0-9a-f]{4}){1,2}|(?:\d{4}-)?[0-9a-f]{8})\s*$/i.test(input)
const PARTS = [8, 4, 4, 4, 12]
// A code has digits and a to f only, so l, I and O can only be what they look like.
const asDigits = (s: string): string => s.replace(/[lI|]/g, '1').replace(/[oO]/g, '0')

// The page that checks this paper, or null. The ledger anchor of a pasted address goes along: without it the check is weaker.
export function paperPath(input: string): string | null {
  const joined = input.replace(/\s+/g, '')
  const code = [input, joined, asDigits(input), asDigits(joined)].map((s) => s.match(CODE)).find(Boolean)
  if (!code) return null
  const anchor = joined.match(/[?&]moc=([\w.-]+)/)?.[1]
  return `/v/${code.slice(1).join('-').toLowerCase()}${anchor ? `?moc=${anchor}` : ''}`
}

export const paperId = (input: string): string | null => paperPath(input)?.slice('/v/'.length).split('?')[0] ?? null

// Names the one character or the part that is wrong: nobody types 36 characters again to find it.
export function codeProblem(input: string): string {
  if (!input.trim()) return 'Hãy nhập mã hoặc dán đường dẫn của tờ giấy.'
  if (isShortCode(input)) return `Đây là mã rút gọn, chưa đủ để kiểm tra. Hãy nhập dòng “Mã ${t('vanBan')}” dài 36 ký tự in cạnh mã QR của tờ giấy.`
  const typed = input.replace(/\s+/g, '').split('?')[0]!.split(/[/:]/).at(-1)!, code = asDigits(typed)
  const length = code.replaceAll('-', '').length
  if (length < 20 || length > 44) return 'Chưa nhận ra mã này. Mã đúng dài 36 ký tự, in cạnh mã QR, có dạng 1b4e28ba-2fa1-11d2-883f-0016d3cca427.'
  const wrong = code.search(/[^0-9a-f-]/i)
  if (wrong >= 0) return `Mã chỉ có chữ số và các chữ từ a đến f, không có “${typed[wrong]}” (ở chỗ “${typed.slice(Math.max(0, wrong - 3), wrong + 4)}”). Hãy xem lại chỗ đó trên giấy.`
  const parts = code.split('-'), part = parts.length === PARTS.length ? parts.findIndex((p, i) => p.length !== PARTS[i]) : -1
  if (part >= 0) return `Nhóm thứ ${part + 1} của mã, “${parts[part]}”, phải có ${PARTS[part]} ký tự. Hãy xem lại nhóm đó trên giấy.`
  return length === 32 ? 'Các dấu gạch trong mã nằm chưa đúng chỗ. Hãy so lại với tờ giấy.' : `Mã đang ${length < 32 ? 'thiếu' : 'thừa'} ${Math.abs(32 - length)} ký tự. Hãy so lại từng nhóm với tờ giấy.`
}
