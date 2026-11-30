// SPDX-License-Identifier: Apache-2.0
// The axes of UiLineChart, apart from the screen so they can be tested.

// Whole-number marks for counts: 0 up to a round top at or above the peak, about four steps.
export function valueTicks(peak: number): number[] {
  if (!(peak > 0)) return [0, 1]
  const raw = Math.max(1, peak / 4)
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!
  const top = Math.ceil(peak / step) * step
  return Array.from({ length: top / step + 1 }, (_, i) => i * step)
}

// The days named under the plot: every day up to ten, else every k-th from the first, and always the last.
export function dayTicks(days: number): number[] {
  if (days <= 10) return Array.from({ length: days }, (_, d) => d)
  const k = Math.ceil(days / 7)
  const picked = Array.from({ length: Math.floor((days - 1) / k) + 1 }, (_, j) => j * k)
  // The last day replaces a mark too close to it, so two dates never overlap.
  if (days - 1 - picked.at(-1)! < k / 2) picked.pop()
  return [...picked, days - 1]
}
