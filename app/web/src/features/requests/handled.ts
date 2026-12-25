// SPDX-License-Identifier: Apache-2.0
// The list of what this person decided ("Đã xử lý"): which rows the system still works on, and how a newer answer joins the pages on screen.
import type { HandledRequestItem } from '../../../../server/requests/types.ts'
import { handledNow } from '../../ui/status.ts'
import { filterRows } from '../../ui/table.ts'
import { decisionLabel } from '../ekg/hop-den.ts'

export type HandledRow = Omit<HandledRequestItem, 'title' | 'issueError' | 'initiatorName' | 'amount' | 'paper' | 'withSender' | 'ahead'> & Partial<Pick<HandledRequestItem, 'initiatorName' | 'amount' | 'paper' | 'withSender' | 'ahead'>> & { title?: string; issueError?: string | null }
export type Handled = { rows: HandledRow[]; total: number; next: number | null }

const FRESH = 10 * 60_000
// The cases decided a moment ago that no person has yet, as one text that changes with them; '' when all have settled. An older one waits
// for something else, and asking again and again would not move it.
export const settling = (rows: Pick<HandledRow, 'processInstanceId' | 'waitingFor' | 'ending' | 'decidedAt'>[] = [], now = Date.now()): string =>
  rows.filter((r) => !r.ending && (!r.waitingFor || r.waitingFor === 'Đang xử lý tự động') && now - Date.parse(r.decidedAt ?? '') < FRESH).map((r) => r.processInstanceId).join()

// What this person can have decided, for the chips above the list (#/viec?xem=da-xu-ly&chon=<id>).
export const DECISIONS = ['duyet', 'tu-choi', 'bo-sung']
export const decided = (r: Pick<HandledRow, 'decision'>): string => (r.decision ? `Bạn đã chọn: ${decisionLabel(r.decision)}` : '')
// Not said again when it is what the badge says of the case.
const SAME: Record<string, string> = { duyet: 'Đã duyệt', 'tu-choi': 'Từ chối' }
export const decidedLine = (r: Pick<HandledRow, 'decision' | 'ending'>): string => (r.decision && r.ending === SAME[r.decision] ? '' : decided(r))
export const handledRows = (rows: HandledRow[], chosen: string, query: string): HandledRow[] =>
  filterRows(chosen ? rows.filter((r) => r.decision === chosen) : rows, query, (r) => [r.title, r.process, r.initiatorName, decided(r), handledNow(r)])

// The first page read again, before the older ones that were asked for.
export function newest(shown: Handled, first: Handled): Handled {
  const known = new Set(first.rows.map((r) => r.processInstanceId)), older = shown.rows.filter((r) => !known.has(r.processInstanceId))
  return shown.rows.length > first.rows.length && older.length ? { rows: [...first.rows, ...older], total: first.total, next: shown.next } : first
}
