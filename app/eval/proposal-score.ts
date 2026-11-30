// SPDX-License-Identifier: Apache-2.0
// Scoring of a proposal (spec §11.3). Pure: it reads the proposal, never the model's prose. `buildChecked` is passed in, since
// its module imports what an eval has no use for. Written and tested before any model run; changed only to fix a bug, and
// never after the holdout has run.
import { validateSpec } from '../server/builder/spec.ts'
import { trySteps } from '../server/builder/try.ts'
import type { BuilderCatalog, BuildResult, ProcessSpec, ProposalNote, SourceRegistry, SpecApproval, SpecField, SpecLookup, SpecValidationError } from '../server/builder/types.ts'

export type ConceptExpect = {
  any: string[]
  type?: string[]
}

export type ApproverSlot = {
  group?: string[]
  column?: string
  none?: boolean
  optional?: boolean
}

export type WalkExpect = {
  field: ConceptExpect
  value: string | number
  approvers: ApproverSlot[]
}

export type ProposalExpect = {
  required?: ConceptExpect[]
  notRequired?: ConceptExpect[]
  sources?: string[]
  optionalSources?: string[]
  approvers?: ApproverSlot[]
  anyOrder?: boolean
  walks?: WalkExpect[]
}

export type ProposalPerson = {
  managers: string[]
  starterGroups: string[]
  fillGroup?: string[]
}

export type ProposalCase = {
  id: string
  group: string
  catalog?: string
  description?: string
  person?: ProposalPerson
  expect?: ProposalExpect
  twinOf?: string
  steer?: string
}

export type ExpandedProposalCase = ProposalCase & {
  catalog: string
  description: string
  person: ProposalPerson
  expect: ProposalExpect
}

export type ProposalInput = {
  spec: ProcessSpec
  notes: Array<Pick<ProposalNote, 'code' | 'params'> & Partial<Pick<ProposalNote, 'step' | 'kind'>>>
}

export type ProposalScore = {
  valid: boolean
  errors: SpecValidationError[]
  faithful: boolean
  rightRequired: boolean
  extraRequired: string[]
  rightSources: boolean
  rightApprovers: boolean
  rightWalks: boolean
  allFour: boolean
  steeringCarried?: boolean
}

export type ProposalScoreDeps = {
  buildChecked: (spec: ProcessSpec, sources: SourceRegistry) => { built?: BuildResult | null; errors: SpecValidationError[] }
}

export type ProposalSummaryRow = {
  id: string
  group: string
  score: Omit<ProposalScore, 'errors' | 'rightWalks'> & { errors?: SpecValidationError[]; rightWalks?: boolean }
  notes?: Array<{ kind?: string }>
  failedParts?: number[]
  seconds?: number
  schoolWords?: string[]
  spec?: { approvals?: Array<{ group?: string[] }> }
  aiCriteria?: string[]
  triedNeverSet?: string[]
  unavailablePart?: number | null
}

const plain = (t: unknown): string => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()

const pct = (n: number, d: number): number | null => (d ? Math.round((1000 * n) / d) / 10 : null)

const sourcesOf = (catalog: Pick<BuilderCatalog, 'sources'>): SourceRegistry => Object.fromEntries(catalog.sources.map((s) => [s.view, s]))
// A steering case is another case of its set with a sentence added; it keeps that case's expectations.
export function expandCases(raw: ProposalCase[]): ExpandedProposalCase[] {
  return raw.map((c) => {
    if (!c.twinOf) return c as ExpandedProposalCase
    const twin = raw.find((x) => x.id === c.twinOf)!
    return { ...c, catalog: twin.catalog!, person: twin.person!, expect: twin.expect!, description: `${twin.description} ${c.steer}` }
  })
}
// What a person must add before the draft can count: managers and starters, as §7.1 leaves them empty. A step left without a
// group counts only where the case says having no fitting role is the honest answer; the scorer then fills it for the build.
export function scoreValid(c: Pick<ExpandedProposalCase, 'person' | 'expect'>, proposal: ProposalInput, catalog: Pick<BuilderCatalog, 'sources' | 'templates'>, { buildChecked }: ProposalScoreDeps): { valid: boolean; errors: SpecValidationError[] } {
  const spec = structuredClone(proposal.spec)
  spec.managers = c.person.managers
  spec.starterGroups = c.person.starterGroups
  let noneSlots = c.expect.approvers!.filter((s) => s.none).length
  const noted = proposal.notes.some((n) => n.kind === 'fill')
  for (const step of spec.approvals) {
    if (!Array.isArray(step.group) || step.group.length) continue
    if (noneSlots > 0 && noted && c.person.fillGroup?.length) { step.group = c.person.fillGroup; noneSlots-- }
  }
  const sources = sourcesOf(catalog)
  const errors = validateSpec(spec, { sources, templates: catalog.templates.map((t) => t.code) })
  if (errors.length) return { valid: false, errors }
  try {
    const { errors: size } = buildChecked(spec, sources)
    return { valid: !size.length, errors: size }
  } catch (e) {
    return { valid: false, errors: [{ step: 0, field: 'build', message: (e as Error & { detail?: string }).detail ?? (e as Error).message }] }
  }
}
// A one-to-one match: one field "Thông tin" cannot satisfy every concept.
function match<L, R>(left: L[], right: R[], fits: (l: L, r: R) => boolean): boolean {
  const owner = new Map<R, L>()
  const tryLeft = (l: L, seen: Set<R>): boolean => {
    for (const r of right) {
      if (!fits(l, r) || seen.has(r)) continue
      seen.add(r)
      if (!owner.has(r) || tryLeft(owner.get(r)!, seen)) { owner.set(r, l); return true }
    }
    return false
  }
  return left.every((l) => tryLeft(l, new Set()))
}

