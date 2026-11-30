// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure parts of the screening evaluation: reading a case and summing up results.
const DEFAULT_PROCESS = 'xac-nhan-sinh-vien'

// Cases written before the eval covered several processes stay byte-identical, so their result stays comparable.
export function normalizeCase(c) {
  if (c.process) return c
  const { studentId, docType, title, note, ...rest } = c
  return { ...rest, process: DEFAULT_PROCESS, initiator: studentId, values: { docType, title, note } }
}

// Budget and recent-request values depend on the stack's state, and a read-only eval cannot create them.
export function applyOverrides(looked, overrides) {
  if (!overrides) return looked
  const names = new Set(looked.map((v) => v.name))
  for (const name of Object.keys(overrides)) if (!names.has(name)) throw new Error(`lookupOverrides: no variable ${name}`)
  return looked.map((v) => (Object.hasOwn(overrides, v.name) ? { ...v, value: overrides[v.name] } : v))
}

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)
const mean = (rs) => Math.round((100 * rs.reduce((s, r) => s + r.seconds, 0)) / (rs.length || 1)) / 100

function groupsOf(rs) {
  const groups = {}
  for (const r of rs) {
    const g = (groups[r.group] ??= { total: 0, correct: 0 })
    g.total++
    if (r.ok) g.correct++
  }
  for (const g of Object.values(groups)) g.accuracy = pct(g.correct, g.total)
  return groups
}

// Only on cases the rule lets through: otherwise the AI cannot change the verdict.
function aiOf(rs) {
  const eligible = rs.filter((r) => r.expected !== 'khong-du-dieu-kien')
  const truePositives = eligible.filter((r) => r.expected === 'can-luu-y' && r.actual === 'can-luu-y').length
  const flagged = eligible.filter((r) => r.actual === 'can-luu-y').length
  const positives = eligible.filter((r) => r.expected === 'can-luu-y').length
  return { notedCases: eligible.length, precision: pct(truePositives, flagged), recall: pct(truePositives, positives), truePositives, flagged, positives }
}

// A correct label for the wrong reason would otherwise count as a success: compare the group the review names.
function groupMatchOf(rs) {
  const flagged = rs.filter((r) => r.nhom && r.actual === 'can-luu-y')
  const named = flagged.map((r) => /nhóm\s*(\d+)/i.exec(r.review)?.[1])
  return { flagged: flagged.length, matched: flagged.filter((r, i) => Number(named[i]) === r.nhom).length, unnamed: named.filter((n) => !n).length }
}

const domainOf = (rs) => ({
  cases: rs.length,
  verdictAccuracy: pct(rs.filter((r) => r.ok).length, rs.length),
  groups: groupsOf(rs),
  ai: aiOf(rs),
  groupMatch: groupMatchOf(rs),
  meanSeconds: mean(rs),
})

export function summarize(results, { date, model, aiErrors }) {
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
