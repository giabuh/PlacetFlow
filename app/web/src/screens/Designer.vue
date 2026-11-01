<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process designer: six steps that edit one ProcessSpec through the pure functions of designer/form-state.js. The state
     is a shallowRef holding a plain object: edits return a new spec and nothing mutates in place. Normalization, ids and
     errors come from POST …/preview, never from server code, since web code does not import from app/server at run time. -->
<script setup>
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { api } from '../api.js'
import { NAVIGATE, REFRESH, RELOAD, RUN } from '../run.js'
import { t, T } from '../terms.js'
import { toast } from '../ui/toast.js'
import { countErrors, defaultManager, emptySpec, formErrors, keyStatusErrors, loadSpec, mergeErrors, errorsOfStep, setTop, toWire, unplacedErrors } from './designer/form-state.js'
import { createPreview } from './designer/preview-state.js'
import { conflictFrom, createAutosave, draftFits, draftKey, readDraft, restoreOffer } from './designer/session.js'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'
import UiFormSteps from '../ui/UiFormSteps.vue'
import UiPanel from '../ui/UiPanel.vue'
import FlowDiagram from '../ui/FlowDiagram.vue'
import Step1Info from './designer/Step1Info.vue'
import Step2Items from './designer/Step2Items.vue'
import Step3Sources from './designer/Step3Sources.vue'
import Step4Rules from './designer/Step4Rules.vue'
import Step5Approvals from './designer/Step5Approvals.vue'
import Step6AiDocument from './designer/Step6AiDocument.vue'
import TryPanel from './designer/TryPanel.vue'
import DeployDialog from './designer/DeployDialog.vue'

const props = defineProps({ processKey: String, userRoles: { type: Array, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const refresh = inject(REFRESH)

const STEPS = [Step1Info, Step2Items, Step3Sources, Step4Rules, Step5Approvals, Step6AiDocument]
const stepNames = () => ['Thông tin chung', 'Mục cần điền', 'Nguồn dữ liệu', 'Luật', 'Cấp duyệt', `AI và ${t('vanBan')}`]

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
const showDiagram = ref(false)
// The key of what holds memory of one spec (the kept-alive steps, Chạy thử). Moves only when the spec is replaced wholesale.
const generation = ref(0)
const draftStoreKey = draftKey(props.username, props.processKey)
const saveFailed = ref(false)
const offer = shallowRef(null)
const conflict = shallowRef(null)
const openNewerError = ref('')
const overwrites = ref(null)
const confirming = ref(false)
const deployError = ref('')
// Merely reading localStorage throws where the browser blocks it. Every use below is guarded, so a blocked one acts as a full one.
const storage = (() => { try { return localStorage } catch { return null } })()
const makeAutosave = () => createAutosave({ storage, key: draftStoreKey, onFail: () => { saveFailed.value = true } })
let autosave = makeAutosave()
const dropDraft = () => { try { storage.removeItem(draftStoreKey) } catch { /* the next opening offers it again */ } }
let mounted = true
onBeforeUnmount(() => { mounted = false })

const creating = computed(() => baseVersion.value === null)
const errors = computed(() => (spec.value ? mergeErrors(answered.value, formErrors(spec.value), keyStatusErrors({ creating: creating.value, keyStatus: keyStatus.value, message: `Tên này trùng một ${t('quyTrinh')} đã có` })) : []))
const steps = computed(() => stepNames().map((name, i) => ({ id: String(i + 1), name, errors: countErrors(errors.value, i + 1) })))
const stepErrors = computed(() => errorsOfStep(errors.value, step.value))
const unplaced = computed(() => unplacedErrors(errors.value, step.value))

async function load() {
  catalog.value = await api('/admin/builder/catalog')
  if (!props.processKey) {
    const manager = defaultManager(props.userRoles, catalog.value.roles)
    spec.value = manager ? setTop(emptySpec(), { managers: [manager] }) : emptySpec()
    return
  }
  const answer = await api(`/admin/builder/spec/${encodeURIComponent(props.processKey)}`)
  graph.value = answer.graph
  running.value = answer.running
  baseVersion.value = answer.version
  if (!answer.spec) {
    viewOnly.value = answer.viewOnlyReason || `${T('quyTrinh')} này không mở được trong biểu mẫu.`
    return
  }
  spec.value = loadSpec(answer.spec)
  originalName.value = answer.spec.name
}
// Only on opening. A draft that equals the server is finished with; one the form could not show is dropped, not offered.
function offerDraft() {
  if (viewOnly.value) return
  let draft = readDraft(storage, draftStoreKey)
  if (draft && !draftFits(draft)) {
    dropDraft()
    draft = null
  }
  offer.value = restoreOffer(draft, props.processKey ? { spec: spec.value, version: baseVersion.value } : null)
  if (!offer.value && props.processKey) dropDraft()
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
      return
    }
    offerDraft()
  }).finally(() => { loading = null })
  return loading
}
open()
// "Làm mới" must not throw away what is being typed: with a form open only the catalog is read again.
watch(inject(RELOAD), () => (spec.value || viewOnly.value ? reloadCatalog() : open()))

