<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas designer screen: one graph in canvas/graph-state.js, edited by the board, the inspector and the process dialog
     through ops. Drafts, the server check, deploy and the 409 paths follow Designer.vue; the check's prepared graph comes from
     POST …/canvas/check, since web code does not import from app/server at run time. -->
<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { api } from '../api.js'
import { NAVIGATE, REFRESH, RELOAD, RUN } from '../run.js'
import { t, T } from '../terms.js'
import { toast } from '../ui/toast.js'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'
import UiPanel from '../ui/UiPanel.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'
import { defaultManager } from './shared/managers.js'
import { CHECK_AFTER_MS, debounce } from './shared/debounce.js'
import { createPreview } from './shared/preview-state.js'
import { conflictFrom, conflictKind, createAutosave, draftFits, draftKey, readDraft, restoreOffer } from './shared/session.js'
import { sameDraft } from './shared/graph-equal.js'
import DeployDialog from './shared/DeployDialog.vue'
import { createGraphState } from './canvas/graph-state.js'
import { newGraph } from './canvas/blocks.js'
import { applyOps, moveOps } from './canvas/ops.js'
import { autoLayout } from './canvas/layout.js'
import CanvasBoard from './canvas/CanvasBoard.vue'
import Inspector from './canvas/Inspector.vue'
import ProcessInfoDialog from './canvas/ProcessInfoDialog.vue'
import StatusBar from './canvas/StatusBar.vue'
import FindingList from './canvas/FindingList.vue'

