<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A checkbox list of groups. Emits the new list of codes in the order of `choices`. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import type { CanvasCatalogRole } from '../model/types.ts'

const props = defineProps({
  choices: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  modelValue: { type: Array as PropType<string[]>, default: () => [] },
  idPrefix: { type: String, required: true },
  legend: { type: String, required: true },
  grid: Boolean,
  highlight: Boolean,
  autofocusFirst: Boolean,
})
const emit = defineEmits(['change'])
const root = ref<HTMLElement | null>(null)
const boxes = new Map<string, HTMLInputElement>()
const setBox = (ma: string, el: unknown) => { if (el) boxes.set(ma, el as HTMLInputElement); else boxes.delete(ma) }
const toggle = (ma: string, on: boolean) => emit('change', props.choices.map((r) => r.ma).filter((m) => (m === ma ? on : props.modelValue.includes(m))))
defineExpose({
  focusFirst() {
    const first = props.choices[0] ? boxes.get(props.choices[0].ma) : null
    root.value?.scrollIntoView?.({ block: 'center' })
    first?.focus?.()
  },
})
</script>

<template>
  <fieldset ref="root" :class="[grid ? 'grid grid-cols-2 gap-x-4 gap-y-1.5' : 'flex flex-col gap-1.5', highlight && 'rounded-card border border-blue bg-blue-tint/50 p-3']">
    <legend :class="grid && 'col-span-2'" class="text-small font-medium">{{ legend }}</legend>
    <label v-for="(r, i) in choices" :key="r.ma" class="flex items-center gap-2 text-body">
      <input :ref="(el) => setBox(r.ma, el)" :id="`${idPrefix}-${r.ma}`" :data-autofocus="autofocusFirst && i === 0 ? '' : undefined" type="checkbox" :checked="modelValue.includes(r.ma)" @change="toggle(r.ma, ($event.target as HTMLInputElement).checked)" />
      {{ r.ten }}
    </label>
  </fieldset>
</template>
