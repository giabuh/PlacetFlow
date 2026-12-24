// SPDX-License-Identifier: Apache-2.0
// Columns that decide where a case goes, not whether it is right: the group that approves, and the account the sender's row was found by. The
// editor's preview of this page (web model/data-view.ts) leaves out the same.
export const routing = (l: { column?: string; from: string }, source: { cot_nhom_duyet?: string[] | null } | undefined, column: string): boolean =>
  (source?.cot_nhom_duyet ?? []).includes(column) || (l.from === 'initiator' && column === l.column)
