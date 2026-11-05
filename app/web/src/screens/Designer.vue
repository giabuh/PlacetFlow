<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process designer: six steps that edit one ProcessSpec through the pure functions of designer/form-state.js. The state
     is a shallowRef holding a plain object: edits return a new spec and nothing mutates in place. Normalization, ids and
     errors come from POST …/preview, never from server code, since web code does not import from app/server at run time. -->
<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { api } from '../api.js'
import { NAVIGATE, REFRESH, RELOAD, RUN } from '../run.js'
import { t, T } from '../terms.js'
import { toast } from '../ui/toast.js'
import { defaultManager } from './shared/managers.js'
import { countErrors, emptySpec, formErrors, keyStatusErrors, loadSpec, mergeErrors, errorsOfStep, setTop, stepNames as namesOfSteps, toWire, unplacedErrors } from './designer/form-state.js'
import { CHECK_AFTER_MS, debounce } from './shared/debounce.js'
import { createPreview } from './shared/preview-state.js'
import { conflictFrom, conflictKind, createAutosave, draftFits, draftKey, readDraft, restoreOffer } from './shared/session.js'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'
import UiFormSteps from '../ui/UiFormSteps.vue'
import UiPanel from '../ui/UiPanel.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'
import SidePanel from './designer/SidePanel.vue'
import Step1Info from './designer/Step1Info.vue'
import Step2Items from './designer/Step2Items.vue'
import Step3Sources from './designer/Step3Sources.vue'
import Step4Rules from './designer/Step4Rules.vue'
import Step5Approvals from './designer/Step5Approvals.vue'
import Step6AiDocument from './designer/Step6AiDocument.vue'
import TryPanel from './designer/TryPanel.vue'
import DeployDialog from './shared/DeployDialog.vue'
import AssistantPanel from './designer/AssistantPanel.vue'
import AssistantNotes from './designer/AssistantNotes.vue'
import AssistantCriteria from './designer/AssistantCriteria.vue'
import { aiFromCriteria, clearGoiY, readGoiY, saveGoiY } from './shared/assistant.js'

