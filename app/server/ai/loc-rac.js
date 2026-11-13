// SPDX-License-Identifier: Apache-2.0
// Pure gate for "Điền giúp" text: no imports, so the server and the dev mock (web/dev/api.mock.js) refuse junk the same way.
const MIN_LETTERS = 8
const MIN_WORDS = 2
const MIN_LETTER_SHARE = 0.5
const TOO_SHORT = 'Mô tả ngắn quá hoặc chưa đọc được. Hãy viết rõ bạn cần gì, ví dụ: "Cần 2 bản, nộp cho ngân hàng để làm thủ tục vay".'

// Lower case, no diacritics, đ -> d: the same text whether or not the person typed accents.
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()

const URL_OR_EMAIL = /^(?:(?:https?:\/\/|www\.)\S+|\S+@\S+\.\S+)$/iu

// null when the sentence may go to the model, else the sentence to show the person (HTTP 400).
export function junkReason(text) {
  const s = String(text ?? '').trim()
  if (URL_OR_EMAIL.test(s)) return 'Mô tả chỉ có đường dẫn hoặc địa chỉ email. Hãy viết bằng lời bạn cần gì.'
  const letters = [...s.matchAll(/\p{L}/gu)].map((m) => fold(m[0])).join('')
  const words = s.split(/\s+/).filter((w) => /\p{L}/u.test(w))
  const visible = s.replace(/\s+/gu, '').length
  if (letters.length < MIN_LETTERS || words.length < MIN_WORDS) return TOO_SHORT
  if (letters.length / visible < MIN_LETTER_SHARE) return TOO_SHORT
  if (new Set(letters).size <= 2 || new Set(words.map(fold)).size === 1) return TOO_SHORT
  return null
}

