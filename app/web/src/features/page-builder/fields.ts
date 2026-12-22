// SPDX-License-Identifier: Apache-2.0
// The field list of a block, edited as a rule on top of the workflow's own list. A rule stores only what was changed, so a
// field added to the workflow later still appears.
import type { FlowField } from '../../../../server/studio/app.ts'
import type { FieldRule } from '../../../../server/studio/workspace.ts'

// follows: nothing about this field was changed on this page.
export type FieldRow = { id: string; name: string; label: string; required: boolean; hidden: boolean; follows: boolean }

const arrange = (all: string[], order: string[]) => [...order, ...all.filter((id) => !order.includes(id))]
const clean = ({ order, hide, labels }: FieldRule): FieldRule | undefined => {
  const rule = { ...(order?.length && { order }), ...(hide?.length && { hide }), ...(labels && Object.keys(labels).length && { labels }) }
  return Object.keys(rule).length ? rule : undefined
}

export function fieldRows(offered: FlowField[], rule: FieldRule = {}): FieldRow[] {
  const byId = new Map(offered.map((f) => [f.id, f]))
  return arrange([...byId.keys()], (rule.order ?? []).filter((id) => byId.has(id))).map((id) => {
    const f = byId.get(id)!
    const label = rule.labels?.[id] ?? ''
    const hidden = !!rule.hide?.includes(id)
    return { id, name: f.name, label, required: f.required, hidden, follows: !hidden && !label && !rule.order?.includes(id) }
  })
}
// to: the position the field ends at.
export function moveField(offered: FlowField[], rule: FieldRule | undefined, id: string, to: number): FieldRule | undefined {
  const all = offered.map((f) => f.id)
  const next = fieldRows(offered, rule).map((r) => r.id).filter((x) => x !== id)
  next.splice(to, 0, id)
  let pinned = 0
  while (arrange(all, next.slice(0, pinned)).some((x, i) => x !== next[i])) pinned++
  return clean({ ...rule, order: next.slice(0, pinned) })
}
export const hideField = (rule: FieldRule | undefined, id: string, hide: boolean) =>
  clean({ ...rule, hide: [...(rule?.hide ?? []).filter((x) => x !== id), ...(hide ? [id] : [])] })
export function relabelField(rule: FieldRule | undefined, id: string, label: string) {
  const { [id]: _, ...labels } = rule?.labels ?? {}
  return clean({ ...rule, labels: label.trim() ? { ...labels, [id]: label.trim() } : labels })
}
