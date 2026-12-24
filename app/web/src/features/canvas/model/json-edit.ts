// SPDX-License-Identifier: Apache-2.0
import type { CanvasFinding, CanvasGraph } from './types.ts'

export type Difference = { path: string; before: string; after: string }
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const printable = (v: unknown) => v === undefined ? '∅' : JSON.stringify(v)

// Walk validated graphs only. Show additions/removals as a unit and keep array
// order significant. Reordering object keys alone is not a workflow edit.
export function differences(before: CanvasGraph, after: CanvasGraph): Difference[] {
  const changes: Difference[] = []
  function visit(a: unknown, b: unknown, path: string) {
    if (a === b) return
    if (record(a) && record(b) && Array.isArray(a) === Array.isArray(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        visit(Object.hasOwn(a, key) ? a[key] : undefined, Object.hasOwn(b, key) ? b[key] : undefined,
          Array.isArray(a) ? path + '[' + key + ']' : path + '.' + key)
      }
    } else changes.push({ path, before: printable(a), after: printable(b) })
  }
  visit(before, after, 'graph')
  return changes
}

// Browsers name the place in their own words: "at position 12", "at line 2 column 3", or nothing when the text just stops.
function lineOf(text: string, said: string): number {
  const line = /line (\d+)/.exec(said), at = /position (\d+)/.exec(said)
  return line ? Number(line[1]) : text.slice(0, at ? Number(at[1]) : undefined).trimEnd().split('\n').length
}

export function parseCandidate(text: string): unknown {
  let value: unknown
  try { value = JSON.parse(text) } catch (error) {
    throw new Error(`Dòng ${lineOf(text, (error as Error).message)} viết sai JSON. Xem lại dấu phẩy, dấu ngoặc kép và dấu ngoặc ở dòng này và dòng ngay trên.`)
  }
  if (!record(value) || Array.isArray(value)) throw new Error('Dán đúng nội dung JSON lấy từ một bản nháp.')
  if (new TextEncoder().encode(JSON.stringify(value)).length > 512 * 1024 - 64) throw new Error('Bản nháp vượt giới hạn 512 KB.')
  return value
}

// Existing incomplete steps may remain in a draft. Do not allow a new error,
// including another occurrence of an existing diagnostic, through the JSON editor.
export function newErrors(before: CanvasFinding[], after: CanvasFinding[], original?: CanvasGraph, candidate?: CanvasGraph): CanvasFinding[] {
  const counts = new Map<string, number>()
  // A rename changes the human-readable error, but leaves its target intact.
  function keyOf(f: CanvasFinding, graph?: CanvasGraph) {
    const name = graph?.nodes.find((n) => n.id === f.node)?.name
    const message = name ? f.message.replaceAll('"' + name + '"', '"#' + f.node + '"') : f.message
    return JSON.stringify({ ...f, message }, Object.keys(f).sort())
  }
  for (const finding of before) {
    const key = keyOf(finding, original)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return after.filter((finding) => {
    if (finding.severity !== 'error') return false
    const key = keyOf(finding, candidate)
    const count = counts.get(key) ?? 0
    if (!count) return true
    counts.set(key, count - 1)
    return false
  })
}
