// SPDX-License-Identifier: Apache-2.0
// The daily counts of the overview as rows a person can compare: whole weeks ending today, or single days over seven days.
import type { OverviewChart } from '../../../../server/insights/types.ts'

const short = (iso: string): string => iso.slice(5).split('-').reverse().join('/')

export function flowRows({ labels, series }: OverviewChart): { label: string; values: number[] }[] {
  const step = labels.length > 7 ? 7 : 1
  const rows: { label: string; values: number[] }[] = []
  // From today backwards; the oldest days that make no whole week are one shorter row.
  for (let end = labels.length; end > 0; end -= step) {
    const start = Math.max(0, end - step)
    rows.push({ label: end - start > 1 ? `${short(labels[start]!)}–${short(labels[end - 1]!)}` : short(labels[start]!), values: series.map((s) => s.values.slice(start, end).reduce((a, b) => a + b, 0)) })
  }
  return rows
}
