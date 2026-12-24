// SPDX-License-Identifier: Apache-2.0
// What a reviewer sees of a case's looked-up department data: each lookup the process declares, with the
// department and source it came from, plus the result of its screening rule. Read from the instance's variables
// (the lookup step wrote them as <name>_found and <name>_<column>); nothing is stored or computed here.
import { NS, byTag, fieldKindsOf, parseLookups } from '../workflow/bpmn.ts'
import { shownValue } from '../workflow/forms.ts'
import { routing } from './routing.ts'
import type { LinkedBlock, LookupSpec, OrgRoleRow, OrgUnitRow, RuleResult, SourceColumn, SourceRegistry, StaffStep } from './types.ts'

const GAP = '—'
const NUMBER = new Intl.NumberFormat('vi-VN')
const isTrue = (v: unknown): boolean => v === true || v === 'true'
const isFalse = (v: unknown): boolean => v === false || v === 'false'

// One registered column as the text a person reads. A value that is missing or unreadable is a gap, never a guess.
// A text column may register labels for the codes it holds (gia_tri, e.g. "dang-hoc" → "Đang học"); a code without
// a label is shown as stored.
function show(value: unknown, kind: string, labels: Record<string, unknown> | undefined): string {
  if (kind === 'boolean') return isTrue(value) ? 'Có' : isFalse(value) ? 'Không' : GAP
  if (kind === 'number') {
    if (typeof value === 'string' && !value.trim()) return GAP
    const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
    return Number.isFinite(n) ? NUMBER.format(n) : GAP
  }
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') return GAP
  if (!String(value).trim()) return GAP
  return codeLabel(value, labels)
}

// The label a registry column gives a code (cot.<column>.gia_tri), else the code as stored. Also names the units of the
// leader's quota block (overview.ts), so it and the review card read the same name.
export function codeLabel(value: unknown, labels: Record<string, unknown> | null | undefined): string {
  const label = labels && typeof labels === 'object' && Object.hasOwn(labels, String(value)) ? labels[String(value)] : null
  return typeof label === 'string' && label.trim() ? label : String(value)
}

// Columns in the order they were registered (thu_tu): the stored jsonb does not keep key order. A column without a
// usable thu_tu goes after the numbered ones, in its key order (Array.sort is stable).
const inOrder = (cot: Record<string, SourceColumn>): [string, SourceColumn][] =>
  Object.entries(cot).sort(([, a], [, b]) => (Number.isFinite(a?.thu_tu) ? a.thu_tu as number : Infinity) - (Number.isFinite(b?.thu_tu) ? b.thu_tu as number : Infinity) || 0)

// objects: the process's data objects (lookup_<n>_<name>); sources: api.nguon_du_lieu rows keyed by view.
// A lookup whose view is not registered is skipped; a lookup that found no row has no fields to show.
// deciding: for a person who decides, without what only finds the way (routing.ts).
export function linkedData(objects: Record<string, unknown> | null | undefined, vars: Record<string, unknown> | null | undefined, sources: SourceRegistry | null | undefined, canRead: (id: string) => boolean = () => true, deciding = false): LinkedBlock[] {
  return (parseLookups(objects ?? {}) as LookupSpec[]).flatMap((l) => {
    const source = Object.hasOwn(sources ?? {}, l.view) ? sources![l.view] : undefined
    if (!source?.cot) return []
    const found = isTrue(vars?.[`${l.name}_found`])
    const columns = inOrder(source.cot).filter(([column]) => canRead(`${l.name}_${column}`) && !(deciding && routing(l, source, column)))
    if (!columns.length) return []
    const fields = found
      ? columns.map(([column, { nhan, kieu, gia_tri }]) => ({ label: nhan, value: show(vars![`${l.name}_${column}`], kieu, gia_tri) }))
      : []
    return [{ name: l.name, source: source.nhan, department: source.phong_ban, found, fields }]
  })
}

// A copy of the source registry whose unit column (don_vi) and approval-group columns (cot_nhom_duyet) carry the names
// people read, from the org tables; an explicit gia_tri entry wins. Only for display: lookups and prompts keep the plain registry.
export function withOrgLabels(sources: SourceRegistry | null | undefined, units: OrgUnitRow[] | null | undefined, roles: OrgRoleRow[] | null | undefined): SourceRegistry {
  const names = <K extends string>(rows: (Record<K, string> & { ten: string })[] | null | undefined, code: K): Record<string, string> =>
    Object.fromEntries((rows ?? []).map((r) => [r[code], r.ten]))
  const unitNames = names(units, 'ma_dv'), roleNames = names(roles, 'ma')
  return Object.fromEntries(Object.entries(sources ?? {}).map(([view, src]) => {
    if (!src?.cot) return [view, src]
    const groups = Array.isArray(src.cot_nhom_duyet) ? src.cot_nhom_duyet : []
    const cot = Object.fromEntries(Object.entries(src.cot).map(([id, c]) => {
      const fill = id === 'don_vi' ? unitNames : groups.includes(id) ? roleNames : null
      return [id, fill ? { ...c, gia_tri: { ...fill, ...c.gia_tri } } : c]
    }))
    return [view, { ...src, cot }]
  }))
}

// The screening rule's verdict (screening.ts stores ruleReasons joined by "; "); null when no rule ran.
export function ruleOf(vars: Record<string, unknown> | null | undefined): RuleResult | null {
  if (vars?.ruleOk === undefined || vars.ruleOk === null) return null
  const reasons = typeof vars.ruleReasons === 'string' ? vars.ruleReasons.split('; ').map((r) => r.trim()).filter(Boolean) : []
  return { ok: isTrue(vars.ruleOk), reasons }
}

// What the staff steps that already ran entered (their <id>_by is set), for a reviewer's card, labelled by step (spec §7 #3b).
// Never printed on a document: documents describe the start form only.
export function staffData(doc: Document, vars: Record<string, unknown> | null | undefined): StaffStep[] {
  const kinds = fieldKindsOf(doc)
  return (byTag(doc, NS.bpmn, 'userTask') as Element[]).flatMap((t) => {
    const props = byTag(t, NS.flowable, 'formProperty') as Element[]
    const id = t.getAttribute('id')
    if (t.hasAttributeNS(NS.flowable, 'assignee') || props.some((p) => p.getAttribute('id') === 'decision') || !vars?.[`${id}_by`]) return []
    const fields = props.filter((p) => p.getAttribute('readable') !== 'false' && vars[p.getAttribute('id')!] !== undefined).map((p) => {
      const field = { type: kinds[p.getAttribute('id')!] ?? (p.getAttribute('type') || 'string'), enumValues: (byTag(p, NS.flowable, 'value') as Element[]).map((v) => ({ id: v.getAttribute('id') as string, name: v.getAttribute('name') as string })) }
      return { id: p.getAttribute('id'), name: p.getAttribute('name') || p.getAttribute('id'), value: shownValue(field, vars[p.getAttribute('id')!]) }
    })
    return [{ step: t.getAttribute('name') || id, fields }]
  })
}
