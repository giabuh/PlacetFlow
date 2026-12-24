<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Branch block: rows of conditions, each leading to its own exit, and the optional exit for everything else. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { T, t } from '../../../core/terms.ts'
import WaySelect from '../components/WaySelect.vue'
import { input } from '../../../ui/classes.ts'
import { nextId } from '../model/contract.ts'
import { branchWord } from '../model/labels.ts'
import { labelsFor } from '../model/label-ctx.ts'
import { availableVars, comparable } from '../model/sentences.ts'
import type { BranchNode, CanvasBranchRow, CanvasCondition } from '../model/types.ts'
import CondEditor from './CondEditor.vue'
import FreeTextTip from './FreeTextTip.vue'
import { formProps, type FocusableEl, type FocusTarget, type FormProps } from './form-props.ts'

type CondEditorRef = { focus?: (part?: string) => void }
type ResolvedBranchTarget =
  | { kind: 'otherwise' | 'add'; rowId?: undefined }
  | { kind: 'reason'; rowId: string }
  | { kind: 'cond'; rowId: string; condIdx: number; condPart: string }

const props = defineProps({ ...formProps as FormProps<BranchNode>, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const vars = computed(() => availableVars(props.graph, props.catalog, props.dataMap, props.node.id))
const pick = computed(() => vars.value.filter(comparable))
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const rows = computed(() => props.node.props.rows)
const BLANK: Record<string, string | number | boolean> = { string: '', number: '', boolean: true }
const rowsOp = (list: CanvasBranchRow[]) => ({ op: 'setProps', id: props.node.id, path: 'props.rows', value: list })
const edit = (r: number, fn: (x: CanvasBranchRow) => CanvasBranchRow) => emit('ops', [rowsOp(rows.value.map((x, k) => (k === r ? fn(x) : x)))])
const cond = (r: number, c: number, next: CanvasCondition) => edit(r, (x) => ({ ...x, when: x.when.map((y, k) => (k === c ? next : y)) }))
const fresh = (): CanvasCondition => ({ var: pick.value[0].id, op: '==', value: BLANK[pick.value[0].kind] })

// Data-identity ref maps keyed strictly by row.id (never array index).
const rowRefs = new Map<string, HTMLElement>()
const condRefs = new Map<string, CondEditorRef>()
const reasonRefs = new Map<string, FocusableEl>()
const addOtherwiseBtn = ref<FocusableEl | null>(null)
const addBtn = ref<FocusableEl | null>(null)
const bindRef = <T>(map: Map<string, T>, key: string, el: unknown) => { if (el) map.set(key, el as T); else map.delete(key) }
const focusEl = (el: FocusableEl | null | undefined) => { el?.focus?.() ?? el?.$el?.focus?.() }

const resolvedTarget = computed((): ResolvedBranchTarget | null => {
  const target = props.focusTarget
  if (!target) return null
  if (target.focusPart === 'otherwise' || target.focusPart === 'add') return { kind: target.focusPart }
  const row = target.rowId
    ? rows.value.find((r) => r.id === target.rowId) ?? null
    : target.varName
      ? rows.value.find((r) => r.when.some((c) => c.var === target.varName || c.ref === target.varName)) ?? null
      : null
  if (!row) return null
  if (target.focusPart === 'reason') return { kind: 'reason', rowId: row.id }
  let condIdx = -1
  if (target.focusPart === 'cond-repeat-var' && target.varName) {
    const first = row.when.findIndex((c) => c.var === target.varName)
    const second = first >= 0 ? row.when.findIndex((c, idx) => idx > first && c.var === target.varName) : -1
    condIdx = second >= 0 ? second : first
  } else if (target.varName) {
    condIdx = row.when.findIndex((c) => c.var === target.varName || c.ref === target.varName)
  }
  if (condIdx < 0 && row.when.length) condIdx = 0
  if (condIdx < 0) return { kind: 'reason', rowId: row.id }
  const condPart = target.focusPart === 'cond-value' ? 'value' : 'var'
  return { kind: 'cond', rowId: row.id, condIdx, condPart }
})

const isTargetRow = (id: string) => Boolean(resolvedTarget.value?.rowId && resolvedTarget.value.rowId === id)
const condAutofocus = (rowId: string, k: number) => (resolvedTarget.value?.kind === 'cond' && resolvedTarget.value.rowId === rowId && resolvedTarget.value.condIdx === k ? resolvedTarget.value.condPart : '')
const reasonAutofocus = (rowId: string) => resolvedTarget.value?.kind === 'reason' && resolvedTarget.value.rowId === rowId
const otherwiseAutofocus = computed(() => resolvedTarget.value?.kind === 'otherwise')

async function applyFocus() {
  const target = resolvedTarget.value
  if (!target) return
  await nextTick()
  await nextTick()
  if (target.rowId === undefined) {
    const button = target.kind === 'add' ? addBtn.value : addOtherwiseBtn.value
    ;(button?.$el ?? button)?.scrollIntoView?.({ block: 'center' })
    focusEl(button)
    return
  }
  rowRefs.get(target.rowId)?.scrollIntoView?.({ block: 'center' })
  if (target.kind === 'reason') {
    focusEl(reasonRefs.get(target.rowId))
    return
  }
  condRefs.get(`${target.rowId}:${target.condIdx}`)?.focus?.(target.condPart)
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)

function addRow() {
  const id = nextId(new Set(rows.value.map((r) => r.id)), 'r')
  emit('ops', [rowsOp([...rows.value, { id, when: [fresh()], reason: '' }])])
  void nextTick(() => nextTick(() => {
    rowRefs.get(id)?.scrollIntoView?.({ block: 'nearest' })
    condRefs.get(`${id}:0`)?.focus?.()
  }))
}
function dropRow(i: number) {
  const edges = props.graph.edges.filter((e) => e.source === props.node.id && e.port === rows.value[i].id).map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, rowsOp(rows.value.filter((_, k) => k !== i))])
}
const addOtherwise = () => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.otherwise', value: true }])
</script>

