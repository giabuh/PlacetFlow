// SPDX-License-Identifier: Apache-2.0
// Pure parts of the screening evaluation: reading a case and summing up results.
const DEFAULT_PROCESS = 'xac-nhan-sinh-vien'

export type NormalizedScreeningCase = {
  id: string
  group?: string
  process: string
  initiator: string
  values: Record<string, unknown> & { note?: string }
  expected: string
  nhom?: number
  fixture?: string
  fixtureAs?: string
  lookupOverrides?: Record<string, unknown>
}

export type LegacyScreeningCase = {
  id: string
  group?: string
  process?: undefined
  studentId: string
  docType?: string
  title?: string
  note?: string
  expected: string
  nhom?: number
  fixture?: string
  fixtureAs?: string
  lookupOverrides?: Record<string, unknown>
}

export type RawScreeningCase = NormalizedScreeningCase | LegacyScreeningCase

export type LookedVar = {
  name: string
  type: string
  value: unknown
}

export type ScreeningResultRow = {
  id: string
  group?: string
  process: string
  expected: string
  actual: string
  ok: boolean
  review: string
  seconds: number
  usedLlm: boolean
  nhom?: number
  values?: Record<string, unknown> & { note?: string }
  ruleOk?: unknown
}

export type ScreeningGroupSummary = {
  total: number
  correct: number
  accuracy?: number | null
}

// Cases written before the eval covered several processes stay byte-identical, so their result stays comparable.
export function normalizeCase(c: RawScreeningCase): NormalizedScreeningCase {
  if (c.process) return c
  const { studentId, docType, title, note, ...rest } = c as LegacyScreeningCase
  return { ...rest, process: DEFAULT_PROCESS, initiator: studentId, values: { docType, title, note } }
}

// Budget and recent-request values depend on the stack's state, and a read-only eval cannot create them.
export function applyOverrides<T extends LookedVar>(looked: T[], overrides?: Record<string, unknown>): T[] {
  if (!overrides) return looked
  const names = new Set(looked.map((v) => v.name))
  for (const name of Object.keys(overrides)) if (!names.has(name)) throw new Error(`lookupOverrides: no variable ${name}`)
  return looked.map((v) => (Object.hasOwn(overrides, v.name) ? { ...v, value: overrides[v.name] } : v))
}

const pct = (n: number, d: number): number | null => (d ? Math.round((1000 * n) / d) / 10 : null)
const mean = (rs: ScreeningResultRow[]): number => Math.round((100 * rs.reduce((s, r) => s + r.seconds, 0)) / (rs.length || 1)) / 100

function groupsOf(rs: ScreeningResultRow[]): Record<string, ScreeningGroupSummary> {
  const groups: Record<string, ScreeningGroupSummary> = {}
  for (const r of rs) {
    const g = (groups[r.group!] ??= { total: 0, correct: 0 })
    g.total++
    if (r.ok) g.correct++
  }
  for (const g of Object.values(groups)) g.accuracy = pct(g.correct, g.total)
  return groups
}

// Only on cases the rule lets through: otherwise the AI cannot change the verdict.
function aiOf(rs: ScreeningResultRow[]) {
  const eligible = rs.filter((r) => r.expected !== 'khong-du-dieu-kien')
  const truePositives = eligible.filter((r) => r.expected === 'can-luu-y' && r.actual === 'can-luu-y').length
  const flagged = eligible.filter((r) => r.actual === 'can-luu-y').length
  const positives = eligible.filter((r) => r.expected === 'can-luu-y').length
  return { notedCases: eligible.length, precision: pct(truePositives, flagged), recall: pct(truePositives, positives), truePositives, flagged, positives }
}

// A correct label for the wrong reason would otherwise count as a success: compare the group the review names.
function groupMatchOf(rs: ScreeningResultRow[]) {
  const flagged = rs.filter((r) => r.nhom && r.actual === 'can-luu-y')
  const named = flagged.map((r) => /nhóm\s*(\d+)/i.exec(r.review)?.[1])
  return { flagged: flagged.length, matched: flagged.filter((r, i) => Number(named[i]) === r.nhom).length, unnamed: named.filter((n) => !n).length }
}

const domainOf = (rs: ScreeningResultRow[]) => ({
  cases: rs.length,
  verdictAccuracy: pct(rs.filter((r) => r.ok).length, rs.length),
  groups: groupsOf(rs),
  ai: aiOf(rs),
  groupMatch: groupMatchOf(rs),
  meanSeconds: mean(rs),
})

export function summarize(results: ScreeningResultRow[], { date, model, aiErrors }: { date: string; model: string; aiErrors: number }) {
  const llm = results.filter((r) => r.usedLlm)
  const processes = [...new Set(results.map((r) => r.process))]
  return {
    date,
    model,
    cases: results.length,
    verdictAccuracy: pct(results.filter((r) => r.ok).length, results.length),
    groups: groupsOf(results),
    ai: aiOf(results),
    meanSeconds: mean(results),
    meanSecondsLlmCases: mean(llm),
    llmCases: llm.length,
    aiErrors,
    domains: Object.fromEntries(processes.map((p) => [p, domainOf(results.filter((r) => r.process === p))])),
    misses: results.filter((r) => !r.ok).map(({ id, group, process, expected, actual, values, review }) => ({ id, group, process, expected, actual, note: values?.note, review })),
  }
}
