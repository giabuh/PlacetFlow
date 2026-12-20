// SPDX-License-Identifier: Apache-2.0
// The floating assistant's talk, kept in the browser for one sign-in: a reload or another page finds it, a new sign-in
// (another Keycloak session id) starts empty. Pure, so the tests read it without a browser.

import type { DeNghiDraft, HanhDongCard, HoiDapChi, HoiDapCitation, HoiLai, KhaNangPayload, LuaChon, TroLyAnswer } from '../../../../server/tro-ly/types.ts'
import type { ActionOutcome } from './lam-giup.ts'
import type { PageContextRef } from './ngu-canh.ts'

export type TalkStorage = {
  getItem: (key: string) => string | null
  setItem?: (key: string, value: string) => void
}
export type ChatCitation = Omit<HoiDapCitation, 'key'> & { key: string; cho?: string; open?: boolean; line?: string }
export type ChatDraft = Partial<DeNghiDraft> & { key: string; name: string }
export type ChatAnswer = Partial<Omit<TroLyAnswer, 'answer' | 'citations'>> & {
  answer: { text: string; by?: string }
  citations?: ChatCitation[]
  chi?: HoiDapChi | null
  goiY?: string[]
  goiYNhap?: string[]
  aiNgoai?: boolean
  hoiLai?: HoiLai
  luaChon?: LuaChon[]
  hieuLa?: string
  nguCanhLoi?: boolean
  khaNang?: KhaNangPayload
  hanhDong?: HanhDongCard
  deNghi?: ChatDraft
  trang?: boolean
  khongTruoc?: boolean
  dangSoan?: boolean
}
export type TalkMessage =
  | { ai: false; text: string }
  | { ai: true; error: string; cau?: string; answer?: undefined; trang?: PageContextRef | null; ketQua?: ActionOutcome; text?: string }
  | { ai: true; error?: undefined; cau?: string; answer: ChatAnswer; trang?: PageContextRef | null; ketQua?: ActionOutcome; text?: string }

export const KEEP = 30
export const keyOf = (user: string | null | undefined): string => `placetflow-tro-ly:${user || 'khach'}`

export function readTalk(storage: TalkStorage | null | undefined, user: string | null | undefined, sid: string | null | undefined): TalkMessage[] {
  try {
    const d = JSON.parse(storage?.getItem(keyOf(user)) ?? 'null')
    return d?.sid === (sid ?? '') && Array.isArray(d.tin) ? d.tin : []
  } catch { return [] }
}

// shortcut: the last talk stays in this browser after a sign-out until the next sign-in replaces it; clear it on sign-out if shared computers matter.
export function writeTalk(storage: TalkStorage | null | undefined, user: string | null | undefined, sid: string | null | undefined, tin: TalkMessage[]): void {
  try { storage?.setItem!(keyOf(user), JSON.stringify({ sid: sid ?? '', tin: tin.slice(-KEEP) })) } catch { /* blocked or full: the talk stays in memory */ }
}

// The launcher's distance from the right and bottom edges, kept so the whole button stays on screen.
export const clampSpot = ({ right, bottom }: { right: number; bottom: number }, w: number, h: number, size = 56, gap = 8): { right: number; bottom: number } => ({
  right: Math.round(Math.min(Math.max(gap, right), w - size - gap)),
  bottom: Math.round(Math.min(Math.max(gap, bottom), h - size - gap)),
})

export const GOI_Y_TRUYEN_THONG: string[] = [
  'Khách nào đang chờ tư vấn lâu nhất?',
  'Quy chế truyền thông quy định gì về ưu đãi?',
  'Các bước xử lý khi trả lời tự động bị chặn?',
]

const isChannelRoute = (route: string | null | undefined): boolean => {
  const r = String(route ?? '').trim().toLowerCase()
  return r === 'truyen-thong' || r === 'truyenthong' || r === 'viec-tu-van'
}

// The suggestion bubbles: route-aware on customer channel pages, skipping examples already asked in this talk.
export function suggestionsFor(
  examples: string[],
  tin: Array<{ ai: boolean; text?: string }>,
  n?: number,
  route?: string | null,
): string[]
export function suggestionsFor(
  examples: string[],
  tin: Array<{ ai: boolean; text?: string }>,
  route: string | null | undefined,
): string[]
export function suggestionsFor(
  examples: string[],
  tin: Array<{ ai: boolean; text?: string }>,
  nOrRoute: number | string | null = 3,
  route?: string | null,
): string[] {
  const n = typeof nOrRoute === 'number' ? nOrRoute : 3
  const activeRoute = typeof nOrRoute === 'string' ? nOrRoute : route
  const source = isChannelRoute(activeRoute) ? GOI_Y_TRUYEN_THONG : examples
  return source.filter((e) => !tin.some((m) => !m.ai && m.text === e)).slice(0, n)
}

// The previous turn for the server: the last answer in the talk (the whole question it answered, its text cut short, the question it asked back).
export function truocTu(tin: TalkMessage[]): string {
  const m = tin.at(-1)
  if (!m?.ai || !m.answer?.answer?.text || m.answer?.khongTruoc) return ''
  const t = { cau: (m.answer.hieuLa ?? m.cau ?? '').slice(0, 300), traLoi: m.answer.answer.text.slice(0, 600), ...(m.answer.hoiLai && { hoiLai: m.answer.hoiLai }) }
  return `&truoc=${encodeURIComponent(JSON.stringify(t))}`
}

// Latest draft created or edited in the current talk; cleared automatically when the user starts a fresh talk ("Trò chuyện mới").
export function banNhapHienTai(tin: TalkMessage[]): { key: string; values: Record<string, unknown>; cau?: string } | null {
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

export function nhapTu(tin: TalkMessage[]): string {
  const d = banNhapHienTai(tin)
  if (!d) return ''
  const json = JSON.stringify(d)
  return json.length <= 3200 ? `&nhap=${encodeURIComponent(json)}` : ''
}

// Flags the turn immediately following clicking "Soạn đề nghị" so descriptions without an amount still open the draft flow.
export const soanTu = (tin: TalkMessage[]): string => (tin.at(-1)?.ai && (tin.at(-1) as Extract<TalkMessage, { ai: true }>)?.answer?.dangSoan ? '&soan=1' : '')
