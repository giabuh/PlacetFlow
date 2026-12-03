// SPDX-License-Identifier: Apache-2.0
// Pure helpers for the operations board screen (#/van-hanh).
import type { AnalyzableProcess } from '../../../../server/insights/types.ts'

export function waitText(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || !Number.isFinite(hours)) return ''
  const h = Math.max(0, Math.floor(hours))
  return h >= 48 ? `chờ ${Math.floor(h / 24)} ngày` : `chờ ${h} giờ`
}

export function overdueDays(overdueHours = 72): number {
  return Math.max(1, Math.round((Number(overdueHours) || 72) / 24))
}

export function overdueText(overdueHours = 72): string {
  return `Quá ${overdueDays(overdueHours)} ngày`
}

export function pickProcessKey(processes: Pick<AnalyzableProcess, 'key'>[] | null | undefined, queryKey?: string): string {
  if (!Array.isArray(processes) || !processes.length) return ''
  return processes.some((p) => p.key === queryKey) ? queryKey! : processes[0].key
}
