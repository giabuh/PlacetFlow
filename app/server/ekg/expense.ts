// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// An expense process is any process whose amount and charged unit are known (spec decision 6), from the field meanings or
// from its document's ledger (ledgerAmount/ledgerUnit, which also covers a unit that is a lookup output such as cb_don_vi).
// Works on a definition's data objects and on an instance's variables alike: data objects are process variables.
import { parseMeanings } from '../workflow/meanings.ts'
import { KEY, normalize } from './concepts.ts'
import { vnDate } from './dates.ts'

export function expenseConfig(objects) {
  const meanings = parseMeanings(objects?.fieldMeanings)
  const tagged = (meaning) => Object.keys(meanings).find((id) => meanings[id] === meaning) ?? null
  const amount = tagged('amount') ?? (objects?.ledgerAmount || null)
  const unit = tagged('unit') ?? (objects?.ledgerUnit || null)
  return amount && unit ? { amount, unit, category: tagged('category'), vendor: tagged('vendor') } : null
}

export function requestFacts({ pid, processKey, vars, startedAt }) {
  const cfg = expenseConfig(vars)
  if (!cfg) return null
  const amount = Number(vars[cfg.amount])
  const unit = String(vars[cfg.unit] ?? '').trim()
  if (!Number.isFinite(amount) || amount <= 0 || !unit) return null
  const submittedAt = vnDate(startedAt)
  // The vendor field holds a tax code; a name typed there is not a key (spec 2 matches names).
  const raw = cfg.vendor ? String(vars[cfg.vendor] ?? '').trim() : ''
  return {
    key: KEY.request(pid), label: String(vars.title ?? ''), amount, unit, year: Number(submittedAt.slice(0, 4)),
    submitter: String(vars.initiator ?? ''), process: processKey,
    category: cfg.category ? String(vars[cfg.category] ?? '').trim() || null : null,
    vendorTaxCode: /^[\d\s.-]+$/.test(raw) ? normalize('taxCode', raw) || null : null,
    submittedAt,
  }
}
