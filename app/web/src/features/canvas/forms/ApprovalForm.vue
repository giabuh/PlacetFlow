<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Approval, single-gate approval and staff blocks: who acts, then the decisions (approval) or the fields to fill (staff). -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import { T, t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { availableVars } from '../model/sentences.ts'
import { roleChoices } from '../model/managers.ts'
import { DECISION_ORDER } from '../model/contract.ts'
import FormBuilder from '../components/FormBuilder.vue'
import { KINDS } from '../model/form-fields.ts'
import { datGoiSo } from '../model/cong-khai.ts'
import { titleOf } from '../model/blocks.ts'
import { approvalSentence } from '../model/summary.ts'
import { UNNAMED_FIELD } from '../model/labels.ts'
import ApprovalValues from './ApprovalValues.vue'
import { labelsFor } from '../model/label-ctx.ts'
import { eligibleOutputs, resultOutput } from './approval-result.ts'
import HeadNote from '../components/HeadNote.vue'
import { headGaps, headOps, isHead } from '../model/head.ts'
import GroupPicker from './GroupPicker.vue'
import ReadsField from './ReadsField.vue'
import VariablePicker from './VariablePicker.vue'
import type { ApprovalNode, ApprovalTaskNode, CanvasDecision, StaffNode } from '../model/types.ts'
import { formProps, type FocusableEl, type FocusTarget, type FormProps } from './form-props.ts'

type ApprovalValue =
  | { from: 'custom'; code: string | number; label?: string; var?: never }
  | { from: 'group'; code: string; label?: string; var?: never }
  | { from: 'choice'; code: string; field: string; label?: string; var?: never }
  | { from: 'data'; var: string; label?: string; code?: undefined }

type ApprovalOutput = { values?: ApprovalValue[] }

const props = defineProps({ ...formProps as FormProps<ApprovalNode | ApprovalTaskNode | StaffNode>, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const builder = ref(false)
const whoBox = ref<HTMLElement | null>(null)
const whoFixed = ref<HTMLInputElement | null>(null)
const groupPicker = ref<{ focusFirst?: () => void } | null>(null)
const resultSelect = ref<FocusableEl | null>(null)
const readsField = ref<{ focus: () => void } | null>(null)
const sentence = computed(() => approvalSentence(props.node as ApprovalNode | ApprovalTaskNode, props.graph, props.catalog))
const id = computed(() => props.node.id)
const eligible = computed(() => eligibleOutputs(props.graph, props.catalog, props.dataMap, props.node.id))
// groupFrom naming an output of a value table means "by rule result"; any other name is a lookup column.
const resultOut = computed(() => resultOutput(props.graph, props.node.props.groupFrom) as ApprovalOutput)
const usable = computed(() => eligible.value.some((e) => e.name === props.node.props.groupFrom))
// A stored result that is no longer eligible stays listed under its own label.
const resultOptions = computed(() => (usable.value ? eligible.value : [...eligible.value, { name: props.node.props.groupFrom!, label: labelsFor(props.graph, props.catalog)(props.node.props.groupFrom!) }]).map((e) => ({ value: e.name, label: e.label })))
const byResult = computed(() => !!resultOut.value)
const byHead = computed(() => isHead(props.graph, props.node.props.groupFrom))
const headless = computed(() => headGaps(props.catalog).some((g) => g.stop))
const fromColumn = computed(() => props.node.props.groupFrom !== null && !byResult.value && !byHead.value)
const whyNot = ref('')
function chooseHead() {
  const ops = headOps(props.graph, props.catalog, id.value)
  if (ops) emit('ops', ops)
  else whyNot.value = `${T('quyTrinh')} đã tra đủ số nguồn dữ liệu cho phép. Bỏ bớt một nguồn ở khối Tra dữ liệu trước.`
}
const set = (path: string, value: unknown) => ({ op: 'setProps', id: id.value, path: `props.${path}`, value })
// Columns a lookup can name approvers from (<lookup>_<column>, listed in the source's cot_nhom_duyet) that every path to this block has filled.
const names = computed(() => new Set(props.graph.lookups.flatMap((l) => (props.catalog.sources!.find((s) => s.view === l.view)?.cot_nhom_duyet ?? []).map((c) => `${l.name}_${c}`))))
const columns = computed(() => availableVars(props.graph, props.catalog, props.dataMap, id.value).filter((v) => names.value.has(v.id) && !isHead(props.graph, v.id)))
const decisionOn = (d: CanvasDecision) => (props.node as ApprovalNode | ApprovalTaskNode).props.decisions.includes(d)
function decide(d: CanvasDecision, on: boolean) {
  const decisions = DECISION_ORDER.filter((x) => x === 'duyet' || (x === d ? on : decisionOn(x as CanvasDecision)))
  const edges = on ? [] : props.graph.edges.filter((e) => e.source === id.value && e.port === d).map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, set('decisions', decisions)])
}

const focusGroups = computed(() => props.focusTarget?.section === 'groups' && !fromColumn.value && !byResult.value && !byHead.value)
const focusReads = computed(() => props.focusTarget?.section === 'reads')
const focusWho = computed(() => Boolean(props.focusTarget?.section) && !focusReads.value)

async function applyFocus() {
  const sec = props.focusTarget?.section
  if (!sec) return
  await nextTick()
  await nextTick()
  if (focusReads.value) { readsField.value?.focus(); return }
  whoBox.value?.scrollIntoView?.({ block: 'center' })
  if (sec === 'groups' && !fromColumn.value && !byResult.value) groupPicker.value?.focusFirst?.()
  else if (sec === 'result' && byResult.value) resultSelect.value?.focus?.()
  else whoFixed.value?.focus?.()
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="focusTarget?.title" class="rounded-card border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <p v-if="node.kind !== 'staff'" id="i-appr-sentence" class="rounded-card bg-canvas p-3 text-body">{{ sentence }}</p>
    <fieldset ref="whoBox" class="flex flex-col gap-2" :class="focusWho && 'rounded-card border border-blue bg-blue-tint/35 p-3'">
      <legend class="text-small font-medium">Ai duyệt</legend>
      <label class="flex items-center gap-2 text-body" :class="headless && !byHead && 'text-fog'">
        <input id="i-who-head" type="radio" name="i-who" :checked="byHead" :disabled="headless && !byHead" @change="chooseHead" />
        Trưởng {{ t('donVi') }} của {{ t('nguoiGui') }}
      </label>
      <HeadNote :catalog="catalog" :chosen="byHead" />
      <p v-if="whyNot" class="pl-6 text-small text-red-deep" role="alert">{{ whyNot }}</p>
      <label class="flex items-center gap-2 text-body">
        <input ref="whoFixed" id="i-who-fixed" :data-autofocus="focusWho && !focusGroups && !(focusTarget?.section === 'result' && byResult) ? '' : undefined" type="radio" name="i-who" :checked="!fromColumn && !byResult && !byHead" @change="emit('ops', [set('groupFrom', null)])" />
        Một nhóm
      </label>
      <label class="flex items-center gap-2 text-body">
        <input id="i-who-from" type="radio" name="i-who" :aria-describedby="!columns.length && !fromColumn ? 'i-who-from-why' : undefined" :checked="fromColumn" :disabled="!columns.length && !fromColumn"
          @change="emit('ops', [set('groupFrom', columns[0].id), set('groups', null)])" />
        Theo dữ liệu khác
      </label>
      <p v-if="!columns.length && !fromColumn" id="i-who-from-why" class="pl-6 text-small text-fog">Cần một bước Tra dữ liệu có cột {{ t('nguoiDuyet') }} đứng trước bước này.</p>
      <label v-if="eligible.length || byResult" class="flex items-center gap-2 text-body">
        <input id="i-who-result" type="radio" name="i-who" :checked="byResult" @change="emit('ops', [set('groupFrom', eligible[0].name), set('groups', null)])" />
        Theo kết quả Quy tắc tính
      </label>
      <template v-if="byResult">
        <UiField id="i-who-result-out" label="Kết quả Quy tắc tính">
          <UiSelect ref="resultSelect" id="i-who-result-out" :autofocus="focusTarget?.section === 'result'" aria-label="Kết quả Quy tắc tính" :options="resultOptions" :model-value="node.props.groupFrom as string" @update:model-value="emit('ops', [set('groupFrom', $event)])" />
        </UiField>
        <p v-if="!usable" id="i-who-result-bad" class="text-small text-red-deep">{{ `Kết quả này không còn dùng được để chọn ${t('nguoiDuyet')}.` }}</p>
        <ApprovalValues :output="resultOut" :graph="graph" :catalog="catalog" />
      </template>
      <GroupPicker v-else-if="!fromColumn && !byHead" ref="groupPicker" id-prefix="i-grp" legend="Nhóm" :autofocus-first="focusGroups" :choices="roleChoices(catalog.roles)" :model-value="node.props.groups ?? []"
        @change="emit('ops', [set('groups', $event.length ? $event : null)])" />
      <UiField v-else-if="fromColumn" id="i-from" label="Cột dữ liệu">
        <VariablePicker id="i-from" label="Cột dữ liệu" :vars="columns" :model-value="node.props.groupFrom" @update:model-value="emit('ops', [set('groupFrom', $event)])" />
      </UiField>
    </fieldset>
    <ReadsField ref="readsField" :graph="graph" :node="node" :catalog="catalog" :highlight="focusReads" @ops="emit('ops', $event)" />
    <template v-if="node.kind === 'approval'">
      <label class="flex items-center gap-2 text-body">
        <input id="i-dec-tu-choi" type="checkbox" :checked="decisionOn('tu-choi')" @change="decide('tu-choi', ($event.target as HTMLInputElement).checked)" />
        Cho phép từ chối
      </label>
      <label class="flex items-center gap-2 text-body">
        <input id="i-dec-bo-sung" type="checkbox" :checked="decisionOn('bo-sung')" @change="decide('bo-sung', ($event.target as HTMLInputElement).checked)" />
        Cho phép yêu cầu bổ sung
      </label>
    </template>
    <div v-if="node.kind !== 'staff'" class="flex flex-col gap-1">
      <label class="flex items-center gap-2 text-body">
        <input id="i-confirm" type="checkbox" :checked="node.props.confirm === 'passkey'" @change="emit('ops', [set('confirm', ($event.target as HTMLInputElement).checked ? 'passkey' : null)])" />
        Yêu cầu xác nhận bằng vân tay / Face ID (passkey)
      </label>
      <small class="text-micro text-fog">{{ T('nguoiDuyet') }} cần đăng ký passkey trên thiết bị của mình.</small>
    </div>
    <label v-if="node.kind !== 'staff'" class="flex items-center gap-2 text-body">
      <input id="i-exc" type="checkbox" :checked="node.props.exceptionNote" @change="emit('ops', [set('exceptionNote', ($event.target as HTMLInputElement).checked)])" />
      Ghi lý do khi duyệt ngoại lệ
    </label>
    <div v-if="node.kind === 'staff'" class="flex flex-col gap-2">
      <div class="flex flex-col gap-1">
        <label class="flex items-center gap-2 text-body">
          <input id="i-goi-so" type="checkbox" :checked="!!node.props.dispatch" @change="emit('ops', datGoiSo(node, ($event.target as HTMLInputElement).checked))" />
          Gọi theo số thứ tự
        </label>
        <small class="text-micro text-fog">{{ `Việc của bước này vào hàng chờ; nhân viên bấm “Gọi số tiếp theo” ở trang Gọi số thay vì mở ${T('hopViec')}.` }}</small>
      </div>
      <h3 class="text-small font-semibold">{{ `Biểu mẫu ${node.name?.trim() ? node.name : titleOf(node.kind)}` }}</h3>
      <ul class="flex flex-col gap-1 text-body">
        <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span></li>
      </ul>
      <div><UiButton id="i-open-staff-builder" variant="primary" @click="builder = true">Mở trình tạo biểu mẫu</UiButton></div>
      <FormBuilder :open="builder" :title="`Biểu mẫu ${node.name?.trim() ? node.name : titleOf(node.kind)}`" no-file no-meaning :graph="graph" :node="node" :findings="findings" @ops="emit('ops', $event)" @close="builder = false" />
    </div>
  </div>
</template>