// Asked on step changes and when the name loses focus; the race is in designer/preview-state.js.
const preview = createPreview({
  wireOf: () => (spec.value ? toWire(spec.value, { creating: creating.value }) : null),
  ask: (wire) => api('/admin/builder/preview', { method: 'POST', body: { spec: wire } }),
  onAnswer(answer) {
    previewFailed.value = false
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
// Only an edit writes a draft: opening a process and leaving must not leave an offer to restore behind.
const update = (next) => {
  spec.value = next
  autosave.schedule({ spec: next, baseVersion: baseVersion.value })
}
const leave = () => autosave.flush()
addEventListener('pagehide', leave)
onBeforeUnmount(() => {
  removeEventListener('pagehide', leave)
  leave()
})
// The spec was replaced wholesale: what the steps and Chạy thử remember, and what the server said, belong to the old one.
function startOver() {
  generation.value++
  preview.forget()
  answered.value = []
  keyStatus.value = 'new'
  previewFailed.value = false
  graphOld.value = false
  if (!viewOnly.value) preview()
}
function restore() {
  spec.value = loadSpec(offer.value.draft.spec)
  baseVersion.value = offer.value.draft.baseVersion
  offer.value = null
  startOver()
}
function discard() {
  dropDraft()
  offer.value = null
}

// Deploy is blocked while any error remains; the check runs on what is on screen now, not on the last step change.
async function askDeploy() {
  await preview()
  if (previewFailed.value) return
  const firstBad = steps.value.findIndex((s) => s.errors)
  if (firstBad >= 0) step.value = firstBad + 1
  else {
    deployError.value = ''
    confirming.value = true
  }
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
    deployError.value = e.message
    // Refused for what the form holds: the errors go on their steps as a preview's would, and the count shows when the dialog closes.
    if (Array.isArray(e.body?.errors)) answered.value = e.body.errors
    return
  }
  autosave.clear()
  confirming.value = false
  toast({ title: `Đã triển khai ${spec.value.name}`, message: answer.version ? `Phiên bản ${answer.version}` : '' })
  await refresh()
  navigate('admin')
})
// §9.3: "Giữ bản của tôi" takes the newer version as the base and asks again, naming what it overwrites. With no version the process
// is gone: the base becomes null, so this is a new process again, and a preview says whether its name is free.
function keepMine() {
  baseVersion.value = conflict.value.version
  overwrites.value = conflict.value.version
  conflict.value = null
  autosave.schedule({ spec: spec.value, baseVersion: baseVersion.value })
  return askDeploy()
}
// "Mở bản mới" discards the draft, but only once the newer version was read: until then the draft is all there is. A process being
// created moves to the address of the one that now exists.
const openNewer = () => run('Đang mở…', async () => {
  const existing = spec.value.key
  openNewerError.value = ''
  try {
    if (props.processKey) await load()
    else await api(`/admin/builder/spec/${encodeURIComponent(existing)}`)
  } catch (e) {
    openNewerError.value = e?.message || 'Lỗi không rõ'
    return
  }
  autosave.clear()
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
    <div class="flex justify-end">
      <UiButton variant="link" @click="navigate('admin')">Về danh sách</UiButton>
    </div>

    <template v-if="viewOnly">
      <UiAlert>{{ viewOnly }}</UiAlert>
      <UiPanel title="Sơ đồ các bước">
        <FlowDiagram v-if="graph" :graph="graph" direction="right" />
      </UiPanel>
    </template>

    <UiPanel v-else-if="offer" title="Có bản nháp chưa triển khai">
      <div class="flex flex-col gap-4">
        <UiAlert v-if="offer.moved">Phiên bản trên máy chủ đã đổi từ {{ offer.from }} sang {{ offer.to }}. Khôi phục thì khi triển khai hệ thống sẽ hỏi lại.</UiAlert>
        <div class="flex flex-wrap gap-2">
          <UiButton @click="restore">Khôi phục bản nháp</UiButton>
          <UiButton @click="discard">Bỏ bản nháp</UiButton>
        </div>
      </div>
    </UiPanel>

    <template v-else-if="spec && catalog && !offer">
      <UiAlert v-if="saveFailed">Trình duyệt không lưu được bản nháp. Đừng đóng trang trước khi triển khai.</UiAlert>
      <div v-if="conflict" class="flex flex-col gap-2">
        <UiAlert tone="error">
          <template v-if="conflict.version !== null">Đã có phiên bản {{ conflict.version }} mới hơn. Bản của bạn vẫn còn đây.</template>
          <template v-else>{{ conflict.message }}. Bản của bạn vẫn còn đây.</template>
        </UiAlert>
        <UiAlert v-if="openNewerError" tone="error">Chưa mở được bản mới: {{ openNewerError }}</UiAlert>
        <div class="flex flex-wrap gap-2">
          <UiButton v-if="conflict.version !== null" :disabled="!!busy" @click="openNewer">Mở bản mới</UiButton>
          <UiButton :disabled="!!busy" @click="keepMine">Giữ bản của tôi</UiButton>
        </div>
      </div>
      <UiFormSteps :steps="steps" :current="String(step)" @select="selectStep" />
      <UiAlert v-if="previewFailed">Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn chuyển bước.</UiAlert>
      <div class="grid items-start gap-4 lg:grid-cols-3">
        <div class="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <UiAlert v-if="unplaced.length" tone="error">
            <ul class="flex flex-col gap-1">
              <li v-for="e in unplaced" :key="`${e.field}|${e.message}`">{{ e.message }}</li>
            </ul>
          </UiAlert>
          <!-- Kept alive: what a step holds beyond the spec (a step's remembered guards, kept routing, the AI settings) lasts while the form is open. -->
          <!-- The key on KeepAlive itself: a new spec drops its whole cache, where a key on the step would leave the old instances parked in it. -->
          <KeepAlive :key="generation">
            <component :is="STEPS[step - 1]" :spec="spec" :catalog="catalog" :errors="stepErrors" :creating="creating" :key-status="keyStatus" :user-roles="userRoles" @update="update" @preview="preview" />
          </KeepAlive>
          <div class="flex items-center justify-between gap-2">
            <UiButton :disabled="step === 1" @click="selectStep(step - 1)">Bước trước</UiButton>
            <UiButton :disabled="step === STEPS.length" @click="selectStep(step + 1)">Bước sau</UiButton>
          </div>
          <TryPanel :key="generation" :spec="spec" :catalog="catalog" :creating="creating" :error-count="errors.length" :ask="askTry" />
          <div class="flex flex-wrap items-center justify-end gap-3">
            <p v-if="errors.length" class="text-small text-fog">{{ `Còn ${errors.length} lỗi, xem số trên các bước.` }}</p>
            <UiButton variant="primary" :disabled="!!busy || errors.length > 0 || previewFailed || !!conflict" @click="askDeploy">Triển khai</UiButton>
          </div>
        </div>
        <aside class="flex min-w-0 flex-col gap-2">
          <UiButton class="lg:hidden" :aria-expanded="showDiagram" @click="showDiagram = !showDiagram">Xem sơ đồ</UiButton>
          <div class="flex-col gap-2" :class="showDiagram ? 'flex' : 'hidden lg:flex'">
            <template v-if="graph">
              <p v-if="graphOld" class="text-small text-fog">Sơ đồ của lần hợp lệ gần nhất</p>
              <FlowDiagram :graph="graph" direction="down" />
            </template>
            <p v-else class="text-small text-fog">Điền xong các bước để xem sơ đồ</p>
          </div>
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
