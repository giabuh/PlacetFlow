<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One condition as words: [variable] [operator] [value or another variable]. Shared by branch rows and rule sentences. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { input } from '../../../ui/classes.ts'
import { OP_WORDS, comparable } from '../model/sentences.ts'
import type { AvailableVar, RuleCondition } from '../model/types.ts'
import type { FocusableEl } from './form-props.ts'
import VariablePicker from './VariablePicker.vue'

// `inline` keeps the whole condition on one line (no wrapping) for the rule popup; the before and after slots sit on that line.
const props = defineProps({
  id: { type: String, required: true },
  cond: { type: Object as PropType<RuleCondition>, required: true },
  vars: { type: Array as PropType<AvailableVar[]>, required: true },
  pick: { type: Array as PropType<AvailableVar[] | null>, default: null },
  labelOf: { type: Function as PropType<((id: string) => string) | null>, default: null },
  inline: { type: Boolean, default: false },
  autofocusPart: { type: String, default: '' },
})
const emit = defineEmits(['change'])
const varRef = ref<FocusableEl | null>(null)
const rawRef = ref<HTMLInputElement | null>(null)
const refRef = ref<FocusableEl | null>(null)
const valueRef = ref<FocusableEl | null>(null)
function focus(part = 'var') {
  if (part === 'raw' || ('raw' in props.cond && part === 'value')) {
    return (rawRef.value ?? varRef.value)?.focus?.()
  }
  if (part === 'value') {
    return (valueRef.value ?? refRef.value ?? rawRef.value ?? varRef.value)?.focus?.()
  }
  return varRef.value?.focus?.()
}
defineExpose({ focus })

