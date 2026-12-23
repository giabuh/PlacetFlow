// SPDX-License-Identifier: Apache-2.0
// The open graph as an application on the server: its draft, publication and releases. The Canvas's store stays the only copy of
// what is being edited; this remembers which revision it came from, what was last saved, and the draft exactly as the server holds
// it: that draft is what a publication releases, so it is also what gets reviewed.
import { computed, shallowRef, ref, type ComputedRef } from 'vue'
import { newId } from '../../../core/id.ts'
import type { RunFn } from '../../../core/run.ts'
import { asApp, compareDrafts, packOf, sameContent, sourceOf, type AppSource, type AppAction, type AppClient, type AppHistory, type AppReport, type AppRow, type AppScope } from './app-release.ts'
import { sameDraft } from './graph-equal.ts'
import type { GraphState } from './graph-state.ts'
import type { CanvasGraph } from './types.ts'

type Stale = { row: AppRow; source: AppSource; graph: CanvasGraph; changes: string[] }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const HELD = new Error('waiting for a choice')
type Deps = {
  client: AppClient
  graph: ComputedRef<CanvasGraph>
  store: Pick<GraphState, 'adopt' | 'swap'>
  run: RunFn
  keep: () => void // write the draft and `first` to the browser now
  attached: (row: AppRow) => void // the draft on the server now holds the graph
  released: (text: string, first: boolean | null) => Promise<unknown> | void // first: this draft was just put into use, for the first time or again; null: anything else
}

