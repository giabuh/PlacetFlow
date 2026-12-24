// SPDX-License-Identifier: Apache-2.0
// What was typed into a register and not saved yet, so closing a sheet, pressing Esc or leaving the page loses nothing. By place: a new
// register, a sheet being imported, a new row, one cell. requests/keep-forms.ts carries it over a reload and drops it at sign-out.
import { reactive } from 'vue'
import type { Pasted } from '../../../../server/registers/model.ts'

// One column of a new register. at: its place in the pasted sheet, null for one that was only named.
export type NewColumn = { at: number | null; name: string; type: 'text' | 'number' | 'date' | 'team' | 'status' | 'lifecycle'; required: boolean; take: boolean }
export type Kept = {
  text?: string // as pasted
  pasted?: Pasted // read, with the cells corrected since
  columns?: (number | null)[]
  watch?: Record<number, number[]> // by row: the cells that were wrong, which stay open while they are corrected
  create?: { name: string; parent: string | null; code: number | null; columns: NewColumn[] }
  cells?: string[] // a new row, in the order of headers()
  value?: string // one cell
}
export const kept = reactive(new Map<string, Kept>())
export const NEW = 'moi'
export const importOf = (book: string) => 'nhap:' + book
export const rowOf = (book: string) => 'dong:' + book
export const cellOf = (row: string, column: number) => 'o:' + row + ':' + column
