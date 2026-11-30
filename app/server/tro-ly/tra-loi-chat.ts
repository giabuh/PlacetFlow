// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the chat bot posts for an answer of the assistant, and where (spec §6). Pure.
import { plain } from '../integrations/chat-notify.ts'

export const DA_NHAN_RIENG = '📩 Mình đã trả lời riêng cho bạn.'
export const CHUA_LIEN_KET = 'Tài khoản chat này chưa liên kết với tài khoản công ty, nên mình chưa trả lời được.'
export const DANG_TRA_CUU = '⏳ Đang tra cứu…'
export const LOI = 'Chưa trả lời được, hãy thử lại sau.'
const MAX_CITES = 5

// The answer keeps its line breaks; only "@" is defused (no @channel, @all or @person from data or the model).
const safe = (s) => String(s ?? '').replace(/@/g, '@​')

export function noiDung(out) {
  const cites = (out.citations ?? []).slice(0, MAX_CITES).map((c) => plain(`${c.kindLabel}: ${c.label}`, 120))
  return [safe(out.answer?.text), ...(cites.length ? [`_Căn cứ: ${cites.join(' · ')}_`] : [])].join('\n')
}

// kenh: 'rieng' (a direct message with the bot) or 'kenh' (a mention in a channel). In a channel, only an answer known to hold
// nothing private goes in the thread; anything else goes by direct message with a note in the thread.
export const choDang = (kenh, rieng) => (kenh === 'rieng' ? 'rieng' : rieng === false ? 'thread' : 'nhan-rieng')