const props = defineProps({ processKey: String, userRoles: { type: Array, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const refresh = inject(REFRESH)

// Read once: a window widened later must not turn a phone's read-only page into a board that skipped the draft offer.
const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 760px)').matches : true

const catalog = shallowRef(null)
const store = createGraphState({ graph: newGraph({ managers: [] }) })
const state = shallowRef(store.get())
const held = ref(false)
const baseVersion = ref(null)
const originalName = ref('')
const running = ref(0)
const loadError = ref('')
const keyStatus = ref('new')
const replaces = shallowRef(null)
const renamed = shallowRef(null)
const answeredOnce = ref(false)
const checkFailed = ref(false)
const offer = shallowRef(null)
const conflict = shallowRef(null)
const openNewerError = ref('')
const overwrites = ref(null)
const confirming = ref(false)
const deployError = ref('')
const listOpen = ref(false)
const infoOpen = ref(false)
const saved = ref(false)
const saveFailed = ref(false)
const board = ref(null)

// Positions count here: a draft whose only change is a moved block still holds work. The check loop compares whole wires.
const DRAFT = { payloadKey: 'graph', same: sameDraft }
const draftStoreKey = draftKey(props.username, props.processKey, 'canvas')
// Merely reading localStorage throws where the browser blocks it. Every use below is guarded, so a blocked one acts as a full one.
const storage = (() => { try { return localStorage } catch { return null } })()
const makeAutosave = () => createAutosave({ storage, key: draftStoreKey, onFail: () => { saveFailed.value = true }, onSaved: () => { saveFailed.value = false; saved.value = true } })
let autosave = makeAutosave()
const dropDraft = () => { try { storage.removeItem(draftStoreKey) } catch { /* the next opening offers it again */ } }
let mounted = true
onBeforeUnmount(() => { mounted = false })

const graph = computed(() => state.value.graph)
const viewOnly = computed(() => state.value.viewOnly)
const editable = computed(() => held.value && wide && viewOnly.value === null && !offer.value)
const creating = computed(() => baseVersion.value === null)
const errors = computed(() => state.value.findings.filter((f) => f.severity === 'error'))
const warnings = computed(() => state.value.findings.filter((f) => f.severity === 'warning').map((f) => f.message))
const selected = computed(() => graph.value.nodes.find((n) => n.id === state.value.selection) ?? null)
const conflictIs = computed(() => (conflict.value ? conflictKind(conflict.value, baseVersion.value) : ''))
const processName = computed(() => graph.value.process.name || `${T('quyTrinh')} chưa đặt tên`)
const draftStatus = computed(() => (saveFailed.value ? 'Chưa lưu được bản nháp' : saved.value ? 'Bản nháp · đã lưu' : ''))
const conflictBox = ref(null)
const checkFailedBox = ref(null)
async function reveal(box) {
  await nextTick()
  box.value?.scrollIntoView({ block: 'start' })
  box.value?.focus({ preventScroll: true })
}
watch(conflict, (found) => { if (found) reveal(conflictBox) }, { flush: 'post' })

// Only an edit (an op, undo or redo) writes a draft and asks the server; opening, a check's answer and a restore do neither.
store.onChange((snap, { committed }) => {
  state.value = snap
  if (!committed) return
  saveDraft()
  check.schedule()
})
const dispatch = (ops) => { if (ops?.length) store.dispatch(ops) }

const readProcess = (key) => api(`/admin/canvas/process/${encodeURIComponent(key)}`)
const viewOnlyReasonOf = (answer) => answer.graph.viewOnly.reasons.join(' ')
function holdProcess(answer) {
  baseVersion.value = answer.version
  running.value = answer.running
  originalName.value = answer.graph.process.name
  store.replace({ graph: answer.graph, viewOnly: answer.graph.viewOnly, diagram: answer.diagram })
  // A package with no diagram positions is laid out once; that is no edit, so it is neither an undo step nor a draft.
  if (answer.graph.layout === 'auto' && answer.graph.viewOnly === null) store.adopt(applyOps(answer.graph, moveOps(autoLayout(answer.graph))))
}
async function load() {
  catalog.value = await api('/admin/builder/catalog')
  if (!props.processKey) {
    const manager = defaultManager(props.userRoles, catalog.value.roles)
    store.replace({ graph: newGraph({ managers: manager ? [manager] : [] }) })
    return
  }
  holdProcess(await readProcess(props.processKey))
}
// Only on opening. A draft that is not a canvas graph is dropped, not offered.
const usableDraft = () => readDraft(storage, draftStoreKey, { payloadKey: 'graph', fits: (d) => draftFits(d, { payloadKey: 'graph' }) })
function offerDraft() {
  if (viewOnly.value !== null) return
  offer.value = restoreOffer(usableDraft(), props.processKey ? { graph: graph.value, version: baseVersion.value } : null, DRAFT)
  if (!offer.value && props.processKey) dropDraft()
}
const reloadCatalog = () => api('/admin/builder/catalog').then((c) => { catalog.value = c }, () => {})
// One load at a time: a second answer arriving after the person began drawing would overwrite what was drawn.
let loading = null
const open = () => {
  loading ??= run('Đang mở…', async () => {
    loadError.value = ''
    try {
      await load()
    } catch (e) {
      loadError.value = e?.message || 'Lỗi không rõ'
      // The process is gone, and the draft may be all that is left of it. Any other failure may pass, so the draft just waits.
      if (e?.status === 404 && catalog.value && wide) offer.value = restoreOffer(usableDraft(), null, DRAFT)
      return
    }
    // Held only once the offer is decided, so the board never shows the server graph for a moment before the offer.
    // A phone only shows the diagram, so a draft is neither offered nor dropped there.
    if (wide) offerDraft()
    held.value = true
    if (!offer.value) preview()
  }).finally(() => { loading = null })
  return loading
}

// The race is in shared/preview-state.js: an answer applies only to the graph it was asked about, else the current one is asked.
const preview = createPreview({
  wireOf: () => (editable.value ? { graph: graph.value, baseVersion: baseVersion.value } : null),
  ask: (wire) => api('/admin/canvas/check', { method: 'POST', body: wire }),
  onAnswer(answer) {
    checkFailed.value = false
    answeredOnce.value = true
    keyStatus.value = answer.keyStatus
    replaces.value = answer.replaces
    renamed.value = answer.renamed
    store.adopt(answer.graph)
    store.setAnswer(answer)
  },
  onFail() { checkFailed.value = true },
  alive: () => mounted,
})
// What is stored carries what the confirm screen must still say: the version this draft was told it replaces.
const saveDraft = () => {
  // Not saved again until this write lands.
  saved.value = false
  autosave.schedule({ graph: graph.value, baseVersion: baseVersion.value, ...(overwrites.value !== null && { overwrites: overwrites.value }) })
}
const check = debounce(() => preview(), CHECK_AFTER_MS)
const leave = () => autosave.flush()
addEventListener('pagehide', leave)
onBeforeUnmount(() => {
  removeEventListener('pagehide', leave)
  check.cancel()
  leave()
})
// A phone cannot draw: creating there has nothing to show.
if (wide || props.processKey) open()
// "Làm mới" must not throw away what is drawn: with a graph open only the catalog is read again.
watch(inject(RELOAD), () => (held.value ? reloadCatalog() : open()))
// The graph was replaced wholesale: what the server said belongs to the old one.
function startOver() {
  check.cancel()
  preview.forget()
  answeredOnce.value = false
  checkFailed.value = false
  keyStatus.value = 'new'
  replaces.value = null
  renamed.value = null
  listOpen.value = false
  saved.value = false
  saveFailed.value = false
  preview()
}
function restore() {
  store.replace({ graph: offer.value.draft.graph })
  held.value = true
  baseVersion.value = offer.value.draft.baseVersion
  overwrites.value = offer.value.overwrites
  offer.value = null
  loadError.value = ''
  startOver()
}
function discard() {
  dropDraft()
  offer.value = null
  preview()
}

// Deploy is blocked while any error remains; the check runs on what is on the board now.
async function askDeploy() {
  await preview()
  if (checkFailed.value) {
    reveal(checkFailedBox)
    return
  }
  if (errors.value.length) {
    listOpen.value = true
    return
  }
  deployError.value = ''
  confirming.value = true
}
function closeDeploy() {
  confirming.value = false
  deployError.value = ''
}
function pick(finding) {
  listOpen.value = false
  if (finding.node && board.value) board.value.focusNode(finding.node)
  else infoOpen.value = true
}
const deploy = () => run('Đang triển khai…', async () => {
  deployError.value = ''
  let answer
  try {
    answer = await api('/admin/canvas/deploy', { method: 'POST', body: { graph: graph.value, baseVersion: baseVersion.value } })
  } catch (e) {
    const found = conflictFrom(e)
    if (found) {
      conflict.value = found
      openNewerError.value = ''
      confirming.value = false
      return
    }
    // Refused for what the board holds: the findings show as a check's would, and the list opens on them.
    if (e.body?.findings?.length) {
      store.setAnswer({ findings: e.body.findings, dataMap: state.value.dataMap })
      closeDeploy()
      listOpen.value = true
      return
    }
    deployError.value = e.message
    return
  }
  autosave.clear()
  confirming.value = false
  toast({ title: `Đã triển khai ${graph.value.process.name}`, message: answer.version ? `Phiên bản ${answer.version}` : '' })
  await refresh()
  navigate('admin')
})
// §9.3: "Giữ bản của tôi" takes the newer version as the base and asks again, naming what it overwrites. With no version the process
// is gone: the base becomes null, so this is a new process again. A failed read of the newer figures only leaves the older ones.
const keepMine = () => run('Đang mở…', async () => {
  const { version } = conflict.value
  baseVersion.value = version
  overwrites.value = version
  conflict.value = null
  saveDraft()
  if (version === null) {
    running.value = 0
    originalName.value = ''
  } else {
    try {
      const answer = await readProcess(props.processKey ?? graph.value.process.key)
      running.value = answer.running
      originalName.value = answer.graph.process.name
    } catch { /* see above */ }
  }
  await askDeploy()
})
// "Mở bản mới" discards the draft, but only once the newer version was read and the board can show it: until then the draft is all
// there is. A process being created moves to the address of the one that now exists.
const openNewer = () => run('Đang mở…', async () => {
  const existing = props.processKey ?? graph.value.process.key
  openNewerError.value = ''
  let answer
  try {
    answer = await readProcess(existing)
  } catch (e) {
    openNewerError.value = e?.message || 'Lỗi không rõ'
    return
  }
  if (answer.graph.viewOnly !== null) {
    openNewerError.value = viewOnlyReasonOf(answer)
    return
  }
  if (props.processKey) {
    await reloadCatalog()
    holdProcess(answer)
  }
  autosave.clear()
  conflict.value = null
  if (!props.processKey) return navigate('canvasOpen', { key: existing })
  autosave = makeAutosave()
  overwrites.value = null
  startOver()
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-4" :data-canvas-screen="editable && catalog ? '' : undefined">
    <div v-if="!(editable && catalog)">
      <UiButton id="c-back" size="sm" variant="link" :aria-label="`Về danh sách ${t('quyTrinh')}`" @click="navigate('admin')">←</UiButton>
    </div>

    <UiAlert v-if="!wide && !processKey">{{ `Hãy mở trên máy tính để vẽ ${t('quyTrinh')}.` }}</UiAlert>

    <template v-else-if="held && (viewOnly !== null || !wide)">
      <UiAlert v-if="viewOnly">
        <ul class="flex flex-col gap-1">
          <li v-for="(r, i) in viewOnly.reasons" :key="i">{{ r }}</li>
        </ul>
      </UiAlert>
      <UiPanel title="Sơ đồ các bước">
        <FlowDiagram v-if="state.diagram" :graph="state.diagram" direction="right" toggle />
      </UiPanel>
    </template>

    <UiPanel v-else-if="offer" title="Có bản nháp chưa triển khai">
      <div class="flex flex-col gap-4">
        <UiAlert v-if="loadError" tone="error">{{ `Không mở được ${t('quyTrinh')} trên máy chủ: ${loadError}` }}</UiAlert>
        <UiAlert v-if="offer.moved && offer.from === null">{{ `Khi lưu bản nháp, ${t('quyTrinh')} này chưa có trên máy chủ; giờ đã có phiên bản ${offer.to}. Khôi phục thì khi triển khai hệ thống sẽ hỏi lại.` }}</UiAlert>
        <UiAlert v-else-if="offer.moved">Phiên bản trên máy chủ đã đổi từ {{ offer.from }} sang {{ offer.to }}. Khôi phục thì khi triển khai hệ thống sẽ hỏi lại.</UiAlert>
        <UiAlert v-if="offer.overwrites !== null">Bản nháp này sẽ thay thế phiên bản {{ offer.overwrites }} mà người khác đã triển khai.</UiAlert>
        <div class="flex flex-wrap gap-2">
          <UiButton @click="restore">Khôi phục bản nháp</UiButton>
          <UiButton @click="discard">Bỏ bản nháp</UiButton>
        </div>
      </div>
    </UiPanel>

    <template v-else-if="editable && catalog">
      <div class="relative min-h-80 flex-1 overflow-hidden rounded-card border border-ash">
        <CanvasBoard ref="board" :graph="graph" :findings="state.findings" :data-map="state.dataMap ?? {}" :selection="state.selection" :editing="!!selected"
          @ops="dispatch" @select="store.select($event)" @undo="store.undo()" @redo="store.redo()" />
        <div class="absolute top-3 left-3 z-10 flex max-w-dialog items-center gap-2 rounded-pill border border-ash bg-canvas px-2 py-1 shadow-subtle">
          <UiButton id="c-back" size="sm" variant="link" :aria-label="`Về danh sách ${t('quyTrinh')}`" @click="navigate('admin')">←</UiButton>
          <button id="c-name" type="button" class="min-w-0 cursor-pointer truncate text-body font-semibold hover:underline" @click="infoOpen = true">{{ processName }}</button>
          <span v-if="draftStatus" class="shrink-0 text-small" :class="saveFailed ? 'text-red-deep' : 'text-fog'">{{ draftStatus }}</span>
        </div>
        <div class="absolute top-3 right-3 z-10 flex items-center gap-2">
          <UiButton id="c-deploy" variant="primary" :disabled="!!busy || errors.length > 0 || checkFailed || !!conflict || viewOnly !== null" @click="askDeploy">Triển khai bản mới</UiButton>
        </div>
        <!-- Alerts stack at the top centre, under the pill and the buttons, above the inspector so they stay readable. -->
        <div v-if="saveFailed || conflict || checkFailed" class="absolute top-16 left-1/2 z-30 flex w-full max-w-dialog -translate-x-1/2 flex-col gap-2 px-3">
          <UiAlert v-if="saveFailed">Trình duyệt không lưu được bản nháp. Đừng đóng trang trước khi triển khai.</UiAlert>
          <div v-if="conflict" id="c-conflict" ref="conflictBox" tabindex="-1" class="flex scroll-mt-24 flex-col gap-2">
            <UiAlert tone="error">
              <template v-if="conflictIs === 'gone'">{{ conflict.message }}.</template>
              <template v-else-if="conflictIs === 'ahead'">Máy chủ không có phiên bản {{ baseVersion }} mà bản này dựa trên; mới nhất là phiên bản {{ conflict.version }}.</template>
              <template v-else-if="conflictIs === 'taken'">{{ `${T('quyTrinh')} trùng tên này đã có trên máy chủ, phiên bản ${conflict.version}.` }}</template>
              <template v-else>Đã có phiên bản {{ conflict.version }} mới hơn.</template>
              Bản của bạn vẫn còn đây.
            </UiAlert>
            <UiAlert v-if="openNewerError" tone="error">Chưa mở được bản mới: {{ openNewerError }}</UiAlert>
            <div class="flex flex-wrap gap-2">
              <UiButton v-if="conflict.version !== null" :disabled="!!busy" @click="openNewer">Mở bản mới</UiButton>
              <UiButton :disabled="!!busy" @click="keepMine">Giữ bản của tôi</UiButton>
            </div>
          </div>
          <div v-if="checkFailed" id="c-check-failed" ref="checkFailedBox" tabindex="-1" class="scroll-mt-24">
            <UiAlert>Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn sửa.</UiAlert>
          </div>
        </div>
        <div class="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2">
          <FindingList v-if="listOpen" :findings="state.findings" @pick="pick" @close="listOpen = false" />
          <StatusBar :findings="state.findings" :answered="answeredOnce" :failed="checkFailed" @open="listOpen = !listOpen" />
        </div>
        <div class="absolute top-16 right-0 bottom-0 z-20 w-80 overflow-auto border-l border-ash bg-canvas p-4 shadow-pop transition-transform"
          :class="selected ? 'translate-x-0' : 'translate-x-full'" :inert="!selected || undefined">
          <Inspector v-if="selected" :key="selected.id" :graph="graph" :node="selected" :catalog="catalog" :findings="state.findings" :data-map="state.dataMap ?? {}"
            :user-roles="userRoles" @ops="dispatch" @close="store.select(null)" />
        </div>
      </div>
      <ProcessInfoDialog :open="infoOpen" :graph="graph" :catalog="catalog" :server-name="originalName" @ops="dispatch" @close="infoOpen = false" />
      <DeployDialog :open="confirming" :running="replaces?.running ?? 0" :renamed="!!renamed" :overwrites="overwrites" :warnings="warnings" :error="deployError" :busy="!!busy" @close="closeDeploy" @confirm="deploy" />
    </template>

    <UiPanel v-else>
      <template v-if="loadError">
        <UiAlert tone="error">{{ `Không mở được ${t('quyTrinh')}: ${loadError}` }}</UiAlert>
        <UiButton class="mt-4" :disabled="!!busy" @click="open">Thử lại</UiButton>
      </template>
      <p v-else>{{ busy ? 'Đang mở…' : `Không mở được ${t('quyTrinh')}.` }}</p>
    </UiPanel>
  </div>
</template>
