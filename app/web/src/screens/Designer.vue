<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process designer: six steps that edit one ProcessSpec through the pure functions of designer/form-state.js. The state
     is a shallowRef holding a plain object: edits return a new spec and nothing mutates in place. Normalization, ids and
     errors come from POST …/preview, never from server code, since web code does not import from app/server at run time. -->
<script setup>
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { api } from '../api.js'
import { NAVIGATE, RELOAD, RUN } from '../run.js'
import { t, T } from '../terms.js'
import { countErrors, defaultManager, emptySpec, formErrors, keyStatusErrors, loadSpec, mergeErrors, errorsOfStep, sameWire, setTop, toWire, unplacedErrors } from './designer/form-state.js'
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

const props = defineProps({ processKey: String, userRoles: { type: Array, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)

const STEPS = [Step1Info, Step2Items, Step3Sources, Step4Rules, Step5Approvals, Step6AiDocument]
const stepNames = () => ['Thông tin chung', 'Mục cần điền', 'Nguồn dữ liệu', 'Luật', 'Cấp duyệt', `AI và ${t('vanBan')}`]

const catalog = shallowRef(null)
const spec = shallowRef(null)
const baseVersion = ref(null)
const originalName = ref('')
const running = ref(0)
const viewOnly = ref('')
const graph = shallowRef(null)
const graphOld = ref(false)
const answered = shallowRef([])
const keyStatus = ref('new')
const previewFailed = ref(false)
const step = ref(1)
const showDiagram = ref(false)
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
const reloadCatalog = () => api('/admin/builder/catalog').then((c) => { catalog.value = c }, () => {})
run('Đang mở…', load)
// "Làm mới" must not throw away what is being typed: only the catalog is read again.
watch(inject(RELOAD), reloadCatalog)

// A preview answers on step changes and when the name loses focus. Its spec replaces the state only if nothing was typed
// since it was sent; otherwise it is asked again, so generated ids always arrive and never overwrite a keystroke.
let asked = null
async function preview() {
  if (!spec.value) return
  const wire = toWire(spec.value, { creating: creating.value })
  if (asked && sameWire(asked, wire)) return
  asked = wire
  let answer
  try {
    answer = await api('/admin/builder/preview', { method: 'POST', body: { spec: wire } })
  } catch {
    // An older question that failed says nothing about the newer one still waiting.
    if (asked !== wire) return
    asked = null
    if (mounted) previewFailed.value = true
    return
  }
  if (!mounted || asked !== wire) return
  previewFailed.value = false
  answered.value = answer.errors
  keyStatus.value = answer.keyStatus
  if (answer.graph) {
    graph.value = answer.graph
    graphOld.value = false
  } else graphOld.value = !!graph.value
  if (sameWire(toWire(spec.value, { creating: creating.value }), wire)) {
    spec.value = loadSpec(answer.spec)
    asked = toWire(spec.value, { creating: creating.value })
  } else {
    asked = null
    await preview()
  }
}
const update = (next) => { spec.value = next }
function selectStep(id) {
  step.value = Number(id)
  preview()
}
</script>

<template>
  <div v-if="viewOnly" class="flex flex-col gap-4">
    <UiAlert>{{ viewOnly }}</UiAlert>
    <UiPanel title="Sơ đồ các bước">
      <FlowDiagram v-if="graph" :graph="graph" direction="right" />
      <template #footer>
        <span></span>
        <UiButton @click="navigate('admin')">Về danh sách</UiButton>
      </template>
    </UiPanel>
  </div>

  <div v-else-if="spec && catalog" class="flex flex-col gap-4">
    <UiFormSteps :steps="steps" :current="String(step)" @select="selectStep" />
    <UiAlert v-if="previewFailed">Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn chuyển bước.</UiAlert>
    <div class="grid items-start gap-4 lg:grid-cols-3">
      <div class="flex min-w-0 flex-col gap-4 lg:col-span-2">
        <UiAlert v-if="unplaced.length" tone="error">
          <ul class="flex flex-col gap-1">
            <li v-for="e in unplaced" :key="`${e.field}|${e.message}`">{{ e.message }}</li>
          </ul>
        </UiAlert>
        <component :is="STEPS[step - 1]" :spec="spec" :catalog="catalog" :errors="stepErrors" :creating="creating" :key-status="keyStatus" :user-roles="userRoles" @update="update" @preview="preview" />
        <div class="flex items-center justify-between gap-2">
          <UiButton :disabled="step === 1" @click="selectStep(step - 1)">Bước trước</UiButton>
          <UiButton :disabled="step === STEPS.length" @click="selectStep(step + 1)">Bước sau</UiButton>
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
  </div>

  <UiPanel v-else>
    <p>{{ busy ? 'Đang mở…' : 'Không mở được trình thiết kế.' }}</p>
    <UiButton class="mt-4" @click="navigate('admin')">Về danh sách</UiButton>
  </UiPanel>
</template>
