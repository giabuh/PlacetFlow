// SPDX-License-Identifier: Apache-2.0
// The matcher of the wording guard (spec §4.8), shared by the test of the examples and scripts/wording-guard.mjs.
import { readFileSync } from 'node:fs'

export const loadWords = (url) => readFileSync(url, 'utf8').split('\n').map((l) => l.trim().normalize('NFC')).filter((l) => l && !l.startsWith('#'))

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const oneLine = (s) => s.normalize('NFC').replace(/\s+/g, ' ')

// Whitespace collapses first: a paper wraps the organization's name on two lines, and it must still be recognized and removed.
export function findSchoolWords(text, words, orgName = '') {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const name = oneLine(orgName).trim()
  const rest = name ? oneLine(text).split(name).join(' ') : oneLine(text)
  return rest.match(pattern) ?? []
}
