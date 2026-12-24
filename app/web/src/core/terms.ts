// SPDX-License-Identifier: Apache-2.0
// The organization's name and words on screen. The defaults are declared again here (see server/org/terms.ts) because web code
// does not import from server/; terms.test.ts asserts the two are equal. No module may call t or T at top level: main.ts
// fills this after the imports have run, so a value computed at import would keep the default words for good.
import { shallowRef } from 'vue'

export const DEFAULT_TERMS = Object.freeze({
  hoSo: 'hồ sơ', deNghi: 'đề nghị', vanBan: 'văn bản', quyTrinh: 'quy trình', nguoiGui: 'người gửi',
  nguoiDuyet: 'người duyệt', nguoiNhan: 'người nhận', donVi: 'đơn vị', phongBan: 'phòng ban', hopViec: 'việc cần làm',
  phieu: 'số thứ tự', quay: 'quầy',
})

export type TermKey = keyof typeof DEFAULT_TERMS
export type Terms = Record<TermKey, string>
// ai: whether a model can help now with drafts and suggestions (GET /api/config). The assistant is offered either way: it answers from the data.
export type OrgConfig = { orgName: string; phone: string; terms: Terms; printNationalHeader: boolean; ai: boolean }
export type PartialOrgConfig = { orgName?: string; phone?: string; terms?: Partial<Terms>; printNationalHeader?: boolean; ai?: boolean } | null | undefined

export const config = shallowRef<OrgConfig>({ orgName: '', phone: '', terms: { ...DEFAULT_TERMS }, printNationalHeader: true, ai: true })

export function applyConfig(answer: PartialOrgConfig): void {
  config.value = { orgName: answer?.orgName ?? '', phone: answer?.phone ?? '', terms: { ...DEFAULT_TERMS, ...answer?.terms }, printNationalHeader: answer?.printNationalHeader !== false, ai: answer?.ai ?? config.value.ai }
}

const firstRest = ([first = '', ...rest]: string): [string, string] => [first, rest.join('')]

export function capitalize(word: string): string {
  const [first, rest] = firstRest(word)
  return first.toLocaleUpperCase('vi') + rest
}

const wordOf = (key: TermKey): string => config.value.terms[key] ?? DEFAULT_TERMS[key]

// The word for mid-sentence. "Phiếu yêu cầu" typed with a capital reads wrong there; "KPI" must not become "kPI".
export function t(key: TermKey): string {
  const word = wordOf(key)
  if (!/^\p{Lu}\p{Ll}/u.test(word)) return word
  const [first, rest] = firstRest(word)
  return first.toLocaleLowerCase('vi') + rest
}

export const T = (key: TermKey): string => capitalize(wordOf(key))
// The current org's words as the { t, T } pair features/canvas/model/labels.ts reads (ctx.words).
export const words = Object.freeze({ t, T })

// Before mounting. A failure or a BFF that does not answer keeps the default words: a blank page would be worse than a
// default word. `api` is passed in so tests need no Keycloak.
export async function startupConfig(api: (path: string) => Promise<PartialOrgConfig>, ms = 5000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<void>((resolve) => { timer = setTimeout(resolve, ms) })
  try {
    const answer = await Promise.race([api('/config'), late])
    if (answer) applyConfig(answer)
  } catch { /* the defaults stay */ } finally {
    clearTimeout(timer)
  }
}
