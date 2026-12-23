// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the confirmation card page (#/xac-nhan/:id): what the card's lines, its results and its expiry read as.
import type { WebCardCallResult, WebCardConfirmResponse, WebCardResponse, WebCardStoredLine } from '../../../../server/mcp/types.ts'
import type { ApiOptions } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import type { Tone } from '../../ui/status.ts'

export type CardPhase = 'loading' | 'ready' | 'doing' | 'done' | 'dropped' | 'gone' | 'failed'
export type CardResultLike = Pick<WebCardCallResult, 'method' | 'path' | 'status'> & { message?: string }
export type CardLike = Pick<Partial<WebCardResponse>, 'id' | 'kind' | 'title' | 'calls' | 'expiresAt'> & {
  lines?: Array<Pick<WebCardStoredLine, 'label' | 'before'> & { after?: string }>
}
export type CardState = {
  phase: CardPhase
  card: CardLike | null
  results: CardResultLike[]
  note: string
  error: string
}
export type CardApi = (path: string, opts?: ApiOptions) => Promise<unknown>

// What changes, line by line; before is '' when the card does not know the old value. Full values, never cut.
export function linesOf(card: Pick<CardLike, 'lines'> | null | undefined): { label: string; before: string; after: string }[] {
  return (card?.lines ?? []).map((l) => ({ label: l.label, before: String(l.before ?? ''), after: String(l.after ?? '') }))
}

export type ResultRow = { name: string; call: string; tone: Tone; text: string }
// One row per call, by what it changes: the card's title when there is one call, else its number. status null means the call never ran (an
// earlier one failed).
export function resultRows(results: CardResultLike[] | null | undefined, card?: Pick<CardLike, 'title'> | null): ResultRow[] {
  return (results ?? []).map((r, i, all) => {
    const row = { name: (all.length === 1 && card?.title) || `Thay đổi thứ ${i + 1}`, call: `${r.method} ${r.path}` }
    if (r.status == null) return { ...row, tone: 'neutral', text: 'Chưa làm' }
    if (r.status >= 200 && r.status < 300) return { ...row, tone: 'good', text: 'Đã xong' }
    return { ...row, tone: 'bad', text: r.message || `Không làm được (lỗi ${r.status})` }
  })
}

// The whole result in one sentence.
export function outcomeOf(rows: ResultRow[]): { tone: 'good' | 'wait' | 'error'; text: string } {
  const done = rows.filter((r) => r.tone === 'good').length, why = rows.find((r) => r.tone === 'bad')?.text
  if (done === rows.length) return { tone: 'good', text: rows.length > 1 ? `Đã xong cả ${done} thay đổi.` : 'Đã xong.' }
  return done ? { tone: 'wait', text: `Mới xong ${done} trong ${rows.length} thay đổi. ${why ?? ''}`.trim() } : { tone: 'error', text: `Chưa thay đổi được gì: ${why ?? 'lỗi không rõ'}` }
}

// "Hết hạn sau 12 phút" (rounded up), or that it has expired; now is in ms like expiresAt.
export function expiresText(expiresAt: number | null | undefined, now = Date.now()): string {
  const left = expiresAt! - now
  if (!(left > 0)) return 'Đã hết hạn'
  return `Hết hạn sau ${Math.ceil(left / 60000)} phút`
}

export const GONE = 'Không còn gì để xác nhận ở đây: đã dùng, đã hết hạn hoặc không phải của bạn. Hãy nhờ trợ lý chuẩn bị lại nếu còn cần.'
export const isExpired = (card: Pick<CardLike, 'expiresAt'> | null | undefined, now = Date.now()): boolean => expiresText(card?.expiresAt, now) === 'Đã hết hạn'

// The page's phase logic over a plain state object { phase, card, results, note, error }, so it runs without a DOM.
// loading → ready → doing → done | dropped; gone: no such card; failed: the load itself failed (Tải lại runs it again).
// live() lets the page drop a stale answer (route changed or page left).
export async function loadCard(s: CardState, callApi: CardApi, id: string, live: () => boolean = () => true): Promise<void> {
  Object.assign(s, { phase: 'loading', card: null, results: [], note: '', error: '' })
  try {
    const found = await callApi(`/the/${encodeURIComponent(id)}`) as CardLike
    if (!live()) return
    s.card = found
    s.phase = 'ready'
  } catch (e) {
    if (!live()) return
    if ((e as ApiError).status === 404) s.phase = 'gone'
    else Object.assign(s, { phase: 'failed', error: (e as Error).message || 'Không mở được trang này.' })
  }
}

// Ignored unless the card is ready, so a double click cannot send it twice. Unknown errors rethrow after going back to ready.
export async function confirmCard(s: CardState, callApi: CardApi, id: string): Promise<void> {
  if (s.phase !== 'ready') return
  s.phase = 'doing'
  try {
    s.results = (await callApi(`/the/${encodeURIComponent(id)}/xac-nhan`, { method: 'POST' }) as WebCardConfirmResponse).results
    s.phase = 'done'
  } catch (e) {
    if ((e as ApiError).status === 404) { s.note = ''; s.phase = 'gone'; return }
    if ((e as ApiError).status === 409) { s.note = (e as Error).message; s.phase = 'gone'; return }
    s.phase = 'ready' // unknown outcome: the card is single-use, so a second try cannot run twice
    throw e
  }
}

// Idempotent: a card already gone counts as dropped.
export async function dropCard(s: CardState, callApi: CardApi, id: string): Promise<void> {
  if (s.phase !== 'ready') return
  s.phase = 'doing'
  try {
    await callApi(`/the/${encodeURIComponent(id)}/bo`, { method: 'POST' })
    s.phase = 'dropped'
  } catch (e) {
    if ((e as ApiError).status === 404) { s.phase = 'dropped'; return }
    s.phase = 'ready'
    throw e
  }
}
