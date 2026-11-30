<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Time limit of a block: off, or a whole number of minutes, hours or days written as an ISO duration. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import { partId, usedIds } from '../model/contract.ts'
import { setTimerOps } from '../model/ops.ts'
import type { CanvasGraph, CanvasNode } from '../model/types.ts'

const props = defineProps({ graph: { type: Object as PropType<CanvasGraph>, required: true }, node: { type: Object as PropType<CanvasNode>, required: true } })
const emit = defineEmits(['ops'])
const toggleRef = ref<HTMLInputElement | null>(null)
const numRef = ref<HTMLInputElement | null>(null)
function focus(part = 'duration') {
  const el = part === 'toggle' || !props.node.timer ? toggleRef.value : (numRef.value ?? toggleRef.value)
  el?.scrollIntoView?.({ block: 'center' })
  el?.focus?.()
}
defineExpose({ focus })
const UNITS = [{ value: 'M', label: 'phút' }, { value: 'H', label: 'giờ' }, { value: 'D', label: 'ngày' }]
const iso = (n: string | number, unit: string) => (unit === 'D' ? `P${n}D` : `PT${n}${unit}`)
// shortcut: an imported duration like PT1H30M reads as empty here, and is replaced on the next edit; upgrade when imports need it kept.
const parsed = computed(() => {
  const m = /^(?:PT(\d+)([MH])|P(\d+)D)$/.exec(props.node.timer?.duration ?? '')
  return m ? { n: m[1] ?? m[3], unit: m[2] ?? 'D' } : { n: '', unit: 'D' }
})
// A refused number is put back in the input, so it never shows a value the block does not hold.
function set(n: string | number, unit: string, input?: HTMLInputElement) {
  if (/^[1-9]\d{0,5}$/.test(String(n))) emit('ops', setTimerOps(props.node, { ...props.node.timer!, duration: iso(n, unit) }))
  else if (input) input.value = parsed.value.n
}
function toggle(on: boolean) {
  if (!on) return emit('ops', setTimerOps(props.node, null))
  emit('ops', setTimerOps(props.node, { id: partId(props.node.id, 'Timer', usedIds(props.graph)), duration: iso(1, 'D'), edge: null }))
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-center gap-2 text-body">
      <input ref="toggleRef" id="i-timer-on" type="checkbox" :checked="node.timer !== null" @change="toggle(($event.target as HTMLInputElement).checked)" />
      Giới hạn thời gian
    </label>
    <div v-if="node.timer" class="grid grid-cols-2 gap-3">
      <UiField id="i-timer-n" label="Số">
        <input ref="numRef" id="i-timer-n" type="number" min="1" step="1" :class="control" :value="parsed.n" @change="set(($event.target as HTMLInputElement).value, parsed.unit, $event.target as HTMLInputElement)" />
      </UiField>
      <UiField id="i-timer-unit" label="Tính theo">
        <UiSelect id="i-timer-unit" compact :options="UNITS" :model-value="parsed.unit" @update:model-value="set(parsed.n, $event)" />
      </UiField>
    </div>
  </div>
</template>
