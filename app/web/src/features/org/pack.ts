// SPDX-License-Identifier: Apache-2.0
// What the pack screen decides without a screen: which files are in, and how far the person has come.
import { ref, watch, type Ref } from 'vue'
import type { GoiDeXuatResponse, GoiInstallResponse, GoiPreviewResponse, PackFile } from '../../../../server/goi/types.ts'
import type { PackCard } from './drafts.ts'

export type PackFailure = { step: number; message: string }
export type PackStepState = 'done' | 'current' | 'bad' | 'next'
export type PackStorage = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => unknown }
export type PreviewLike = { ok?: boolean; units?: Array<{ status: string }> } | null | undefined
export type ResultLike = { ok?: boolean } | null | undefined

// The screen's work outlives the screen: leaving Settings, another tab or a reload loses nothing (see keepInBrowser).
export const kept = {
  files: ref<PackFile[]>([]), preview: ref<GoiPreviewResponse | null>(null), result: ref<GoiInstallResponse | null>(null),
  suggestion: ref<GoiDeXuatResponse | null>(null), failure: ref<PackFailure | null>(null), asking: ref(false),
  table: ref('units'), tab: ref('org'), picks: 0, at: ref(0), cards: ref<PackCard[]>([])
}

// Kept in the browser, per user, so another tab or a reload finds the work where it was left.
// Never the first-time passwords: they are shown once, in the tab that installed, and only ever held in its memory.
const SAVED = ['files', 'preview', 'result', 'suggestion', 'table', 'tab', 'at', 'cards'] as const
export const snapshot = (): string => JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, k === 'result' && kept.result.value ? { ...kept.result.value, accounts: [] } : kept[k].value])))
export function restore(text: string): boolean {
  let data: Record<string, unknown>
  try { data = JSON.parse(text) } catch { return false }
  if (!data || typeof data !== 'object') return false
  for (const k of SAVED) {
    if (!(k in data)) continue
    // This tab's own passwords stay when another tab writes: theirs never carries any.
    (kept[k] as Ref<unknown>).value = k === 'result' && data.result ? { ...(data.result as GoiInstallResponse), accounts: kept.result.value?.accounts ?? [] } : data[k]
  }
  return true
}
let keptFor: string | null = null
// shortcut: the staff files stay in this browser after a sign-out, as the canvas drafts do; clear them on sign-out if shared computers matter.
export function keepInBrowser(storage: PackStorage | null | undefined, user: string | null | undefined): void {
  if (keptFor || !storage || !user) return
  keptFor = user
  const key = `placetflow-goi:${user}`
  let last = ''
  // What another tab wrote is applied, never written back: two tabs answering each other would undo the newer change.
  let applying = false
  const read = (text: string | null) => {
    if (!text || text === last) return
    applying = true
    try { if (!restore(text)) return } finally { applying = false }
    last = text
  }
  try { read(storage.getItem(key)) } catch { /* a blocked storage keeps the work in memory only */ }
  watch(SAVED.map((k) => kept[k]), () => {
    if (applying) return
    const text = snapshot()
    if (text === last) return
    last = text
    try { storage.setItem(key, text) } catch { /* too big or blocked: memory still has it */ }
  }, { deep: true, flush: 'sync' })
  globalThis.addEventListener?.('storage', (e) => { if (e.key === key) read(e.newValue) })
}

export const REQUIRED_FILES = ['don-vi.csv', 'nhan-vien.csv']

// Picking again adds to the choice, and a file of the same name replaces the old one: fixing one CSV needs one pick.
export function mergeFiles(have: PackFile[], picked: PackFile[]): PackFile[] {
  const byName = new Map(have.map((f) => [f.name.toLowerCase(), f]))
  for (const f of picked) byName.set(f.name.toLowerCase(), f)
  return [...byName.values()]
}

export const hasFile = (files: PackFile[], name: string): boolean => files.some((f) => f.name.toLowerCase() === name)
export const missingFiles = (files: PackFile[]): string[] => REQUIRED_FILES.filter((n) => !hasFile(files, n))

// True when what the files describe is already in the system, so a process can be drawn on it: the head roles exist.
export const isInstalled = (preview: PreviewLike, result: ResultLike): boolean => Boolean(result?.ok) || Boolean(preview?.units?.length && preview.units.every((u) => u.status === 'update'))

// The furthest step the person may open: the check needs both required files, and the AI draws on the groups the pack
// will create, so step 3 opens on a clean check and nothing is installed before step 4.
export const reach = ({ files, preview, result }: { files: PackFile[]; preview?: PreviewLike; result?: ResultLike }): number => (missingFiles(files).length ? 0 : !preview?.ok ? 1 : 3)

// done / current / bad (errors to fix) / next, for the four steps; `at` is the step on screen.
export function stepStates({ at = 0, files, preview, result, suggestion }: { at?: number; files: PackFile[]; preview?: PreviewLike; result?: ResultLike; suggestion?: unknown }): PackStepState[] {
  const done = [!missingFiles(files).length, Boolean(preview?.ok), Boolean(suggestion), isInstalled(preview, result)]
  return done.map((d, i) => {
    if (i === at) return (i === 1 && preview && !preview.ok) || (i === 3 && result && !result.ok) ? 'bad' : 'current'
    return d && i <= reach({ files, preview, result }) ? 'done' : 'next'
  })
}
