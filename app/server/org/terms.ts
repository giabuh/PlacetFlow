// SPDX-License-Identifier: Apache-2.0
// The organization's own words and name (spec §4.6). Pure: the BFF, the PDF renderers and the mock's fixtures use it.
// The defaults are declared again in web/src/core/terms.ts, because the production image has no web/ folder and web code does
// not import from server/; web/src/core/__tests__/terms.test.ts asserts the two are equal.
import { HttpError } from '../errors.ts'
import type { OrgConfig, OrgConfigRow, OrgWords, TermKey, Terms, ValidatedOrgConfigRow } from './types.ts'

export const DEFAULT_TERMS: Readonly<Terms> = Object.freeze({
  hoSo: 'hồ sơ', deNghi: 'đề nghị', vanBan: 'văn bản', quyTrinh: 'quy trình', nguoiGui: 'người gửi',
  nguoiDuyet: 'người duyệt', nguoiNhan: 'người nhận', donVi: 'đơn vị', phongBan: 'phòng ban', hopViec: 'việc cần làm',
  phieu: 'số thứ tự', quay: 'quầy',
})

const wordOf = (terms: Partial<Terms> | null | undefined, key: TermKey): string => terms?.[key] ?? DEFAULT_TERMS[key]
const firstRest = ([first = '', ...rest]: string): [string, string] => [first, rest.join('')]

// The word for mid-sentence. "Phiếu yêu cầu" typed with a capital reads wrong there; "KPI" must not become "kPI".
export function t(terms: Partial<Terms> | null | undefined, key: TermKey): string {
  const word = wordOf(terms, key)
  if (!/^\p{Lu}\p{Ll}/u.test(word)) return word
  const [first, rest] = firstRest(word)
  return first.toLocaleLowerCase('vi') + rest
}

export function T(terms: Partial<Terms> | null | undefined, key: TermKey): string {
  const [first, rest] = firstRest(wordOf(terms, key))
  return first.toLocaleUpperCase('vi') + rest
}

// The org's words as the { t, T } pair server/canvas/labels.ts reads (ctx.words). Missing terms read the defaults.
export const wordsFrom = (terms?: Partial<Terms> | null): OrgWords => ({ t: (key) => t(terms, key), T: (key) => T(terms, key) })

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

// What a stored row gives. Anything unusable falls back word by word, so a row edited by hand cannot break a route.
export function mergeTerms(stored: unknown): Terms {
  const terms: Terms = { ...DEFAULT_TERMS }
  if (!isObject(stored)) return terms
  for (const key of Object.keys(DEFAULT_TERMS) as TermKey[]) {
    if (Object.hasOwn(stored, key) && typeof stored[key] === 'string' && stored[key].trim()) terms[key] = stored[key].trim()
  }
  return terms
}

// header: the national header's switch before anyone saves the settings.
export const configFrom = (row: OrgConfigRow | null | undefined, envName: string, header = true): OrgConfig => ({
  orgName: (typeof row?.ten_to_chuc === 'string' && row.ten_to_chuc.trim()) || envName,
  phone: typeof row?.dien_thoai === 'string' ? row.dien_thoai.trim() : '',
  terms: mergeTerms(row?.thuat_ngu),
  printNationalHeader: row ? row.in_quoc_hieu !== false : header,
})

// Controls, format characters (bidi overrides, zero-width), line separators, private-use and unassigned characters, what
// renders as nothing (Hangul filler) and lone surrogates: the name is sealed on a paper, so what a person reads must be
// what is stored.
const unprintable = (s: string): boolean => /[\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u.test(s) || !s.isWellFormed()
// A braille blank or a lone combining mark passes the test above and still looks blank.
const readable = (s: string): boolean => /[\p{L}\p{N}]/u.test(s)
const clean = (s: string): string => s.normalize('NFC').trim()
const lengthOf = (s: string): number => [...s].length
// The paper prints a run of white space as one space, and the seal must hold what it prints.
const oneSpace = (s: string): string => s.replace(/\s+/g, ' ')

function nameFrom(value: unknown, envName: string): string | null {
  if (value === null) return null
  if (typeof value !== 'string') throw new HttpError(400, 'Tên tổ chức không hợp lệ')
  const name = clean(value)
  // The screen sends the name back unchanged when only a word was edited: that must not pin ORG_NAME as a stored name,
  // nor be refused because of what ORG_NAME holds.
  const printed = oneSpace(name)
  if (printed === oneSpace(clean(envName))) return null
  if (!name || lengthOf(printed) > 100) throw new HttpError(400, 'Tên tổ chức cần từ 1 đến 100 ký tự')
  if (unprintable(name) || /["$`\\]/.test(name)) throw new HttpError(400, 'Tên tổ chức không được chứa ký tự điều khiển hoặc các ký tự " $ ` \\')
  if (!readable(name)) throw new HttpError(400, 'Tên tổ chức cần có ít nhất một chữ hoặc số')
  return printed
}

// As people write it: "0236 3 841 000 (giờ hành chính)" is a sentence, not a number.
function phoneFrom(value: unknown): string | null {
  const phone = typeof value === 'string' ? oneSpace(clean(value)) : value
  if (phone === null || phone === '') return null
  if (typeof phone !== 'string' || !/^\+?[0-9][0-9 .()-]{1,28}$/.test(phone) || phone.replace(/\D/g, '').length < 3) throw new HttpError(400, 'Số điện thoại chỉ gồm chữ số, dấu cách, dấu chấm và gạch nối, từ 3 chữ số')
  return phone
}

function termsFrom(value: unknown): Partial<Terms> {
  if (!isObject(value)) throw new HttpError(400, 'Từ ngữ không hợp lệ')
  const out: Partial<Terms> = {}
  for (const [key, raw] of Object.entries(value)) {
    if (!Object.hasOwn(DEFAULT_TERMS, key)) throw new HttpError(400, `Không có từ ngữ "${key}"`)
    if (typeof raw !== 'string') throw new HttpError(400, `Từ thay cho "${DEFAULT_TERMS[key as TermKey]}" không hợp lệ`)
    const word = clean(raw)
    if (!word) continue
    if (lengthOf(word) > 40 || unprintable(word) || !readable(word) || /[<>]/.test(word)) {
      throw new HttpError(400, `Từ thay cho "${DEFAULT_TERMS[key as TermKey]}" cần có chữ hoặc số, tối đa 40 ký tự, không có ký tự điều khiển hoặc < >`)
    }
    out[key as TermKey] = word
  }
  return out
}

// The columns of api.cau_hinh from the body of PUT /api/admin/config.
export function validateConfig(body: unknown, envName: string): ValidatedOrgConfigRow {
  if (!isObject(body) || typeof body.printNationalHeader !== 'boolean') throw new HttpError(400, 'Cấu hình không hợp lệ')
  return { ten_to_chuc: nameFrom(body.orgName, envName), thuat_ngu: termsFrom(body.terms), in_quoc_hieu: body.printNationalHeader, ...(body.phone !== undefined && { dien_thoai: phoneFrom(body.phone) }) }
}
