// SPDX-License-Identifier: Apache-2.0
export type FieldShape = { id: string; type: string; name?: string }

export const mergeDraft = (current: Record<string, unknown>, filled: Record<string, unknown>): Record<string, unknown> => ({
  ...current,
  ...Object.fromEntries(Object.entries(filled).filter(([id]) => !String(current[id] ?? '').trim())),
})

// §7.7: on a new version of a process, what was typed stays where the item still exists with the same type.
export function keepValues(values: Record<string, unknown>, oldFields: FieldShape[], newFields: FieldShape[]): { values: Record<string, unknown>; dropped: (string | undefined)[] } {
  const kept: Record<string, unknown> = {}
  const dropped: (string | undefined)[] = []
  for (const f of oldFields) {
    if (values[f.id] === undefined || values[f.id] === '') continue
    if (newFields.some((n) => n.id === f.id && n.type === f.type)) kept[f.id] = values[f.id]
    else dropped.push(f.name)
  }
  return { values: kept, dropped }
}
