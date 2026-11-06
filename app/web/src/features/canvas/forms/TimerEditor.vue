<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Time limit of a block: off, or a whole number of minutes, hours or days written as an ISO duration. -->
<script setup>
import { computed } from 'vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { partId, usedIds } from '../model/contract.js'
import { setTimerOps } from '../model/ops.js'

const props = defineProps({ graph: { type: Object, required: true }, node: { type: Object, required: true } })
const emit = defineEmits(['ops'])
const UNITS = [{ value: 'M', label: 'phút' }, { value: 'H', label: 'giờ' }, { value: 'D', label: 'ngày' }]
const iso = (n, unit) => (unit === 'D' ? `P${n}D` : `PT${n}${unit}`)
// shortcut: an imported duration like PT1H30M reads as empty here, and is replaced on the next edit; upgrade when imports need it kept.
const parsed = computed(() => {
  const m = /^(?:PT(\d+)([MH])|P(\d+)D)$/.exec(props.node.timer?.duration ?? '')
  return m ? { n: m[1] ?? m[3], unit: m[2] ?? 'D' } : { n: '', unit: 'D' }
})
// A refused number is put back in the input, so it never shows a value the block does not hold.
function set(n, unit, input) {
  if (/^[1-9]\d{0,5}$/.test(String(n))) emit('ops', setTimerOps(props.node, { ...props.node.timer, duration: iso(n, unit) }))
  else if (input) input.value = parsed.value.n
}
function toggle(on) {
  if (!on) return emit('ops', setTimerOps(props.node, null))
  emit('ops', setTimerOps(props.node, { id: partId(props.node.id, 'Timer', usedIds(props.graph)), duration: iso(1, 'D'), edge: null }))
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <label class="flex items-center gap-2 text-body">
      <input id="i-timer-on" type="checkbox" :checked="node.timer !== null" @change="toggle($event.target.checked)" />
      Giới hạn thời gian
    </label>
    <div v-if="node.timer" class="grid grid-cols-2 gap-3">
      <UiField id="i-timer-n" label="Số">
        <input id="i-timer-n" type="number" min="1" step="1" :class="control" :value="parsed.n" @change="set($event.target.value, parsed.unit, $event.target)" />
      </UiField>
      <UiField id="i-timer-unit" label="Tính theo">
        <select id="i-timer-unit" :class="control" @change="set(parsed.n, $event.target.value)">
          <option v-for="u in UNITS" :key="u.value" :value="u.value" :selected="parsed.unit === u.value">{{ u.label }}</option>
        </select>
      </UiField>
    </div>
  </div>
</template>
