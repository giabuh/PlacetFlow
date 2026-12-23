// SPDX-License-Identifier: Apache-2.0
// What a sender entered in their own request, for themselves: the start form and what a supplement added, as the case holds it now.
// A field that a form only shows was not entered there. A field that a staff or review step also fills in may hold their words by now, so it is left out, like everything that is no form field.
import { DEVICE_KINDS } from '../canvas/shape.ts'
import type { FlowField } from '../studio/app.ts'
import type { Definition } from '../workspaces/definition.ts'
import { shownValue } from '../workflow/forms.ts'
import type { DescribedField } from '../workflow/types.ts'
import type { ResendForm } from './types.ts'

const deviceOf = (type: string) => DEVICE_KINDS.find((k) => k === type)
const entered = (fields: FlowField[]) => fields.filter((f) => !f.readOnly)
const filled = (vars: Record<string, unknown>) => (f: FlowField) => Object.hasOwn(vars, f.id) && ![undefined, null, ''].includes(vars[f.id] as string)

export function submittedFields(def: Definition, vars: Record<string, unknown>): DescribedField[] {
  const others = new Set(def.flow.steps.filter((s) => s.kind !== 'revise').flatMap((s) => entered(s.fields).map((f) => f.id)))
  const own = entered([...def.flow.start.fields, ...def.flow.steps.filter((s) => s.kind === 'revise').flatMap((s) => s.fields)])
  return [...new Map(own.map((f) => [f.id, f])).values()].filter((f) => !others.has(f.id) && !def.internal(f.id)).filter(filled(vars)).map((f) => {
    const device = deviceOf(f.type)
    return { id: f.id, name: f.name, value: shownValue({ type: f.type, enumValues: def.choices.get(f.id) }, vars[f.id]), ...(device && { device }) }
  })
}

// The same values as the start form takes them, to send a refused request again. A personal value is stored masked, a signature and a
// location belong to the day they were given: those are named, to be filled in again.
export function resendForm(definition: string, def: Definition, vars: Record<string, unknown>): ResendForm {
  const shown = new Set(submittedFields(def, vars).map((f) => f.id))
  const held = entered(def.flow.start.fields).filter(filled(vars))
  const again = held.filter((f) => !shown.has(f.id) || def.personal.has(f.id) || f.type === 'signature' || f.type === 'location')
  return { definition, again: again.map((f) => f.name),
    fields: held.map((f) => { const device = deviceOf(f.type); return { id: f.id, name: f.name, type: device || f.type === 'file' ? 'string' : f.type, ...(device && { device }) } }),
    values: Object.fromEntries(held.filter((f) => !again.includes(f)).map((f) => [f.id, String(vars[f.id])])) }
}
