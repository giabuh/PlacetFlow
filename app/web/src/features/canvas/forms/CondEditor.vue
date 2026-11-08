<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One condition as words: [variable] [operator] [value or another variable]. Shared by branch rows and rule sentences. -->
<script setup>
import { computed } from 'vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import { OP_WORDS } from '../model/sentences.js'
import VariablePicker from './VariablePicker.vue'

const props = defineProps({ id: { type: String, required: true }, cond: { type: Object, required: true }, vars: { type: Array, required: true }, labelOf: { type: Function, default: null } })
const emit = defineEmits(['change'])
const BOOLS = [{ value: 'true', label: 'Đúng' }, { value: 'false', label: 'Sai' }]
const BLANK = { string: '', number: 0, boolean: true }
const kindOf = (id) => props.vars.find((v) => v.id === id)?.kind ?? 'string'
// Data no longer available keeps the kind its stored condition implies, so its operator is not hidden.
const kind = computed(() => props.vars.find((v) => v.id === props.cond.var)?.kind ?? (typeof props.cond.value === 'number' ? 'number' : typeof props.cond.value === 'boolean' ? 'boolean' : 'string'))
const ops = computed(() => (kind.value === 'number' ? Object.keys(OP_WORDS) : ['==', '!=']).map((o) => ({ value: o, label: OP_WORDS[o] })))
const other = computed(() => props.vars.find((v) => v.id !== props.cond.var && v.kind === kind.value))
const isRef = computed(() => 'ref' in props.cond)
function toRef(on) {
  const { var: v, op } = props.cond
  emit('change', on ? { var: v, op, ref: other.value.id } : { var: v, op, value: BLANK[kind.value] })
}
function setValue(raw) {
  const value = kind.value === 'number' ? Number(raw) : kind.value === 'boolean' ? raw === 'true' : raw
  if (kind.value !== 'number' || (raw.trim() !== '' && Number.isFinite(value))) emit('change', { ...props.cond, value })
}
</script>

<template>
  <div v-if="'raw' in cond" class="flex min-w-0 flex-wrap items-center gap-2">
    <VariablePicker :id="`${id}-var`" :label-of="labelOf" :vars="vars" :model-value="cond.var" @update:model-value="emit('change', { var: $event, op: '==', value: BLANK[kindOf($event)] })" />
    <input :id="`${id}-raw`" maxlength="2000" aria-label="Điều kiện viết tay" :class="control" :value="cond.raw" @change="emit('change', { ...cond, raw: $event.target.value })" />
  </div>
  <div v-else class="flex min-w-0 flex-wrap items-center gap-2">
    <VariablePicker :id="`${id}-var`" :label-of="labelOf" :vars="vars" :model-value="cond.var" @update:model-value="emit('change', { var: $event, op: '==', value: BLANK[kindOf($event)] })" />
    <UiSelect :id="`${id}-op`" compact aria-label="So sánh" :options="ops" :model-value="cond.op" @update:model-value="emit('change', { ...cond, op: $event })" />
    <VariablePicker v-if="isRef" :id="`${id}-ref`" :label-of="labelOf" label="Dữ liệu so sánh" :vars="vars.filter((v) => v.id !== cond.var)" :kind="kind" :model-value="cond.ref" @update:model-value="emit('change', { ...cond, ref: $event })" />
    <UiSelect v-else-if="kind === 'boolean'" :id="`${id}-value`" compact aria-label="Giá trị" :options="BOOLS" :model-value="String(cond.value)" @update:model-value="setValue" />
    <input v-else :id="`${id}-value`" maxlength="2000" aria-label="Giá trị" :class="control" :type="kind === 'number' ? 'number' : 'text'" :value="cond.value" @change="setValue($event.target.value)" />
    <label class="flex items-center gap-1 text-small">
      <input :id="`${id}-isref`" type="checkbox" :checked="isRef" :disabled="!isRef && !other" @change="toRef($event.target.checked)" />
      So với dữ liệu khác
    </label>
  </div>
</template>
