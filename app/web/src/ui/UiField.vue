<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Label, required mark, hint and error around one form control (passed in the slot, styled with ui/classes.ts). The hint and the
     error are tied to the control with the field's id, so a screen reader reads them with it. With an error, a consumer binds the
     slot prop on its control for the red border: <UiField v-slot="{ attrs }"><input v-bind="attrs" /></UiField>. -->
<script setup lang="ts">
import { computed, onMounted, onUpdated, provide, ref } from 'vue'
import { FIELD_ERROR } from './date.ts'

const props = defineProps({ id: { type: String, required: true }, label: { type: String, required: true }, required: Boolean, hint: String, error: String, wide: Boolean })
// The form's own sentence comes first; else what the control inside found wrong (a date that is none).
const inner = ref('')
provide(FIELD_ERROR, inner)
const problem = computed(() => props.error || inner.value)
const notes = computed(() => [props.hint && `${props.id}-hint`, problem.value && `${props.id}-error`].filter(Boolean).join(' '))
const attrs = computed(() => ({ ...(problem.value && { 'aria-invalid': 'true' as const }), ...(notes.value && { 'aria-describedby': notes.value }) }))
const root = ref<HTMLElement | null>(null)
// Done on the element, not only through the slot prop: most controls are written without it.
function describe() {
  const control = [...root.value?.querySelectorAll?.('[id]') ?? []].find((e) => e.id === props.id)
  if (notes.value) control?.setAttribute('aria-describedby', notes.value)
  else control?.removeAttribute('aria-describedby')
}
onMounted(describe)
onUpdated(describe)
</script>

<template>
  <div ref="root" class="flex min-w-0 flex-col gap-1.5" :class="{ 'md:col-span-2': wide }">
    <label :for="id" class="text-small font-semibold text-charcoal">
      {{ label }}<span v-if="required" class="ml-0.5 text-red" aria-label="bắt buộc">*</span>
    </label>
    <slot :attrs="attrs" />
    <small v-if="hint" :id="`${id}-hint`" class="text-micro text-fog">{{ hint }}</small>
    <small v-if="problem" :id="`${id}-error`" class="text-small text-red-deep">{{ problem }}</small>
  </div>
</template>
