<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A checkbox list of groups. Emits the new list of codes in the order of `choices`. -->
<script setup>
const props = defineProps({ choices: { type: Array, default: () => [] }, modelValue: { type: Array, default: () => [] }, idPrefix: { type: String, required: true }, legend: { type: String, required: true }, grid: Boolean })
const emit = defineEmits(['change'])
const toggle = (ma, on) => emit('change', props.choices.map((r) => r.ma).filter((m) => (m === ma ? on : props.modelValue.includes(m))))
</script>

<template>
  <fieldset :class="grid ? 'grid grid-cols-2 gap-x-4 gap-y-1.5' : 'flex flex-col gap-1.5'">
    <legend :class="grid && 'col-span-2'" class="text-small font-medium">{{ legend }}</legend>
    <label v-for="r in choices" :key="r.ma" class="flex items-center gap-2 text-body">
      <input :id="`${idPrefix}-${r.ma}`" type="checkbox" :checked="modelValue.includes(r.ma)" @change="toggle(r.ma, $event.target.checked)" />
      {{ r.ten }}
    </label>
  </fieldset>
</template>
