// SPDX-License-Identifier: Apache-2.0
// Which "Tra theo" values can ever match a lookup source's key column. The sender always can; a start-form field only when its
// kind (and meaning) fits the key; an earlier lookup's column only when it is that same key column.
// Two identical files: app/server/canvas/lookup-key.ts and app/web/src/features/canvas/model/lookup-key.ts (the production image has
// no web/ folder and web does not import from server/); web/src/features/canvas/__tests__/lookup-key.test.ts asserts they are
// byte-identical. So this file imports nothing.

// shortcut: the source declares no meaning for its key column, so the known ones (don_vi = unit, mst = vendor) are matched by id; add pairs here as sources do.
export const KEY_MEANING = { don_vi: 'unit', mst: 'vendor' } as Record<string, string>
// Start-form field type → source column kind; any other type (file...) holds no key.
const KIND_OF_FIELD: Record<string, string> = { long: 'number', string: 'text', enum: 'text' }

type KeyColumnInput = { kieu?: string; thu_tu?: unknown; [key: string]: unknown }
type LookupKeyCol = { id: string; kieu?: string }
type FieldKeyInput = { type: string; meaning?: string }

// The key column of a source's `cot` map: thu_tu 1, else the first one. null when the source has no columns.
export function keyColumn<T extends KeyColumnInput>(cot: Record<string, T> | null | undefined): (T & { id: string }) | null {
  const cols = Object.entries(cot ?? {}).map(([id, c]) => ({ id, ...c }))
  return cols.find((c) => c.thu_tu === 1) ?? cols[0] ?? null
}

// A start field F can key a column K: same kind, and a field marked with a meaning only keys the column that meaning belongs to.
export function fieldFitsKey(field: FieldKeyInput, key: LookupKeyCol | null | undefined): boolean {
  if (!key || KIND_OF_FIELD[field.type] !== key.kieu) return false
  return !field.meaning || field.meaning === KEY_MEANING[key.id]
}

// A column C of an earlier lookup can key K only when it is the same column (same id and kind).
export const columnFitsKey = (col: LookupKeyCol, key: LookupKeyCol | null | undefined): boolean => !!key && col.id === key.id && col.kieu === key.kieu

// A field that keys a source must be required, or the source is asked for nothing. Not one that keys suppliers: who does not find theirs
// sends without it, the look-up says "not found", and the rules tell whoever approves.
export const mayStayEmpty = (column: string): boolean => KEY_MEANING[column] === 'vendor'
