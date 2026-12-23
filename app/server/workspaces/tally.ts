// SPDX-License-Identifier: Apache-2.0
// The figures over the cases a person may see. Shared with the previews and the mock, which invent cases of their own.
import type { RecordRow, RecordTally } from './types.ts'

export function tallyOf(rows: RecordRow[]): RecordTally {
  const tally: RecordTally = { all: rows.length, waiting: 0, open: 0, approved: 0, rejected: 0, cancelled: 0, withdrawn: 0 }
  for (const r of rows) {
    tally[r.outcome]++
    if (r.taskId) tally.waiting++
  }
  return tally
}
