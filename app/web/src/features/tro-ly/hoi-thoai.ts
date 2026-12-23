// SPDX-License-Identifier: Apache-2.0
// The assistant's talk, kept in the browser for one person until they sign out: a reload, another page or signing in again
// after an expired session finds it, and with it the question still being typed. It can hold what cases say, so signing out removes it, and so
// does somebody else signing in.

import type { DeNghiDraft, HanhDongCard, HoiDapChi, HoiDapCitation, HoiLai, KhaNangPayload, LuaChon, TroLyAnswer } from '../../../../server/tro-ly/types.ts'
import type { ActionOutcome } from './lam-giup.ts'
import type { PageContextRef } from './ngu-canh.ts'

export type TalkStorage = {
  getItem: (key: string) => string | null
  setItem?: (key: string, value: string) => void
}
type TalkStore = Required<TalkStorage> & Pick<Storage, 'length' | 'key' | 'removeItem'>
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
  | { ai: false; text: string; cau?: string; trang?: PageContextRef | null } // cau: the whole question when a short label is shown; trang: the page it was asked on
  | { ai: true; error: string; cau?: string; answer?: undefined; trang?: PageContextRef | null; ketQua?: ActionOutcome; text?: string }
  | { ai: true; error?: undefined; cau?: string; answer: ChatAnswer; trang?: PageContextRef | null; ketQua?: ActionOutcome; text?: string }

export const KEEP = 30
const PREFIX = 'placetflow-tro-ly:'
export const keyOf = (user: string | null | undefined): string => PREFIX + (user || 'khach')

const kept = (storage: TalkStorage | null | undefined, user: string | null | undefined): { tin?: unknown; go?: unknown } | null => {
  try { return JSON.parse(storage?.getItem(keyOf(user)) ?? 'null') } catch { return null }
}
export function readTalk(storage: TalkStorage | null | undefined, user: string | null | undefined): TalkMessage[] {
  const tin = kept(storage, user)?.tin
  return Array.isArray(tin) ? tin : []
}
export function readTyped(storage: TalkStorage | null | undefined, user: string | null | undefined): string {
  const go = kept(storage, user)?.go
  return typeof go === 'string' ? go : ''
}

// An answer may still arrive between the press on sign-out and the page leaving.
let signedOut = false
let forget = () => {}
export function writeTalk(storage: TalkStorage | null | undefined, user: string | null | undefined, tin: TalkMessage[], go = ''): void {
  if (signedOut) return
  try { storage?.setItem!(keyOf(user), JSON.stringify({ tin: tin.slice(-KEEP), ...(go && { go }) })) } catch { /* blocked or full: the talk stays in memory */ }
}

// The page opened for this person: talks others left here go.
export function openTalks(storage: TalkStore | null, user: string | null | undefined): void {
  signedOut = false
  forget = () => { try { storage?.removeItem(keyOf(user)) } catch { /* blocked: nothing was kept */ } }
  try {
    const keys = Array.from({ length: storage?.length ?? 0 }, (_, i) => storage!.key(i))
    for (const key of keys) if (key?.startsWith(PREFIX) && key !== keyOf(user)) storage!.removeItem(key)
  } catch { /* blocked: nothing was kept */ }
}
export function forgetTalk(): void {
  forget()
  signedOut = true
}

// The suggestions of a page not asked yet in this talk.
export const suggestionsFor = <S extends { nhan: string }>(list: S[], tin: Array<{ ai: boolean; text?: string }>): S[] => list.filter((s) => !tin.some((m) => !m.ai && m.text === s.nhan))

// The previous turn for the server: the last answer in the talk (the whole question it answered, its text cut short, the question it asked back).
export function truocTu(tin: TalkMessage[]): { truoc?: { cau: string; traLoi: string; hoiLai?: unknown } } {
  const m = tin.at(-1)
  if (!m?.ai || !m.answer?.answer?.text || m.answer?.khongTruoc) return {}
  return { truoc: { cau: (m.answer.hieuLa ?? m.cau ?? '').slice(0, 300), traLoi: m.answer.answer.text.slice(0, 600), ...(m.answer.hoiLai && { hoiLai: m.answer.hoiLai }) } }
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

export function nhapTu(tin: TalkMessage[]): { nhap?: { key: string; values: Record<string, unknown>; cau?: string } } {
  const d = banNhapHienTai(tin)
  return d && JSON.stringify(d).length <= 3200 ? { nhap: d } : {}
}

// Flags the turn immediately following clicking "Soạn đề nghị" so descriptions without an amount still open the draft flow.
export const soanTu = (tin: TalkMessage[]): { soan?: true } => (tin.at(-1)?.ai && (tin.at(-1) as Extract<TalkMessage, { ai: true }>)?.answer?.dangSoan ? { soan: true } : {})
