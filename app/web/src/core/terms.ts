// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The organization's name and words on screen. The defaults are declared again here (see server/org/terms.ts) because web code
// does not import from server/; terms.test.js asserts the two are equal. No module may call t or T at top level: main.js
// fills this after the imports have run, so a value computed at import would keep the default words for good.
import { shallowRef } from 'vue'

export const DEFAULT_TERMS = Object.freeze({
  hoSo: 'hồ sơ', deNghi: 'đề nghị', vanBan: 'văn bản', quyTrinh: 'quy trình', nguoiGui: 'người gửi',
  nguoiDuyet: 'người duyệt', nguoiNhan: 'người nhận', donVi: 'đơn vị', phongBan: 'phòng ban', hopViec: 'hộp việc',
})

export const config = shallowRef({ orgName: '', terms: { ...DEFAULT_TERMS }, printNationalHeader: true })

export function applyConfig(answer) {
  config.value = { orgName: answer?.orgName ?? '', terms: { ...DEFAULT_TERMS, ...answer?.terms }, printNationalHeader: answer?.printNationalHeader !== false }
}

const firstRest = ([first = '', ...rest]) => [first, rest.join('')]

export function capitalize(word) {
  const [first, rest] = firstRest(word)
  return first.toLocaleUpperCase('vi') + rest
}

const wordOf = (key) => config.value.terms[key] ?? DEFAULT_TERMS[key]

// The word for mid-sentence. "Phiếu yêu cầu" typed with a capital reads wrong there; "KPI" must not become "kPI".
export function t(key) {
  const word = wordOf(key)
  if (!/^\p{Lu}\p{Ll}/u.test(word)) return word
  const [first, rest] = firstRest(word)
  return first.toLocaleLowerCase('vi') + rest
}

export const T = (key) => capitalize(wordOf(key))
// The current org's words as the { t, T } pair features/canvas/model/labels.ts reads (ctx.words).
export const words = Object.freeze({ t, T })

// Before mounting. A failure or a BFF that does not answer keeps the default words: a blank page would be worse than a
// default word. `api` is passed in so tests need no Keycloak.
export async function startupConfig(api, ms = 5000) {
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms) })
  try {
    const answer = await Promise.race([api('/config'), late])
    if (answer) applyConfig(answer)
  } catch { /* the defaults stay */ } finally {
    clearTimeout(timer)
  }
}
