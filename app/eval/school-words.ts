// SPDX-License-Identifier: Apache-2.0
// The matcher of the wording guard (spec §4.8), shared by the test of the examples and scripts/wording-guard.mts.
import { readFileSync } from 'node:fs'
import type { PathOrFileDescriptor } from 'node:fs'

export const loadWords = (url: PathOrFileDescriptor): string[] => readFileSync(url, 'utf8').split('\n').map((l) => l.trim().normalize('NFC')).filter((l) => l && !l.startsWith('#'))

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Zero-width characters and the byte order mark are invisible on a screen. They can hide a word inside ("si\u200Bnh") or
// stand where a space is expected ("sinh\u200Bviên"), so the text is read both ways: with them as nothing, and as spaces.
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g

const oneLine = (s: string, fill = ''): string => s.normalize('NFC').replace(ZERO_WIDTH, fill).replace(/\s+/g, ' ')

// Whitespace collapses first: a paper wraps the organization's name on two lines, and it must still be recognized and removed.
export function findSchoolWords(text: string, words: string[], orgName = ''): string[] {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const name = oneLine(orgName).trim()
  const read = (fill: string): string[] => {
    const line = oneLine(text, fill)
    return (name ? line.split(name).join(' ') : line).match(pattern) ?? []
  }
  if (!/[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(text)) return read('')
  const first = read('')
  const seen = first.map((w) => w.toLowerCase())
  return [...first, ...read(' ').filter((w) => !seen.includes(w.toLowerCase()))]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

// What a reader sees of an HTML page: tags dropped (replaced by `sep`), basic and numeric entities decoded.
// Scripts and styles stay: the bundle is scanned as text too. Entities decode before the tags go, so "&lt;b&gt;" stays text.
export function htmlText(html: string, sep = ' '): string {
  const decode = (t: string): string => t
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
  return decode(html.replace(/<[^>]*>/g, sep))
}

// Every string of a JSON answer, keys included, decoded: an escape such as \n or \u00ea no longer hides a word.
// Text that is not JSON gives [].
export function jsonStrings(text: string): string[] {
  let value: unknown
  try { value = JSON.parse(text) } catch { return [] }
  const out: string[] = []
  const walk = (v: unknown): void => {
    if (typeof v === 'string') out.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); walk(x) }
  }
  walk(value)
  return out
}

export type EvidenceInput = {
  assets: Array<{ path: string; size: number }>
  paperText: string
  orgName: string
  scanned: number
  minScanned?: number
}

// Positive evidence that a scan read something: a green run must not come from a scan that read nothing.
// Returns the list of what is missing, empty when all is well.
export function missingEvidence({ assets, paperText, orgName, scanned, minScanned = 150_000 }: EvidenceInput): string[] {
  const missing: string[] = []
  if (assets.length < 3) missing.push(`at least 3 crawled assets (found ${assets.length})`)
  if (!assets.some((a) => a.path.endsWith('.js') && a.size >= 10_000)) missing.push('a crawled .js asset of at least 10 KB')
  if (!assets.some((a) => a.path.endsWith('.css'))) missing.push('a crawled .css asset')
  if (!orgName) missing.push('orgName in /config')
  else if (!oneLine(paperText).includes(oneLine(orgName))) missing.push('the organization name in the text of the paper')
  if (scanned < minScanned) missing.push(`a scanned size of at least ${minScanned} characters (got ${scanned})`)
  return missing
}
