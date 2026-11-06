// SPDX-License-Identifier: Apache-2.0
// What the pack screen decides without a screen: which files are in, and how far the person has come.
import { ref } from 'vue'

// The screen's work outlives the screen for the whole visit, so leaving Settings and coming back loses nothing.
// Memory only, never storage: the result holds the first-time passwords. A sign-out reloads the page and clears it.
export const kept = { files: ref([]), preview: ref(null), result: ref(null), suggestion: ref(null), failure: ref(null), asking: ref(false), table: ref('units'), tab: ref('org'), picks: 0 }

export const REQUIRED_FILES = ['don-vi.csv', 'nhan-vien.csv']

// Picking again adds to the choice, and a file of the same name replaces the old one: fixing one CSV needs one pick.
export function mergeFiles(have, picked) {
  const byName = new Map(have.map((f) => [f.name.toLowerCase(), f]))
  for (const f of picked) byName.set(f.name.toLowerCase(), f)
  return [...byName.values()]
}

export const hasFile = (files, name) => files.some((f) => f.name.toLowerCase() === name)
export const missingFiles = (files) => REQUIRED_FILES.filter((n) => !hasFile(files, n))

// True when what the files describe is already in the system, so a process can be drawn on it: the head roles exist.
export const isInstalled = (preview, result) => Boolean(result?.ok) || Boolean(preview?.units?.length && preview.units.every((u) => u.status === 'update'))

// done / current / bad (errors to fix) / next, for the four steps of the screen.
export function stepStates({ files, preview, result, suggestion }) {
  const done = [missingFiles(files).length === 0, Boolean(preview?.ok), Boolean(result?.ok), Boolean(suggestion)]
  const current = done.indexOf(false)
  return done.map((d, i) => {
    if (d) return 'done'
    if (i !== current) return 'next'
    return (i === 1 && preview && !preview.ok) || (i === 2 && result && !result.ok) ? 'bad' : 'current'
  })
}
