// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The floating assistant's talk, kept in the browser for one sign-in: a reload or another page finds it, a new sign-in
// (another Keycloak session id) starts empty. Pure, so the tests read it without a browser.

export const KEEP = 30
export const keyOf = (user) => `placetflow-tro-ly:${user || 'khach'}`

export function readTalk(storage, user, sid) {
  try {
    const d = JSON.parse(storage?.getItem(keyOf(user)) ?? 'null')
    return d?.sid === (sid ?? '') && Array.isArray(d.tin) ? d.tin : []
  } catch { return [] }
}

// shortcut: the last talk stays in this browser after a sign-out until the next sign-in replaces it; clear it on sign-out if shared computers matter.
export function writeTalk(storage, user, sid, tin) {
  try { storage?.setItem(keyOf(user), JSON.stringify({ sid: sid ?? '', tin: tin.slice(-KEEP) })) } catch { /* blocked or full: the talk stays in memory */ }
}

// The launcher's distance from the right and bottom edges, kept so the whole button stays on screen.
export const clampSpot = ({ right, bottom }, w, h, size = 56, gap = 8) => ({
  right: Math.round(Math.min(Math.max(gap, right), w - size - gap)),
  bottom: Math.round(Math.min(Math.max(gap, bottom), h - size - gap)),
})

// The suggestion bubbles: examples not asked yet in this talk.
export const suggestionsFor = (examples, tin, n = 3) => examples.filter((e) => !tin.some((m) => !m.ai && m.text === e)).slice(0, n)

// The previous turn for the server: the last answer in the talk (the whole question it answered, its text cut short, the question it asked back).
export function truocTu(tin) {
  const m = tin.at(-1)
  if (!m?.ai || !m.answer?.answer?.text || m.answer?.khongTruoc) return ''
  const t = { cau: (m.answer.hieuLa ?? m.cau ?? '').slice(0, 300), traLoi: m.answer.answer.text.slice(0, 600), ...(m.answer.hoiLai && { hoiLai: m.answer.hoiLai }) }
  return `&truoc=${encodeURIComponent(JSON.stringify(t))}`
}

// Latest draft created or edited in the current talk; cleared automatically when the user starts a fresh talk ("Trò chuyện mới").
export function banNhapHienTai(tin) {
  for (let i = tin.length - 1; i >= 0; i--) {
    const m = tin[i]
    if (m?.ai && m.answer?.deNghi?.key) {
      const d = m.answer.deNghi
      const cau = d.moTa ?? m.cau
      return { key: d.key, values: d.values ?? {}, ...(cau && { cau: String(cau).slice(0, 450) }) }
    }
  }
  return null
}

export function nhapTu(tin) {
  const d = banNhapHienTai(tin)
  if (!d) return ''
  const json = JSON.stringify(d)
  return json.length <= 3200 ? `&nhap=${encodeURIComponent(json)}` : ''
}

// Flags the turn immediately following clicking "Soạn đề nghị" so descriptions without an amount still open the draft flow.
export const soanTu = (tin) => (tin.at(-1)?.ai && tin.at(-1)?.answer?.dangSoan ? '&soan=1' : '')