const props = defineProps({ processKey: String, userRoles: { type: Array, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const refresh = inject(REFRESH)

const STEPS = [Step1Info, Step2Items, Step3Sources, Step4Rules, Step5Approvals, Step6AiDocument]
const stepNames = () => namesOfSteps(t('vanBan'))

const catalog = shallowRef(null)
const spec = shallowRef(null)
const baseVersion = ref(null)
const originalName = ref('')
const running = ref(0)
const viewOnly = ref('')
const loadError = ref('')
const graph = shallowRef(null)
const graphOld = ref(false)
const answered = shallowRef([])
const keyStatus = ref('new')
const previewFailed = ref(false)
const step = ref(1)
const answeredOnce = ref(false)
const sidePanel = ref(null)
// The key of what holds memory of one spec (the kept-alive steps, Chạy thử). Moves only when the spec is replaced wholesale.
const generation = ref(0)
// The last Chạy thử answer, walked on the diagram in the side panel; a new generation (another process loaded) drops it.
const trial = ref(null)
watch(generation, () => { trial.value = null })
const draftStoreKey = draftKey(props.username, props.processKey)
const saveFailed = ref(false)
const offer = shallowRef(null)
const conflict = shallowRef(null)
const openNewerError = ref('')
const overwrites = ref(null)
const confirming = ref(false)
const deployError = ref('')
// The assistant (Part D): while it runs the form is hidden, so no typing races its result. Its notes live beside the draft.
const suggesting = ref(false)
const goiY = shallowRef(null)
// Merely reading localStorage throws where the browser blocks it. Every use below is guarded, so a blocked one acts as a full one.
const storage = (() => { try { return localStorage } catch { return null } })()
const makeAutosave = () => createAutosave({ storage, key: draftStoreKey, onFail: () => { saveFailed.value = true }, onSaved: () => { saveFailed.value = false } })
let autosave = makeAutosave()
const dropDraft = () => { try { storage.removeItem(draftStoreKey) } catch { /* the next opening offers it again */ } }
let mounted = true
onBeforeUnmount(() => { mounted = false })

const creating = computed(() => baseVersion.value === null)
const errors = computed(() => (spec.value ? mergeErrors(answered.value, formErrors(spec.value), keyStatusErrors({ creating: creating.value, keyStatus: keyStatus.value, message: `Tên này trùng một ${t('quyTrinh')} đã có` })) : []))
const steps = computed(() => stepNames().map((name, i) => ({ id: String(i + 1), name, errors: countErrors(errors.value, i + 1) })))
const stepErrors = computed(() => errorsOfStep(errors.value, step.value))
const unplaced = computed(() => unplacedErrors(errors.value, step.value))
const conflictIs = computed(() => (conflict.value ? conflictKind(conflict.value, baseVersion.value) : ''))
const conflictBox = ref(null)
const previewFailedBox = ref(null)
const stepsBox = ref(null)
// What answers a button far below it comes into view and takes focus, after the DOM and after UiDialog gave focus back and left the page inert no more.
async function reveal(box) {
  await nextTick()
  box.value?.scrollIntoView({ block: 'start' })
  box.value?.focus({ preventScroll: true })
}
watch(conflict, (found) => { if (found) reveal(conflictBox) }, { flush: 'post' })

async function load() {
  catalog.value = await api('/admin/builder/catalog')
  if (!props.processKey) {
    const manager = defaultManager(props.userRoles, catalog.value.roles)
    spec.value = manager ? setTop(emptySpec(), { managers: [manager] }) : emptySpec()
    return
  }
  holdProcess(await readProcess(props.processKey))
}
const readProcess = (key) => api(`/admin/builder/spec/${encodeURIComponent(key)}`)
const viewOnlyReasonOf = (answer) => answer.viewOnlyReason || `${T('quyTrinh')} này không mở được trong biểu mẫu.`
function holdProcess(answer) {
  graph.value = answer.graph
  running.value = answer.running
  baseVersion.value = answer.version
  if (!answer.spec) {
    viewOnly.value = viewOnlyReasonOf(answer)
    return
  }
  spec.value = loadSpec(answer.spec)
  originalName.value = answer.spec.name
}
// Only on opening. A draft that equals the server is finished with; one the form could not show is dropped, not offered.
function usableDraft() {
  const draft = readDraft(storage, draftStoreKey)
  if (!draft || draftFits(draft)) return draft
  dropDraft()
  return null
}
function offerDraft() {
  if (viewOnly.value) return
  offer.value = restoreOffer(usableDraft(), props.processKey ? { spec: spec.value, version: baseVersion.value } : null)
  if (!offer.value && props.processKey) dropDraft()
  // Notes with no draft behind them never show.
  if (!offer.value) clearGoiY(storage, draftStoreKey)
}
const reloadCatalog = () => api('/admin/builder/catalog').then((c) => { catalog.value = c }, () => {})
// The failure is kept here, not in the shared error, so a later run ("Làm mới") does not clear the reason. One load at a time: a
// second answer arriving after the person began typing would overwrite what was typed.
let loading = null
const open = () => {
  loading ??= run('Đang mở…', async () => {
    loadError.value = ''
    try {
      await load()
    } catch (e) {
      loadError.value = e?.message || 'Lỗi không rõ'
      // The process is gone, and the draft may be all that is left of it. Any other failure may pass, so the draft just waits.
      if (e?.status === 404 && catalog.value) offer.value = restoreOffer(usableDraft(), null)
      return
    }
    offerDraft()
  }).finally(() => { loading = null })
  return loading
}
open()
// "Làm mới" must not throw away what is being typed: with a form open only the catalog is read again.
watch(inject(RELOAD), () => (spec.value || viewOnly.value ? reloadCatalog() : open()))

// Asked on step changes, when the name loses focus, and CHECK_AFTER_MS after the last edit; the race is in shared/preview-state.js.
const preview = createPreview({
  wireOf: () => (spec.value ? toWire(spec.value, { creating: creating.value }) : null),
  ask: (wire) => api('/admin/builder/preview', { method: 'POST', body: { spec: wire } }),
  onAnswer(answer) {
    previewFailed.value = false
    answeredOnce.value = true
    answered.value = answer.errors
    keyStatus.value = answer.keyStatus
    if (answer.graph) {
      graph.value = answer.graph
      graphOld.value = false
    } else graphOld.value = !!graph.value
    spec.value = loadSpec(answer.spec)
  },
  onFail() { previewFailed.value = true },
  alive: () => mounted,
})
// What is stored carries what the confirm screen must still say: the version this draft was told it replaces.
const saveDraft = () => autosave.schedule({ spec: spec.value, baseVersion: baseVersion.value, ...(overwrites.value !== null && { overwrites: overwrites.value }) })
// Only an edit writes a draft: opening a process and leaving must not leave an offer to restore behind.
const check = debounce(() => preview(), CHECK_AFTER_MS)
const update = (next) => {
  spec.value = next
  saveDraft()
  check.schedule()
}
const leave = () => autosave.flush()
addEventListener('pagehide', leave)
onBeforeUnmount(() => {
  removeEventListener('pagehide', leave)
  check.cancel()
  leave()
})
// The spec was replaced wholesale: what the steps and Chạy thử remember, and what the server said, belong to the old one.
function startOver() {
  generation.value++
  check.cancel()
  preview.forget()
  answered.value = []
  answeredOnce.value = false
  keyStatus.value = 'new'
  previewFailed.value = false
  graphOld.value = false
  preview()
}
function restore() {
  spec.value = loadSpec(offer.value.draft.spec)
  baseVersion.value = offer.value.draft.baseVersion
  overwrites.value = offer.value.overwrites
  offer.value = null
  loadError.value = ''
  goiY.value = readGoiY(storage, draftStoreKey)
  startOver()
}
function discard() {
  dropDraft()
  forgetGoiY()
  offer.value = null
}
function forgetGoiY() {
  clearGoiY(storage, draftStoreKey)
  goiY.value = null
}
const sendSuggest = (body) => api('/admin/builder/suggest', { method: 'POST', body })
// §8.3: a wholesale replacement, as a restored draft is, so the steps and Chạy thử forget the old spec. Only managers stays: load()
// set it from defaultManager, and the assistant never sets it. The draft is written as an edit's would be.
function acceptSuggestion({ spec: proposed, notes, aiCriteria }) {
  spec.value = setTop(loadSpec(proposed), { managers: spec.value.managers })
  saveDraft()
  // A 409 named the old text; the preview says whether the new name is free.
  conflict.value = null
  openNewerError.value = ''
  goiY.value = { notes, aiCriteria }
  saveGoiY(storage, draftStoreKey, goiY.value)
  step.value = 1
  startOver()
}
function dismissNotes() {
  goiY.value = { ...goiY.value, notes: [] }
  saveGoiY(storage, draftStoreKey, goiY.value)
}
// Only this button turns AI on.
const enableAi = () => update(aiFromCriteria(spec.value, goiY.value.aiCriteria))

// Deploy is blocked while any error remains; the check runs on what is on screen now, not on the last step change.
async function askDeploy() {
  await preview()
  if (previewFailed.value) {
    reveal(previewFailedBox)
    return
  }
  if (goToFirstError()) return
  deployError.value = ''
  confirming.value = true
}
function goToFirstError() {
  const firstBad = steps.value.findIndex((s) => s.errors)
  if (firstBad < 0) return false
  step.value = firstBad + 1
  reveal(stepsBox)
  return true
}
function closeDeploy() {
  confirming.value = false
  deployError.value = ''
}
const deploy = () => run('Đang triển khai…', async () => {
  deployError.value = ''
  let answer
  try {
    answer = await api('/admin/builder/deploy', { method: 'POST', body: { spec: toWire(spec.value, { creating: creating.value }), baseVersion: baseVersion.value } })
  } catch (e) {
    const found = conflictFrom(e)
    if (found) {
      conflict.value = found
      openNewerError.value = ''
      confirming.value = false
      return
    }
    // Refused for what the form holds: the errors go on their steps as a preview's would, and the person goes to them.
    if (e.body?.errors?.length) {
      answered.value = e.body.errors
      closeDeploy()
      goToFirstError()
      return
    }
    deployError.value = e.message
    return
  }
  autosave.clear()
  forgetGoiY()
  confirming.value = false
  toast({ title: `Đã triển khai ${spec.value.name}`, message: answer.version ? `Phiên bản ${answer.version}` : '' })
  await refresh()
  navigate('admin')
})
// §9.3: "Giữ bản của tôi" takes the newer version as the base and asks again, naming what it overwrites. With no version the process
// is gone: the base becomes null, so this is a new process again, and a preview says whether its name is free. The confirm screen
// counts and names from the version being replaced, not the one opened; a failed read of those only leaves the older figures.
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
      const answer = await readProcess(props.processKey ?? spec.value.key)
      running.value = answer.running
      originalName.value = answer.spec?.name ?? originalName.value
    } catch { /* see above */ }
  }
  await askDeploy()
})
// "Mở bản mới" discards the draft, but only once the newer version was read and the form can show it: until then the draft is all
// there is. A process being created moves to the address of the one that now exists.
const openNewer = () => run('Đang mở…', async () => {
  const existing = props.processKey ?? spec.value.key
  openNewerError.value = ''
  let answer
  try {
    answer = await readProcess(existing)
  } catch (e) {
    openNewerError.value = e?.message || 'Lỗi không rõ'
    return
  }
  if (!answer.spec) {
    openNewerError.value = viewOnlyReasonOf(answer)
    return
  }
  if (props.processKey) {
    await reloadCatalog()
    holdProcess(answer)
  }
  autosave.clear()
  forgetGoiY()
  conflict.value = null
  if (!props.processKey) return navigate('designerOpen', { key: existing })
  autosave = makeAutosave()
  overwrites.value = null
  startOver()
})
const askTry = (body) => api('/admin/builder/try', { method: 'POST', body })
function selectStep(id) {
  step.value = Number(id)
  preview()
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div data-designer-toolbar class="flex flex-wrap items-center justify-between gap-2">
      <UiButton variant="link" @click="navigate('admin')">← Về danh sách</UiButton>
      <div v-if="spec && catalog && !offer && !processKey && creating" class="ml-auto min-w-0">
        <AssistantPanel :spec="spec" :send="sendSuggest" @running="suggesting = $event" @handoff="acceptSuggestion" />
      </div>
    </div>

    <template v-if="viewOnly">
      <UiAlert>{{ viewOnly }}</UiAlert>
      <UiPanel title="Sơ đồ các bước">
        <FlowDiagram v-if="graph" :graph="graph" direction="right" toggle />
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

    <template v-else-if="spec && catalog && !offer">
      <UiAlert v-if="saveFailed">Trình duyệt không lưu được bản nháp. Đừng đóng trang trước khi triển khai.</UiAlert>
      <div v-if="conflict" id="d-conflict" ref="conflictBox" tabindex="-1" class="flex scroll-mt-24 flex-col gap-2">
        <UiAlert tone="error">
          <template v-if="conflictIs === 'gone'">{{ conflict.message }}.</template>
          <template v-else-if="conflictIs === 'ahead'">Máy chủ không có phiên bản {{ baseVersion }} mà bản này dựa trên; mới nhất là phiên bản {{ conflict.version }}.</template>
          <template v-else-if="conflictIs === 'taken'">{{ `${T('quyTrinh')} trùng tên này đã có trên máy chủ, phiên bản ${conflict.version}.` }}</template>
          <template v-else>Đã có phiên bản {{ conflict.version }} mới hơn.</template>
          Bản của bạn vẫn còn đây.
        </UiAlert>
        <UiAlert v-if="openNewerError" tone="error">Chưa mở được bản mới: {{ openNewerError }}</UiAlert>
        <div class="flex flex-wrap gap-2">
          <UiButton v-if="conflict.version !== null" :disabled="!!busy || suggesting" @click="openNewer">Mở bản mới</UiButton>
          <UiButton :disabled="!!busy || suggesting" @click="keepMine">Giữ bản của tôi</UiButton>
        </div>
      </div>
      <AssistantNotes v-if="goiY?.notes.length && !suggesting" :notes="goiY.notes" @open="selectStep" @dismiss="dismissNotes" />
      <!-- hidden, not v-if: a stopped suggestion gives back the form with what its steps and Chạy thử remember. -->
      <div id="d-steps-box" :hidden="suggesting" ref="stepsBox" tabindex="-1" class="scroll-mt-24">
        <UiFormSteps :steps="steps" :current="String(step)" :checked="answeredOnce" @select="selectStep" />
      </div>
      <div v-if="previewFailed && !suggesting" id="d-preview-failed" ref="previewFailedBox" tabindex="-1" class="scroll-mt-24">
        <UiAlert>Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn sửa hoặc chuyển bước.</UiAlert>
      </div>
      <div :hidden="suggesting" class="grid items-start gap-4 lg:grid-cols-5">
        <div class="flex min-w-0 flex-col gap-4 lg:col-span-3">
          <UiAlert v-if="unplaced.length" tone="error">
            <ul class="flex flex-col gap-1">
              <li v-for="e in unplaced" :key="`${e.field}|${e.message}`">{{ e.message }}</li>
            </ul>
          </UiAlert>
          <!-- Kept alive: what a step holds beyond the spec (a step's remembered guards, kept routing, the AI settings) lasts while the form is open. -->
          <!-- The key on KeepAlive itself: a new spec drops its whole cache, where a key on the step would leave the old instances parked in it. -->
          <AssistantCriteria v-if="step === 6 && goiY?.aiCriteria.length && !spec.ai" :criteria="goiY.aiCriteria" @enable="enableAi" />
          <KeepAlive :key="generation">
            <component :is="STEPS[step - 1]" :spec="spec" :catalog="catalog" :errors="stepErrors" :creating="creating" :key-status="keyStatus" :user-roles="userRoles" @update="update" @preview="preview" />
          </KeepAlive>
          <div data-designer-actions class="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 border-t border-ash bg-canvas px-1 py-3">
            <div class="flex gap-2">
              <UiButton :disabled="step === 1" @click="selectStep(step - 1)">Bước trước</UiButton>
              <UiButton :disabled="step === STEPS.length" @click="selectStep(step + 1)">Bước sau</UiButton>
            </div>
            <div class="flex flex-wrap items-center justify-end gap-3">
              <UiButton v-if="errors.length" variant="link" @click="sidePanel.showErrors()">{{ `Còn ${errors.length} lỗi` }}</UiButton>
              <p v-else-if="previewFailed" class="text-small text-fog">Chưa kiểm tra được với máy chủ.</p>
              <p v-else-if="answeredOnce" class="text-small text-green">Sẵn sàng triển khai</p>
              <UiButton variant="primary" :disabled="!!busy || errors.length > 0 || previewFailed || !!conflict" @click="askDeploy">Triển khai</UiButton>
            </div>
          </div>
        </div>
        <aside class="min-w-0 lg:col-span-2 lg:sticky lg:top-22 lg:max-h-side lg:overflow-auto">
          <SidePanel ref="sidePanel" :graph="graph" :graph-old="graphOld" :errors="errors" :step-names="stepNames()" :pending="!answeredOnce && !previewFailed" :trial="trial" @select="selectStep" @clear-trial="trial = null">
            <template #try>
              <TryPanel :key="generation" :spec="spec" :catalog="catalog" :creating="creating" :error-count="errors.length" :ask="askTry" @result="trial = $event" />
            </template>
          </SidePanel>
        </aside>
      </div>
      <DeployDialog :open="confirming" :running="running" :renamed="!creating && !!originalName && spec.name !== originalName" :overwrites="overwrites" :error="deployError" :busy="!!busy" @close="closeDeploy" @confirm="deploy" />
    </template>

    <UiPanel v-else>
      <template v-if="loadError">
        <UiAlert tone="error">Không mở được trình thiết kế: {{ loadError }}</UiAlert>
        <UiButton class="mt-4" :disabled="!!busy" @click="open">Thử lại</UiButton>
      </template>
      <p v-else>{{ busy ? 'Đang mở…' : 'Không mở được trình thiết kế.' }}</p>
    </UiPanel>
  </div>
</template>
