// SPDX-License-Identifier: Apache-2.0
// Words of asking the assistant about the organization's data, for the chat and the card of a source.
import type { HoiDapStepSummary } from '../../../../server/ekg/types.ts'

export const MAX = 500
const MIN = 3
export const TOO_FAST = 'Bạn hỏi hơi nhanh, hãy đợi một phút rồi hỏi tiếp.'

export const canAsk = (question: string, busy: boolean): boolean => !busy && question.trim().length >= MIN

// What the alert says for a failed call: the server's own sentence, else a generic one; a 429 has its fixed wording.
export const errorText = (e: unknown): string => ((e as { status?: number } | null)?.status === 429 ? TOO_FAST : (e as { body?: { message?: string } } | null)?.body?.message || 'Chưa trả lời được, hãy thử lại sau.')

// A thing with what it is before its name, said once: "Ngân sách Kho vận 2026", not "Ngân sách: Ngân sách Kho vận 2026". after: the word of the link,
// which may say the kind already ("Đề nghị liên quan").
const plain = (s: string): string => ` ${s.trim().toLowerCase()} `
export const nodeName = (kind = '', label = '', sep = ': ', after = ''): string => (plain(label).startsWith(plain(kind)) || plain(after).includes(plain(kind)) ? label : `${kind}${sep}${label}`)

// "(n kết quả)" after the label of a step.
export const stepText = (s: Pick<HoiDapStepSummary, 'label' | 'count'>): string => `${s.label} (${s.count} kết quả)`