// Yes or no is one choice, not a comparison: what a lookup found, or a true or false.
const BOOLS = computed(() => (props.cond.var.endsWith('_found') ? ['Có', 'Không có'] : ['Đúng', 'Sai']).map((label, i) => ({ value: String(!i), label })))
const yes = computed(() => (props.cond.value === '' || props.cond.value === undefined ? '' : String((props.cond.op === '!=') !== props.cond.value)))
const BLANK: Record<string, string | number | boolean> = { string: '', number: '', boolean: true }
const kindOf = (id: string) => props.vars.find((v) => v.id === id)?.kind ?? 'string'
// Data no longer available keeps the kind its stored condition implies, so its operator is not hidden.
const kind = computed(() => props.vars.find((v) => v.id === props.cond.var)?.kind ?? (typeof props.cond.value === 'number' ? 'number' : typeof props.cond.value === 'boolean' ? 'boolean' : 'string'))
const ops = computed(() => (kind.value === 'number' ? Object.keys(OP_WORDS) : ['==', '!=']).map((o) => ({ value: o, label: OP_WORDS[o as keyof typeof OP_WORDS] })))
const other = computed(() => props.vars.find((v) => v.id !== props.cond.var && v.kind === kind.value))
const row = computed(() => (props.inline ? 'flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto [&>*]:shrink-0' : 'flex min-w-0 flex-wrap items-center gap-2'))
const grow = computed(() => (props.inline ? 'min-w-32 flex-1 basis-32 shrink!' : ''))
const choices = computed(() => props.vars.find((v) => v.id === props.cond.var)?.choices)
// A stored value outside the known set (e.g. removed from the list) stays selectable, marked as deleted.
const gone = computed(() => !!choices.value && !!props.cond.value && !('raw' in props.cond) && !('ref' in props.cond) && !choices.value.some((c) => c.value === props.cond.value))
const valueOptions = computed(() => (gone.value ? [...choices.value!, { value: props.cond.value as string | number, label: 'Giá trị đã bị xoá' }] : choices.value) as { value: string | number; label: string }[] | undefined)
const start = (id: string) => { const v = props.vars.find((x) => x.id === id); return v?.choices ? v.choices[0].value : BLANK[kindOf(id)] }
// The data picker offers `pick` (default all); the current data stays listed so an old condition can be read and switched.
const current = computed(() => props.vars.find((v) => v.id === props.cond.var))
const offered = computed(() => { const p = props.pick ?? props.vars; return current.value && !p.includes(current.value) ? [...p, current.value] : p })
const stale = computed(() => current.value && !comparable(current.value))
const warn = computed(() => {
  const c = props.cond
  if (stale.value) return `“${current.value!.label}” là chữ tự do: quy tắc này gần như không bao giờ khớp. Hãy chọn dữ liệu khác.`
  if ('raw' in c || 'ref' in c) return ''
  if (gone.value) return 'Giá trị này đã bị xoá khỏi danh sách: hãy chọn lại.'
  return c.value === '' ? 'So với giá trị nào?' : ''
})
// Typing the value answers the question under it. The line keeps its room then: everything below would move up under the pointer between
// pressing and letting go of the mouse, and the click would be lost.
const held = ref(false)
const KIND_WORD: Record<string, string> = { number: 'số', string: 'chữ', boolean: 'đúng/sai' }
const noOther = computed(() => (!isRef.value && !other.value ? `Không có dữ liệu ${KIND_WORD[kind.value]} nào khác để so` : undefined))
const isRef = computed(() => 'ref' in props.cond)
function toRef(on: boolean) {
  const { var: v, op } = props.cond
  emit('change', on ? { var: v, op, ref: other.value!.id } : { var: v, op, value: start(v) })
}
function setValue(raw: string) {
  if (kind.value === 'boolean') return emit('change', { ...props.cond, op: '==', value: raw === 'true' })
  const value = kind.value === 'number' ? Number(raw) : raw
  if (kind.value !== 'number' || (raw.trim() !== '' && Number.isFinite(value))) emit('change', { ...props.cond, value })
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1">
  <div v-if="'raw' in cond" :class="row">
    <slot name="before" />
    <VariablePicker ref="varRef" :id="`${id}-var`" :autofocus="autofocusPart === 'var'" :label-of="labelOf" :vars="offered" :model-value="cond.var" @update:model-value="emit('change', { var: $event, op: '==', value: start($event) })" />
    <input ref="rawRef" :id="`${id}-raw`" :data-autofocus="autofocusPart === 'raw' || autofocusPart === 'value' ? '' : undefined" maxlength="2000" aria-label="Điều kiện viết tay" :class="[input, grow]" :value="cond.raw" @change="emit('change', { ...cond, raw: ($event.target as HTMLInputElement).value })" />
    <slot name="after" />
  </div>
  <div v-else :class="row">
    <slot name="before" />
    <VariablePicker ref="varRef" :id="`${id}-var`" :autofocus="autofocusPart === 'var'" :label-of="labelOf" :vars="offered" :model-value="cond.var" @update:model-value="emit('change', { var: $event, op: '==', value: start($event) })" />
    <UiSelect v-if="kind !== 'boolean' || isRef" :id="`${id}-op`" aria-label="So sánh" :options="ops" :model-value="cond.op" @update:model-value="emit('change', { ...cond, op: $event })" />
    <VariablePicker v-if="isRef" ref="refRef" :id="`${id}-ref`" :autofocus="autofocusPart === 'value'" :label-of="labelOf" label="Dữ liệu so sánh" :vars="vars.filter((v) => v.id !== cond.var)" :kind="kind" :model-value="cond.ref" @update:model-value="emit('change', { ...cond, ref: $event })" />
    <UiSelect v-else-if="kind === 'boolean'" ref="valueRef" :id="`${id}-value`" :autofocus="autofocusPart === 'value'" aria-label="Giá trị" :options="BOOLS" :model-value="yes" @update:model-value="setValue" />
    <UiSelect v-else-if="valueOptions" ref="valueRef" :id="`${id}-value`" :autofocus="autofocusPart === 'value'" aria-label="Giá trị" placeholder="Chọn giá trị" :class="inline ? 'min-w-32 flex-1 basis-32' : ''" :options="valueOptions" :model-value="cond.value as string | number" @update:model-value="setValue" />
    <input v-else ref="valueRef" :id="`${id}-value`" :data-autofocus="autofocusPart === 'value' ? '' : undefined" maxlength="2000" aria-label="Giá trị" :class="[input, grow]" :type="kind === 'number' ? 'number' : 'text'" :value="cond.value" @focus="held = !!warn" @change="setValue(($event.target as HTMLInputElement).value)" />
    <label v-if="kind !== 'boolean' || isRef" class="flex items-center gap-1 text-small" :class="inline ? 'whitespace-nowrap' : ''" :title="noOther">
      <input :id="`${id}-isref`" type="checkbox" :checked="isRef" :disabled="!isRef && !other" :aria-label="noOther ? `So với dữ liệu khác. ${noOther}` : undefined" @change="toRef(($event.target as HTMLInputElement).checked)" />
      So với dữ liệu khác
    </label>
    <slot name="after" />
  </div>
  <p v-if="warn || held" :id="`${id}-warn`" class="text-small" :class="stale || gone ? 'text-red-deep' : 'text-amber'">{{ warn || '\u00a0' }}</p>
  </div>
</template>
