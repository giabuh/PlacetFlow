// SPDX-License-Identifier: Apache-2.0
// A column that decides where a case goes, not whether it is right: the group that approves. The page of whoever decides leaves it out, and so
// does the editor's preview of that page (web model/data-view.ts).
export const routing = (source: { cot_nhom_duyet?: string[] | null } | undefined, column: string): boolean => (source?.cot_nhom_duyet ?? []).includes(column)