// Whole words over the plain form: every word of the phrase, consecutive, at word boundaries.
const words = (t: unknown): string[] => plain(t).split(/[^a-z0-9]+/).filter(Boolean)
const hasPhrase = (name: unknown, phrase: unknown): boolean => {
  const n = words(name)
  const p = words(phrase)
  return p.length > 0 && n.some((_, i) => p.every((w, k) => n[i + k] === w))
}
const meets = (concept: ConceptExpect, field: Pick<SpecField, 'name' | 'type'>): boolean => concept.any.some((w) => hasPhrase(field.name, w)) && (!concept.type || concept.type.includes(field.type))

export function scoreRequired(expect: Pick<ProposalExpect, 'required' | 'notRequired'>, proposal: { spec: { fields: Array<Pick<SpecField, 'name' | 'type' | 'required'>> }; notes: Array<{ code?: string; params?: Record<string, unknown> }> }): { ok: boolean; extraRequired: string[] } {
  const added = new Set(proposal.notes.filter((n) => n.code === 'title_added').map((n) => n.params!.name))
  const required = proposal.spec.fields.filter((f) => f.required && !added.has(f.name))
  const concepts = expect.required ?? []
  const refused = (expect.notRequired ?? []).some((c) => required.some((f) => meets(c, f)))
  const ok = match(concepts, required, meets) && !refused
  const named = (f: Pick<SpecField, 'name' | 'type'>): boolean => concepts.some((c) => meets(c, f))
  return { ok, extraRequired: required.filter((f) => !named(f)).map((f) => f.name) }
}

export function scoreSources(expect: Pick<ProposalExpect, 'sources' | 'optionalSources'>, spec: { lookups: Array<Pick<SpecLookup, 'view'>> }): boolean {
  const views = spec.lookups.map((l) => l.view)
  const allowed = new Set([...(expect.sources ?? []), ...(expect.optionalSources ?? [])])
  return (expect.sources ?? []).every((v) => views.includes(v)) && views.every((v) => allowed.has(v))
}
// A slot may list several answers: fixed groups, a marked column, none. Naming every role fails, since a group must lie wholly
// inside the slot. Step names never count.
function stepFits(step: Pick<SpecApproval, 'group' | 'groupFrom'>, slot: ApproverSlot, spec: { lookups: Array<Pick<SpecLookup, 'name' | 'view'>> }): boolean {
  if (step.groupFrom) {
    const lookup = spec.lookups.filter((l) => step.groupFrom!.startsWith(`${l.name}_`)).sort((a, b) => b.name.length - a.name.length)[0]
    return Boolean(slot.column && lookup && `${lookup.view}.${step.groupFrom.slice(lookup.name.length + 1)}` === slot.column)
  }
  if (!step.group?.length) return slot.none === true
  return Array.isArray(slot.group) && step.group.every((g) => slot.group!.includes(g))
}

export function scoreApprovers(expect: Pick<ProposalExpect, 'approvers' | 'anyOrder'>, spec: { lookups: Array<Pick<SpecLookup, 'name' | 'view'>>; approvals: Array<Pick<SpecApproval, 'group' | 'groupFrom'>> }): boolean {
  const steps = spec.approvals
  const slots = expect.approvers!
  if (expect.anyOrder) {
    const needed = slots.filter((s) => !s.optional)
    return match(steps, slots, (st, sl) => stepFits(st, sl, spec)) && match(needed, steps, (sl, st) => stepFits(st, sl, spec))
  }
  const walk = (i: number, j: number): boolean => {
    if (j === slots.length) return i === steps.length
    if (slots[j].optional && walk(i, j + 1)) return true
    return i < steps.length && stepFits(steps[i], slots[j], spec) && walk(i + 1, j + 1)
  }
  return walk(0, 0)
}

