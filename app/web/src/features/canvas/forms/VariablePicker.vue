<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Picks one variable from those available at a block, listed under their source's heading; the headings cannot be chosen. -->
<script setup>
import { computed } from 'vue'
import UiSelect from '../../../ui/UiSelect.vue'

const props = defineProps({
  id: { type: String, required: true },
  vars: { type: Array, required: true },
  modelValue: { type: String, default: '' },
  kind: { type: String, default: '' },
  label: { type: String, default: 'Biến' },
})
const emit = defineEmits(['update:modelValue'])
const options = computed(() => {
  const list = props.vars.filter((v) => !props.kind || v.kind === props.kind)
  const out = []
  for (const g of [...new Set(list.map((v) => v.group))]) {
    out.push({ value: `group:${g}`, label: g, disabled: true })
    for (const v of list.filter((x) => x.group === g)) out.push({ value: v.id, label: v.label })
  }
  // A variable that is no longer available stays visible so the row can still be read and replaced.
  if (props.modelValue && !list.some((v) => v.id === props.modelValue)) out.push({ value: props.modelValue, label: `${props.modelValue} (không còn dùng được)` })
  return out
})
</script>

<template>
  <UiSelect :id="id" compact :aria-label="label" :options="options" :model-value="modelValue" placeholder="Chọn dữ liệu" @update:model-value="emit('update:modelValue', $event)" />
</template>
