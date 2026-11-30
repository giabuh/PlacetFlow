<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Branch block: rows of conditions, each leading to its own exit, and the optional exit for everything else. -->
<script setup lang="ts">
// @ts-nocheck
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.ts'
import { nextId } from '../model/contract.ts'
import { branchWord } from '../model/labels.ts'
import { labelsFor } from '../model/label-ctx.ts'
import { availableVars, comparable } from '../model/sentences.ts'
import CondEditor from './CondEditor.vue'
import FreeTextTip from './FreeTextTip.vue'
import { formProps } from './form-props.ts'

const props = defineProps({ ...formProps, focusTarget: { type: Object, default: null } })
const emit = defineEmits(['ops'])
const vars = computed(() => availableVars(props.graph, props.catalog, props.dataMap, props.node.id))
const pick = computed(() => vars.value.filter(comparable))
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const rows = computed(() => props.node.props.rows)
const BLANK = { string: '', number: 0, boolean: true }
const rowsOp = (list) => ({ op: 'setProps', id: props.node.id, path: 'props.rows', value: list })
const edit = (r, fn) => emit('ops', [rowsOp(rows.value.map((x, k) => (k === r ? fn(x) : x)))])
const cond = (r, c, next) => edit(r, (x) => ({ ...x, when: x.when.map((y, k) => (k === c ? next : y)) }))
const fresh = () => ({ var: pick.value[0].id, op: '==', value: BLANK[pick.value[0].kind] })

// Data-identity ref maps keyed strictly by row.id (never array index).
const rowRefs = new Map()
const condRefs = new Map()
const reasonRefs = new Map()
const addOtherwiseBtn = ref(null)
const bindRef = (map, key, el) => { if (el) map.set(key, el); else map.delete(key) }
const focusEl = (el) => { el?.focus?.() ?? el?.$el?.focus?.() }

const resolvedTarget = computed(() => {
  const target = props.focusTarget
  if (!target) return null
  if (target.focusPart === 'otherwise') return { kind: 'otherwise' }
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

const isTargetRow = (id) => Boolean(resolvedTarget.value?.rowId && resolvedTarget.value.rowId === id)
const condAutofocus = (rowId, k) => (resolvedTarget.value?.kind === 'cond' && resolvedTarget.value.rowId === rowId && resolvedTarget.value.condIdx === k ? resolvedTarget.value.condPart : '')
const reasonAutofocus = (rowId) => resolvedTarget.value?.kind === 'reason' && resolvedTarget.value.rowId === rowId
const otherwiseAutofocus = computed(() => resolvedTarget.value?.kind === 'otherwise')

async function applyFocus() {
  const target = resolvedTarget.value
  if (!target) return
  await nextTick()
  await nextTick()
  if (target.kind === 'otherwise') {
    const el = addOtherwiseBtn.value?.$el ?? addOtherwiseBtn.value
    el?.scrollIntoView?.({ block: 'center' })
    focusEl(addOtherwiseBtn.value)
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
}
function dropRow(i) {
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
      class="flex flex-col gap-3 rounded-card border p-3" :class="isTargetRow(row.id) ? 'border-blue bg-blue-tint/40' : 'border-ash'">
      <h3 class="text-small font-semibold">{{ branchWord(r) }}</h3>
      <div v-for="(c, k) in row.when" :key="k" class="flex min-w-0 flex-col gap-2 border-b border-ash pb-3">
        <p class="text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</p>
        <CondEditor :ref="(el) => bindRef(condRefs, `${row.id}:${k}`, el)" :id="`i-b${r}-c${k}`" :autofocus-part="condAutofocus(row.id, k)" :cond="c" :vars="vars" :pick="pick" :label-of="labelOf" @change="cond(r, k, $event)" />
        <div>
          <UiButton :id="`i-b${r}-c${k}-del`" variant="link-danger" :disabled="row.when.length < 2" :aria-label="`Bỏ điều kiện ${k + 1} của nhánh ${r + 1}`"
            @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))">Bỏ điều kiện</UiButton>
        </div>
      </div>
      <div>
        <UiButton :id="`i-b${r}-c-add`" :disabled="!pick.length || row.when.length >= 10" @click="edit(r, (x) => ({ ...x, when: [...x.when, fresh()] }))">Thêm điều kiện</UiButton>
      </div>
      <label class="flex min-w-0 flex-col gap-1.5 text-small font-semibold" :for="`i-b${r}-reason`">
        Lý do chuyển cấp
        <input :ref="(el) => bindRef(reasonRefs, row.id, el)" :id="`i-b${r}-reason`" :data-autofocus="reasonAutofocus(row.id) ? '' : undefined" maxlength="2000" :class="control" :value="row.reason" @change="edit(r, (x) => ({ ...x, reason: $event.target.value }))" />
      </label>
      <div><UiButton :id="`i-b${r}-del`" variant="link-danger" :aria-label="`Bỏ nhánh ${r + 1}`" @click="dropRow(r)">Bỏ nhánh</UiButton></div>
    </div>
    <div><UiButton id="i-b-add" :disabled="!pick.length || rows.length >= 50" @click="addRow">Thêm nhánh</UiButton></div>
    <div v-if="node.props.otherwise" id="i-b-otherwise" class="rounded-card border border-ash p-3 text-small font-semibold">Còn lại</div>
    <div v-else><UiButton ref="addOtherwiseBtn" id="i-b-add-otherwise" :data-autofocus="otherwiseAutofocus ? '' : undefined" @click="addOtherwise">Thêm nhánh Còn lại</UiButton></div>
  </div>
</template>