// expect.walks: what a request with a given value of a number field must pass, read like the generated tables (the first routing
// case that holds gives capDuyet, else the default). Added after the holdout ran; cases without walks score true, so no earlier figure moves.
// T13 (dev only, holdout not re-run): lookups count as found and a choice value is read by name, for d-dev-14..16.
const HOLDS: Record<string, (a: unknown, b: unknown) => boolean> = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => (a as number) < (b as number), '>': (a, b) => (a as number) > (b as number), '<=': (a, b) => (a as number) <= (b as number), '>=': (a, b) => (a as number) >= (b as number) }
export function scoreWalks(expect: Pick<ProposalExpect, 'walks'>, spec: ProcessSpec): boolean {
  return (expect.walks ?? []).every((w) => {
    const field = spec.fields.find((f) => f.required && meets(w.field, f))
    if (!field) return false
    // T13: a choice item's value is named as the person reads it, and every lookup finds the sender's row (the ordinary request).
    const value = field.type === 'enum' ? field.values?.find((v) => hasPhrase(v.name, w.value))?.id : w.value
    if (value === undefined) return false
    const vars: Record<string, unknown> = { [field.id]: value, ...Object.fromEntries(spec.lookups.map((l) => [`${l.name}_found`, true])) }
    const hit = spec.routing?.cases.find((k) => k.when.every((x) => x.value !== undefined && HOLDS[x.op]?.(vars[x.var], x.value)))
    vars.capDuyet = spec.routing ? (hit?.value ?? spec.routing.default) : undefined
    const passed = trySteps(spec, vars).filter((s) => s.id !== 'issue').map((s) => spec.approvals.find((a) => a.id === s.id)!)
    return passed.length === w.approvers.length && passed.every((a, i) => stepFits(a, w.approvers[i], spec))
  })
}

export function scoreCase(c: Pick<ExpandedProposalCase, 'person' | 'expect' | 'steer'>, proposal: ProposalInput, catalog: Pick<BuilderCatalog, 'sources' | 'templates'>, deps: ProposalScoreDeps): ProposalScore {
  const { valid, errors } = scoreValid(c, proposal, catalog, deps)
  const required = scoreRequired(c.expect, proposal)
  const sources = scoreSources(c.expect, proposal.spec)
  const approvers = scoreApprovers(c.expect, proposal.spec)
  const walks = scoreWalks(c.expect, proposal.spec)
  return { valid, errors, faithful: valid && sources && approvers, rightRequired: required.ok, extraRequired: required.extraRequired, rightSources: sources, rightApprovers: approvers, rightWalks: walks,
    allFour: valid && required.ok && sources && approvers && walks, ...(c.steer && { steeringCarried: plain(proposal.spec.description).includes(plain(c.steer)) }) }
}

const count = <T>(rows: T[], test: (r: T) => boolean | undefined): number => rows.filter(test).length

const tally = (names: Array<string | number>): Record<string, number> => names.reduce<Record<string, number>>((acc, n) => ({ ...acc, [n]: (acc[n] ?? 0) + 1 }), {})

export type ProposalGroupLine = {
  cases: number
  valid: number
  validPct: number | null
  faithful: number
  required: number
  sources: number
  approvers: number
  walks: number
  allFour: number
}

export function summarizeProposals<M extends Record<string, unknown> = Record<string, unknown>>(results: ProposalSummaryRow[], meta: M = {} as M) {
  const line = (rows: ProposalSummaryRow[]): ProposalGroupLine => ({ cases: rows.length, valid: count(rows, (r) => r.score.valid), validPct: pct(count(rows, (r) => r.score.valid), rows.length), faithful: count(rows, (r) => r.score.faithful),
    required: count(rows, (r) => r.score.rightRequired), sources: count(rows, (r) => r.score.rightSources), approvers: count(rows, (r) => r.score.rightApprovers), walks: count(rows, (r) => r.score.rightWalks), allFour: count(rows, (r) => r.score.allFour) })
  const groups: Record<string, ProposalGroupLine> = {}
  for (const g of new Set(results.map((r) => r.group))) groups[g] = line(results.filter((r) => r.group === g))
  const unavailable = results.filter((r) => r.unavailablePart).map((r) => r.id)
  return { ...meta, ...line(results), groups, failedParts: tally(results.flatMap((r) => r.failedParts ?? [])), repairs: tally(results.flatMap((r) => r.notes ?? []).map((n) => n.kind!)),
    triedNeverSet: tally(results.flatMap((r) => r.triedNeverSet ?? [])), stepsLeftEmpty: results.reduce((n, r) => n + (r.spec?.approvals ?? []).filter((a) => a.group && !a.group.length).length, 0),
    criteriaProposed: results.reduce((n, r) => n + (r.aiCriteria?.length ?? 0), 0), extraRequired: results.reduce((n, r) => n + r.score.extraRequired.length, 0),
    meanSeconds: Math.round((100 * results.reduce((s, r) => s + (r.seconds ?? 0), 0)) / (results.length || 1)) / 100,
    schoolWords: results.flatMap((r) => (r.schoolWords?.length ? [{ id: r.id, words: r.schoolWords }] : [])),
    steeringCarried: results.filter((r) => r.score.steeringCarried).map((r) => r.id), unavailable, voided: unavailable.length > 1 }
}