export function useAppSession({ client, graph, store, run, keep, attached, released }: Deps) {
  const row = shallowRef<AppRow | null>(null)
  const saved = shallowRef<CanvasGraph | null>(null)
  const stored = shallowRef<AppSource | null>(null)
  const meta = shallowRef<{ slug: string; version: string } | null>(null) // chosen before the first save
  // The id of a draft with no application yet. It is sent with the first save, so sending that again makes no second application.
  const first = ref(newId())
  let reopened = false // the draft came with its id: this or another tab may have sent it already
  let tried: AppSource[] = [] // what this tab sent under that id
  const report = shallowRef<AppReport | null>(null)
  const history = shallowRef<AppHistory | null>(null)
  const historyOpen = ref(false)
  const stale = shallowRef<Stale | null>(null)
  const error = ref('') // beside the toolbar
  const dialogError = ref('') // inside the open dialog
  const savedAt = ref<string | null>(null) // by this page; the server does not say when an opened draft was saved
  const dirty = computed(() => !row.value || !saved.value || !sameDraft(graph.value, saved.value))
  // Nothing here that is not already in use. Going back to an earlier release leaves the draft ahead of it.
  const unchanged = computed(() => !dirty.value && row.value!.active === row.value!.revision)
  const pack = computed(() => row.value ?? meta.value ?? packOf(graph.value))

  // Another new draft is on the board, or one kept in the browser with its id.
  function begin(id?: unknown) {
    reopened = typeof id === 'string' && UUID.test(id)
    first.value = reopened ? id as string : newId()
    tried = []
  }
  function hold(next: AppRow | null, copy: CanvasGraph | null) {
    row.value = next
    saved.value = copy
    stored.value = null
    savedAt.value = null
    meta.value = report.value = history.value = stale.value = null
    historyOpen.value = false
    error.value = dialogError.value = ''
  }
  const readHistory = async () => { history.value = await client.history(row.value!) }
  async function load(id: string): Promise<CanvasGraph> {
    const found = await client.open(id)
    hold(found.row, found.graph)
    stored.value = found.source
    // Only to know of an interrupted publication; opening the list asks again and says what is wrong.
    readHistory().catch(() => {})
    return found.graph
  }

  // The edits now on the board were made on this revision; what the server holds since then is not known to them.
  function rebase(revision: number) {
    row.value = { ...row.value!, revision }
    saved.value = stored.value = null
  }

  // Asked after a refusal, a failure or no answer at all. 'moved': another tab, or a request whose answer was lost, took this same
  // draft on, so there is nothing to choose and the work can go on from the server's numbers.
  async function settle(message: string): Promise<'shown' | 'moved' | null> {
    const before = row.value!
    await readHistory()
    if (history.value!.pending) {
      report.value = null
      dialogError.value = message
      historyOpen.value = true
      return 'shown'
    }
    const server = await client.open(before.id)
    if (server.row.revision === before.revision && server.row.active === before.active) return null
    const landed = sameContent(server.source, sourceOf(graph.value, before))
    if (server.row.revision === before.revision || landed || (stored.value && sameContent(server.source, stored.value))) {
      row.value = { ...before, revision: server.row.revision, active: server.row.active }
      stored.value = server.source
      if (landed) saved.value = graph.value
      return 'moved'
    }
    report.value = null
    historyOpen.value = false
    stale.value = { ...server, changes: compareDrafts(server.graph, graph.value) }
    return 'shown'
  }
  // True when `work` went through, at once or once more after the numbers were put right.
  async function attempt(work: () => Promise<void>, shown: typeof error, moved?: () => Promise<boolean>): Promise<boolean> {
    try { await work(); return true } catch (e) {
      if (e === HELD) return false
      const { status, message = 'Lỗi không rõ' } = e as { status?: number; message?: string }
      if ((!status || status === 409 || status >= 500) && row.value) {
        const found = await settle(message).catch(() => null) // The first message says what was refused.
        if (found === 'shown') return false
        if (found === 'moved') return moved ? moved() : attempt(work, shown, async () => { shown.value = message; return false })
      }
      shown.value = message
      return false
    }
  }
  function land(next: { row: AppRow; source: AppSource }, sent: CanvasGraph | null) {
    row.value = next.row
    stored.value = next.source
    saved.value = sent && asApp(sent, next.row.id)
    savedAt.value = new Date().toISOString()
    // Edits made while the request was on its way stay; only the key is taken over.
    const now = asApp(graph.value, next.row.id)
    if (now !== graph.value) store.adopt(now)
    attached(next.row)
  }
  async function push(): Promise<void> {
    const sent = graph.value
    if (row.value) return land(await client.save(row.value, sourceOf(sent, row.value)), sent)
    const source = sourceOf(sent, pack.value), earlier = tried
    tried = [...tried, source]
    keep()
    const next = await client.save(null, source, first.value)
    if ((!earlier.length && !reopened) || sameContent(next.source, source)) return land(next, sent)
    // An earlier try made the application, so the answer holds what was sent then.
    const { slug, version } = next.source
    const sameGraph = sameContent(next.source.graph, source.graph)
    if (sameGraph && !meta.value) return land({ ...next, row: { ...next.row, slug, version } }, sent)
    if (sameGraph || earlier.some((x) => sameContent(x, next.source))) { land(next, null); return push() }
    // Not sent from here: another tab went on with the same draft.
    report.value = null
    const theirs = asApp(next.source.graph, next.row.id)
    stale.value = { row: { ...next.row, slug, version }, source: next.source, graph: theirs, changes: compareDrafts(theirs, sent) }
    throw HELD
  }
  // The release takes the revision's number, so one already published needs a new one.
  const ready = async () => { if (dirty.value || !stored.value || row.value!.active === row.value!.revision) await push() }
  const inspect = async (scope: AppScope | 'auto') => { report.value = await client.review(row.value!, stored.value!, scope) }
  const save = () => run('Đang lưu…', async () => {
    error.value = ''
    await attempt(async () => { if (dirty.value) await push() }, error)
  })
  const openHistory = () => run('Đang mở…', async () => {
    error.value = dialogError.value = ''
    await attempt(async () => {
      await readHistory()
      const { revision, active } = history.value!
      if (revision === row.value!.revision) row.value = { ...row.value!, active }
      historyOpen.value = true
    }, error)
  })
  const review = () => run('Đang kiểm tra…', async () => {
    error.value = dialogError.value = ''
    if (history.value?.pending) { historyOpen.value = true; return }
    await attempt(async () => { await ready(); await inspect('auto') }, error)
  })
  let asked = 0
  const setScope = (scope: AppScope) => run('Đang kiểm tra…', async () => {
    dialogError.value = ''
    const seq = ++asked
    await attempt(async () => {
      const answer = await client.review(row.value!, stored.value!, scope)
      // The dialog may have been closed, or another scope chosen, while this was on its way.
      if (seq === asked && report.value) report.value = answer
    }, dialogError)
  })
  const publish = () => run('Đang đưa vào sử dụng…', async () => {
    dialogError.value = ''
    const { scope, active: was } = report.value!
    const done = async (active: number) => {
      row.value = { ...row.value!, active }
      report.value = null
      await readHistory().catch(() => {})
      await released('Đã đưa vào sử dụng.', was === null)
    }
    await attempt(async () => { await done((await client.publish(row.value!, scope)).active) }, dialogError, async () => {
      const { revision, active } = row.value!
      // This very release is out: its answer was lost, or another tab confirmed the same thing.
      if (active === revision && history.value!.releases.some((r) => r.revision === revision && r.scope === scope)) { await done(active); return true }
      // What was confirmed compared with a release no longer in use, so it has to be confirmed again.
      if (await attempt(async () => { await ready(); await inspect(scope) }, dialogError)) dialogError.value = 'Ứng dụng vừa có thay đổi ở nơi khác. Xem lại các mục dưới đây rồi đưa vào sử dụng.'
      return false
    })
  })
  const change = (action: AppAction, target?: number) => run('Đang cập nhật…', async () => {
    dialogError.value = ''
    const token = history.value?.pending?.token
    const was = history.value?.active ?? null
    const done = () => (action === 'cancel' && row.value!.active !== row.value!.revision ? released('Đã hủy lần đưa vào sử dụng. Bản nháp mở lại để sửa.', null)
      : action === 'rollback' ? released(`Bản ${history.value?.releases.find((r) => r.revision === row.value!.active)?.so ?? 'này'} đang được dùng.`, null) : released('Đã đưa vào sử dụng.', was === null))
    await attempt(async () => {
      const { revision, active } = await client.change(row.value!, action, { ...(target !== undefined && { target }), ...(token && { token }) })
      row.value = { ...row.value!, revision, active }
      await readHistory()
      await done()
    }, dialogError, async () => {
      if (action === 'cancel' || row.value!.active === (target ?? row.value!.revision)) { await done(); return true }
      dialogError.value = 'Bản đang dùng vừa đổi ở nơi khác. Xem lại danh sách rồi chọn tiếp.'
      return false
    })
  })
  // The person's own copy stays one undo away.
  function takeServer() {
    const { row: next, graph: copy, source } = stale.value!
    const opening = !row.value
    hold(next, copy)
    stored.value = source
    if (opening) attached(next)
    store.swap(copy)
  }
  function keepMine() {
    row.value = { ...stale.value!.row, slug: pack.value.slug, version: pack.value.version }
    saved.value = stored.value = stale.value = null
    return save()
  }
  function setPack(next: { slug: string; version: string }) {
    if (next.slug === pack.value.slug && next.version === pack.value.version) return
    if (row.value) { row.value = { ...row.value, ...next }; saved.value = null } else meta.value = next
  }
  return { row, first, begin, saved, savedAt, dirty, unchanged, pack, report, history, historyOpen, stale, error, dialogError, hold, load, rebase, save, openHistory, review, setScope, publish, change, takeServer, keepMine, setPack,
    compare: (target: number) => client.compare(row.value!, target) }
}
