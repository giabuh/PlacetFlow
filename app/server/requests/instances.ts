// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Reading a process instance and its variables: plain functions, no I/O.
import { shownValue } from '../workflow/forms.ts'
import { keyOf } from '../workflow/system.ts'

export const varsOf = (list) => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))
export { keyOf }
// A nameless process is called by its key (forms.js processName); an instance carries only its definition id.
export const instanceProcess = (h) => h?.processDefinitionName || keyOf(h?.processDefinitionId)
export const hasApprover = (approvers, username) => String(approvers ?? '').includes(`,${username},`)

// Supplement changes are stored raw (as entered); people read them like the details, field by field.
export const shownChanges = (props, changes) => (Array.isArray(changes) ? changes : []).map((c) => {
  const p = props.find((x) => x.id === c?.id)
  return p ? { ...c, before: shownValue(p, c.before), after: shownValue(p, c.after) } : c
})

// A review step is any user task whose form has a writable `decision` field (BPMN convention).
export const isReview = (form) => Array.isArray(form) && form.some((p) => p.id === 'decision' && p.writable)
export const parseTrail = (value) => { try { const t = JSON.parse(value || '[]'); return Array.isArray(t) ? t : [] } catch { return [] } }
// Shown when a later rule check moved an already-approved request to a higher level.
export const escalationOf = (v, current) => (current && v.approvers && v.lyDoChuyenCap ? v.lyDoChuyenCap : null)
