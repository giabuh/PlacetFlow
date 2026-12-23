// SPDX-License-Identifier: Apache-2.0
// Reading a process instance and its variables: plain functions, no I/O.
import { shownValue } from '../workflow/forms.ts'
import { keyOf } from '../workflow/system.ts'
import { levelUpOf } from './level-up.ts'
import type { FlowableVariable, FormProperty, RevisionChange } from './types.ts'

export const varsOf = (list: FlowableVariable[] | null | undefined): Record<string, unknown> => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))
export { keyOf }
// A nameless process is called by its key (forms.ts processName); an instance carries only its definition id.
export const instanceProcess = (h: { processDefinitionName?: string | null; processDefinitionId?: string | null } | null | undefined): string | null => h?.processDefinitionName || keyOf(h?.processDefinitionId)
export const hasApprover = (approvers: unknown, username: string): boolean => String(approvers ?? '').includes(`,${username},`)

// Supplement changes are stored raw (as entered); people read them like the details, field by field.
export const shownChanges = (props: FormProperty[], changes: unknown): RevisionChange[] => (Array.isArray(changes) ? changes as RevisionChange[] : []).map((c) => {
  const p = props.find((x) => x.id === c?.id)
  return p ? { ...c, before: shownValue(p, c.before), after: shownValue(p, c.after) } : c
})

export { isReview } from '../workflow/bpmn.ts'
export { parseTrail } from '../workflow/progress.ts'
// Shown when a later rule check moved an already-approved request to a higher level, or when its sender was the only approver of the open step.
export const escalationOf = (v: Record<string, unknown>, current: { id?: string } | null | undefined): string | null => {
  const up = levelUpOf(v, current)
  if (up?.to) return `Người gửi là người duyệt duy nhất của bước này nên ${up.name} duyệt thay`
  return current && v.approvers && v.lyDoChuyenCap ? v.lyDoChuyenCap as string : null
}
