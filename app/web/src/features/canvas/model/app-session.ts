// SPDX-License-Identifier: Apache-2.0
// The open graph as an application on the server: its draft, publication and releases. The Canvas's store stays the only copy of
// what is being edited; this remembers which revision it came from and what was last saved.
import { computed, shallowRef, ref, type ComputedRef } from 'vue'
import type { RunFn } from '../../../core/run.ts'
import { asApp, compareDrafts, slugOf, type AppAction, type AppClient, type AppHistory, type AppReport, type AppRow, type AppScope } from './app-release.ts'
import { sameDraft } from './graph-equal.ts'
import type { GraphState } from './graph-state.ts'
import type { CanvasGraph } from './types.ts'

type Stale = { row: AppRow; graph: CanvasGraph; changes: string[] }
type Deps = {
  client: AppClient
  graph: ComputedRef<CanvasGraph>
  store: Pick<GraphState, 'adopt' | 'swap'>
  run: RunFn
  attached: (row: AppRow) => void // the draft on the server now holds the graph
  released: (text: string) => Promise<unknown> | void
}

export function useAppSession({ client, graph, store, run, attached, released }: Deps) {
  const row = shallowRef<AppRow | null>(null)
  const saved = shallowRef<CanvasGraph | null>(null)
  const meta = shallowRef<{ slug: string; version: string } | null>(null) // chosen before the first save
  const report = shallowRef<AppReport | null>(null)
  const history = shallowRef<AppHistory | null>(null)
  const historyOpen = ref(false)
  const stale = shallowRef<Stale | null>(null)
  const error = ref('') // beside the toolbar
  const dialogError = ref('') // inside the open dialog
  const dirty = computed(() => !row.value || !saved.value || !sameDraft(graph.value, saved.value))
  const pack = computed(() => row.value ?? meta.value ?? { slug: slugOf(graph.value.process.name), version: '1.0.0' })

  function hold(next: AppRow | null, copy: CanvasGraph | null) {
    row.value = next
    saved.value = copy
    meta.value = report.value = history.value = stale.value = null
    historyOpen.value = false
    error.value = dialogError.value = ''
  }
  const readHistory = async () => { history.value = await client.history(row.value!) }
  async function load(id: string): Promise<CanvasGraph> {
    const found = await client.open(id)
    hold(found.row, found.graph)
    // Only to know of an interrupted publication; opening the list asks again and says what is wrong.
    readHistory().catch(() => {})
    return found.graph
  }

  // A 409 has three causes: a publication still open, a draft saved elsewhere, or a deployment nobody could verify. A server that
  // failed or never answered may have left a publication half done too.
  async function fail(e: unknown, shown: typeof error) {
    const { status, message } = e as { status?: number; message?: string }
    if ((!status || status === 409 || status >= 500) && row.value) {
      try {
        await readHistory()
        if (history.value!.pending) {
          report.value = null
          dialogError.value = message ?? ''
          historyOpen.value = true
          return
        }
        const server = await client.open(row.value.id)
        if (server.row.revision !== row.value.revision) {
          report.value = null
          historyOpen.value = false
          stale.value = { ...server, changes: compareDrafts(server.graph, graph.value) }
          return
        }
      } catch { /* The first message says what was refused. */ }
    }
    shown.value = message || 'Lỗi không rõ'
  }
  async function push() {
    const sent = graph.value
    const next = await client.save(row.value, sent, meta.value)
    row.value = next
    saved.value = asApp(sent, next.id)
    // Edits made while the request was on its way stay; only the key is taken over.
    const now = asApp(graph.value, next.id)
    if (now !== graph.value) store.adopt(now)
    attached(next)
  }
  const save = () => run('Đang lưu…', async () => {
    error.value = ''
    try { await push() } catch (e) { await fail(e, error) }
  })
  const openHistory = () => run('Đang mở…', async () => {
    error.value = dialogError.value = ''
    try { await readHistory(); historyOpen.value = true } catch (e) { await fail(e, error) }
  })
  const review = () => run('Đang kiểm tra…', async () => {
    error.value = dialogError.value = ''
    if (history.value?.pending) { historyOpen.value = true; return }
    try {
      // The release takes the revision's number, so one already published needs a new one.
      if (dirty.value || row.value!.active === row.value!.revision) await push()
      report.value = await client.review(row.value!, graph.value, 'auto')
    } catch (e) { await fail(e, error) }
  })
  let asked = 0
  const setScope = (scope: AppScope) => run('Đang kiểm tra…', async () => {
    dialogError.value = ''
    const seq = ++asked
    try {
      const answer = await client.review(row.value!, graph.value, scope)
      // The dialog may have been closed, or another scope chosen, while this was on its way.
      if (seq === asked && report.value) report.value = answer
    } catch (e) { if (seq === asked) await fail(e, dialogError) }
  })
  const publish = () => run('Đang xuất bản…', async () => {
    dialogError.value = ''
    const { scope } = report.value!
    try {
      const { active } = await client.publish(row.value!, scope)
      row.value = { ...row.value!, active }
      report.value = null
      await readHistory().catch(() => {})
      await released(`Bản ${active} đang được dùng.`)
    } catch (e) { await fail(e, dialogError) }
  })
  const change = (action: AppAction, target?: number) => run('Đang cập nhật…', async () => {
    dialogError.value = ''
    try {
      const token = history.value?.pending?.token
      const { revision, active } = await client.change(row.value!, action, { ...(target !== undefined && { target }), ...(token && { token }) })
      row.value = { ...row.value!, revision, active }
      await readHistory()
      await released(action === 'cancel' ? 'Đã hủy lần xuất bản. Bản nháp mở lại để sửa.' : `Bản ${active} đang được dùng.`)
    } catch (e) { await fail(e, dialogError) }
  })
  // The person's own copy stays one undo away.
  function takeServer() {
    const { row: next, graph: copy } = stale.value!
    hold(next, copy)
    store.swap(copy)
  }
  function keepMine() {
    row.value = { ...stale.value!.row, slug: pack.value.slug, version: pack.value.version }
    stale.value = null
    return save()
  }
  function setPack(next: { slug: string; version: string }) {
    if (next.slug === pack.value.slug && next.version === pack.value.version) return
    if (row.value) { row.value = { ...row.value, ...next }; saved.value = null } else meta.value = next
  }
  return { row, saved, dirty, pack, report, history, historyOpen, stale, error, dialogError, hold, load, save, openHistory, review, setScope, publish, change, takeServer, keepMine, setPack,
    compare: (target: number) => client.compare(row.value!, target) }
}