<template>
  <div :data-node-id="node.id" class="flex min-w-0 flex-col gap-4">
    <div v-if="focusTarget?.title" id="i-b-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <FreeTextTip id="i-b-tip" :vars="vars" />
    <div v-for="(row, r) in rows" :key="row.id" :ref="(el) => bindRef(rowRefs, row.id, el)" :data-row-id="row.id"
      class="flex flex-col gap-3 border-l-2 pl-3" :class="isTargetRow(row.id) ? 'border-blue' : 'border-smoke'">
      <h3 class="text-small font-semibold">{{ branchWord(r) }}</h3>
      <div v-for="(c, k) in row.when" :key="k" class="flex min-w-0 flex-col gap-2">
        <p class="text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</p>
        <CondEditor :ref="(el) => bindRef(condRefs, `${row.id}:${k}`, el)" :id="`i-b${r}-c${k}`" :autofocus-part="condAutofocus(row.id, k)" :cond="c" :vars="vars" :pick="pick" :label-of="labelOf" @change="cond(r, k, $event)" />
        <div v-if="row.when.length > 1">
          <UiButton :id="`i-b${r}-c${k}-del`" size="sm" variant="quiet-danger" :aria-label="`Bỏ điều kiện ${k + 1} của trường hợp ${r + 1}`"
            @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))">Bỏ điều kiện</UiButton>
        </div>
      </div>
      <div>
        <UiButton :id="`i-b${r}-c-add`" size="sm" icon="plus" variant="quiet" :disabled="!pick.length || row.when.length >= 10" @click="edit(r, (x) => ({ ...x, when: [...x.when, fresh()] }))">Thêm điều kiện</UiButton>
      </div>
      <WaySelect :graph="graph" :node="node.id" :port="row.id" :when="branchWord(r)" label="thì chuyển tới" @ops="emit('ops', $event)" />
      <UiField :id="`i-b${r}-reason`" label="Lý do (không bắt buộc)" :hint="`${T('nguoiDuyet')} đọc câu này để biết vì sao ${t('hoSo')} đi đường này.`">
        <input :ref="(el) => bindRef(reasonRefs, row.id, el)" :id="`i-b${r}-reason`" :data-autofocus="reasonAutofocus(row.id) ? '' : undefined" maxlength="2000" :class="input" :value="row.reason" @change="edit(r, (x) => ({ ...x, reason: ($event.target as HTMLInputElement).value }))" />
      </UiField>
      <div><UiButton :id="`i-b${r}-del`" size="sm" variant="quiet-danger" :aria-label="`Bỏ trường hợp ${r + 1}`" @click="dropRow(r)">Bỏ trường hợp</UiButton></div>
    </div>
    <p v-if="!pick.length" id="i-b-nodata" class="text-small text-slate">{{ `Chưa có dữ liệu nào để so. Thêm vào biểu mẫu ${t('nguoiGui')} một mục kiểu số, ngày hoặc danh sách chọn.` }}</p>
    <div><UiButton ref="addBtn" id="i-b-add" icon="plus" :disabled="!pick.length || rows.length >= 50" @click="addRow">Thêm trường hợp</UiButton></div>
    <WaySelect v-if="node.props.otherwise" id="i-b-otherwise" :graph="graph" :node="node.id" port="otherwise" when="Các trường hợp còn lại" @ops="emit('ops', $event)" />
    <div v-else><UiButton ref="addOtherwiseBtn" id="i-b-add-otherwise" :data-autofocus="otherwiseAutofocus ? '' : undefined" @click="addOtherwise">Thêm trường hợp Còn lại</UiButton></div>
  </div>
</template>
