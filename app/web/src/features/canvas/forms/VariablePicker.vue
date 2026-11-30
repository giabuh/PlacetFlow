<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Picks one variable from those available at a block, listed under their source's heading; the headings cannot be chosen. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { STALE } from '../model/labels.ts'
import type { AvailableVar } from '../model/types.ts'
import type { FocusableEl } from './form-props.ts'

const props = defineProps({
  id: { type: String, required: true },
  vars: { type: Array as PropType<AvailableVar[]>, required: true },
  modelValue: { type: String as PropType<string | null>, default: '' },
  kind: { type: String, default: '' },
  label: { type: String, default: 'Dữ liệu' },
  // (id) => label, to read a value that is no longer offered; without it (or when it cannot resolve the id) the value reads STALE.
  labelOf: { type: Function as PropType<((id: string) => string) | null>, default: null },
  autofocus: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])
const sel = ref<FocusableEl | null>(null)
defineExpose({
  focus: () => sel.value?.focus?.(),
  scrollIntoView: (opts?: boolean | ScrollIntoViewOptions) => sel.value?.scrollIntoView?.(opts),
})
const options = computed(() => {
  const list = props.vars.filter((v) => !props.kind || v.kind === props.kind)
  const out: { value: string; label: string; disabled?: boolean }[] = []
  for (const g of [...new Set(list.map((v) => v.group))]) {
    out.push({ value: `group:${g}`, label: g, disabled: true })
    for (const v of list.filter((x) => x.group === g)) out.push({ value: v.id, label: v.label })
  }
  // Data that is no longer available stays visible so the row can still be read and replaced.
  if (props.modelValue && !list.some((v) => v.id === props.modelValue)) {
    const known = props.labelOf?.(props.modelValue)
    out.push({ value: props.modelValue, label: known && known !== STALE ? `${known} (không còn dùng được)` : STALE })
  }
  return out
})
</script>

<template>
  <UiSelect ref="sel" :id="id" compact :autofocus="autofocus" :aria-label="label" :options="options" :model-value="modelValue as string | undefined" placeholder="Chọn dữ liệu" @update:model-value="emit('update:modelValue', $event)" />
</template>
