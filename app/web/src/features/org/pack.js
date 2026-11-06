// SPDX-License-Identifier: Apache-2.0
// What the pack screen decides without a screen: which files are in, and how far the person has come.
import { ref, watch } from 'vue'
import { DRAW_CHANNEL } from '../../core/router.js'

// The screen's work outlives the screen: leaving Settings, another tab or a reload loses nothing (see keepInBrowser).
export const kept = { files: ref([]), preview: ref(null), result: ref(null), suggestion: ref(null), failure: ref(null), asking: ref(false), table: ref('units'), tab: ref('org'), picks: 0, drawing: ref({}) }

// How far each suggestion has come, by its name, and what its canvas says is left to do before the deploy.
// Never back, so a late message cannot undo a deploy; the same state again updates what is left.
export const DRAW_STATE = {
  opened: { rank: 1, tone: 'current', text: 'Đã mở khung vẽ, AI chưa vẽ xong' },
  drawn: { rank: 2, tone: 'wait', text: 'AI đã vẽ, chưa triển khai' },
  deployed: { rank: 3, tone: 'good', text: 'Đã triển khai' },
}
export function noteDrawing(drawing, { id, state, name, key, todo } = {}) {
  const entry = Object.values(drawing).find((d) => d.id === id)
  if (!entry || !DRAW_STATE[state] || DRAW_STATE[state].rank < DRAW_STATE[entry.state].rank) return false
  Object.assign(entry, { state }, name ? { name } : {}, key ? { key } : {}, Array.isArray(todo) ? { todo: todo.map(String).slice(0, 5) } : {})
  if (state === 'deployed') delete entry.todo
  return true
}
// Kept in the browser, per user, so another tab or a reload finds the work where it was left.
// Never the first-time passwords: they are shown once, in the tab that installed, and only ever held in its memory.
const SAVED = ['files', 'preview', 'result', 'suggestion', 'table', 'tab', 'drawing']
export const snapshot = () => JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, k === 'result' && kept.result.value ? { ...kept.result.value, accounts: [] } : kept[k].value])))
export function restore(text) {
  let data
  try { data = JSON.parse(text) } catch { return false }
  if (!data || typeof data !== 'object') return false
  for (const k of SAVED) {
    if (!(k in data)) continue
    // This tab's own passwords stay when another tab writes: theirs never carries any.
    kept[k].value = k === 'result' && data.result ? { ...data.result, accounts: kept.result.value?.accounts ?? [] } : data[k]
  }
  return true
}
let keptFor = null
// shortcut: the staff files stay in this browser after a sign-out, as the canvas drafts do; clear them on sign-out if shared computers matter.
export function keepInBrowser(storage, user) {
  if (keptFor || !storage || !user) return
  keptFor = user
  const key = `dxos-goi:${user}`
  let last = ''
  // What another tab wrote is applied, never written back: two tabs answering each other would undo the newer change.
  let applying = false
  const read = (text) => {
    if (!text || text === last) return
    applying = true
    try { if (!restore(text)) return } finally { applying = false }
    last = text
    if (Object.keys(kept.drawing.value).length) hearDrawing()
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

let channel = null
// Opened on the first drawing only, so a page that never draws (and a test) holds no channel.
export function hearDrawing() {
  if (channel || typeof BroadcastChannel !== 'function') return
  channel = new BroadcastChannel(DRAW_CHANNEL)
  channel.onmessage = (e) => noteDrawing(kept.drawing.value, e.data)
}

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
