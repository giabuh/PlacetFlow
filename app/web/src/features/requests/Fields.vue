<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup lang="ts">
import { computed, nextTick, ref, type Component, type PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { ProcessCatalogField } from '../../../../server/requests/types.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { input, textarea } from '../../ui/classes.ts'
import PhotoInput from './device/PhotoInput.vue'
import SignaturePad from './device/SignaturePad.vue'
import LocationInput from './device/LocationInput.vue'
import ScanInput from './device/ScanInput.vue'

export type FormFieldView = Omit<ProcessCatalogField, 'name' | 'enumValues'> & {
  name: string
  enumValues?: Array<{ id: string; name: string }>
}

// task: the open task this form belongs to, so a reviser still sees the request's earlier photos and signature.
const props = defineProps({ fields: { type: Array as PropType<FormFieldView[]>, required: true }, task: { type: String, default: '' } })
const values = defineModel<Record<string, string>>({ type: Object, required: true })
const emit = defineEmits(['upload', 'leave'])
// after: more under one field, for example what a look-up of its value found.
defineSlots<{ after?(p: { field: FormFieldView }): unknown }>()
// Fields people write sentences in (an opinion, a reason, a note): a box that wraps and grows with the text.
const PROSE = new Set(['comment', 'exceptionNote', 'lyDo', 'note', 'ghiChuPhong'])
const DEVICE: Record<DeviceKind, Component> = { photo: PhotoInput, signature: SignaturePad, location: LocationInput, scan: ScanInput }
const fileInputs = new Map<string, HTMLInputElement>()
const setFileInput = (id: string, el: HTMLInputElement | null) => { if (el) fileInputs.set(id, el); else fileInputs.delete(id) }
const pickFile = (id: string) => fileInputs.get(id)?.click()
const fileName = (key: string | undefined) => (key ? key.split('/').pop() ?? key : '')
const clearFile = (id: string) => {
  const el = fileInputs.get(id)
  if (el) el.value = ''
  values.value = { ...values.value, [id]: '' }
}
const attempted = ref(false)
const writable = computed(() => props.fields.filter((field) => field.writable))
function message(field: FormFieldView) {
  const text = String(values.value[field.id] ?? '').trim()
  if (!text) return field.required ? (field.id === 'attachment' ? 'Hãy chọn tệp đính kèm.' : `Vui lòng điền ${field.name.toLocaleLowerCase('vi')}.`) : ''
  if (field.type === 'long' && !Number.isSafeInteger(Number(text))) return 'Nhập số nguyên, không dùng dấu phân cách.'
  if (!field.device && text.length > 2000) return 'Rút gọn nội dung còn tối đa 2.000 ký tự.'
  return ''
}
const errors = computed(() => attempted.value ? Object.fromEntries(writable.value.map((f) => [f.id, message(f)])) : {})
function validate() {
  attempted.value = true
  const first = writable.value.find((field) => errors.value[field.id])
  if (!first) return true
  void nextTick(() => {
    const el = globalThis.document?.getElementById(`f-${first.id}`)
    el?.scrollIntoView?.({ block: 'center' })
    el?.focus?.({ preventScroll: true })
  })
  return false
}
defineExpose({ validate })
</script>

<template>
  <template v-for="f in writable" :key="f.id">
  <UiField v-slot="{ attrs }" :data-field="f.id" @focusout="emit('leave', f.id)" :error="errors[f.id]" :id="`f-${f.id}`" :label="f.name" :required="f.required"
    :hint="f.hint" :wide="f.type === 'string' || !!f.device">
    <component :is="DEVICE[f.device as DeviceKind]" v-if="DEVICE[f.device as DeviceKind]" :id="`f-${f.id}`" v-model="values[f.id]" v-bind="f.device === 'photo' || f.device === 'signature' ? { task } : {}" />
    <UiSelect :invalid="!!errors[f.id]" v-else-if="f.type === 'enum'" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required"
      :options="[{ value: '', label: 'Chọn…', disabled: true }, ...(f.enumValues as Array<{ id: string; name: string }>).map((o) => ({ value: o.id, label: o.name }))]" />
    <div v-else-if="f.id === 'attachment'" class="flex flex-wrap items-center gap-2">
      <input v-bind="attrs" :id="`f-${f.id}`" :ref="(el) => setFileInput(f.id, el as HTMLInputElement | null)" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"
        class="peer sr-only" :aria-label="f.name" @change="emit('upload', $event, f.id)" />
      <UiButton size="sm" class="peer-focus-visible:ring-2 peer-focus-visible:ring-blue" @click="pickFile(f.id)">{{ values[f.id] ? 'Đổi tệp' : 'Chọn tệp' }}</UiButton>
      <template v-if="values[f.id]">
        <span class="min-w-0 text-small text-charcoal wrap-anywhere">Đã tải lên: {{ fileName(values[f.id]) }}</span>
        <UiButton variant="link-danger" :aria-label="`Xóa tệp ${fileName(values[f.id])}`" @click="clearFile(f.id)">Xóa tệp</UiButton>
      </template>
    </div>
    <textarea v-bind="attrs" v-else-if="PROSE.has(f.id)" :id="`f-${f.id}`" v-model="values[f.id]" rows="3" :required="f.required"
      :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
    <input
      v-else
      v-bind="attrs"
      :id="`f-${f.id}`"
      v-model="values[f.id]"
      type="text"
      :inputmode="f.type === 'long' ? 'numeric' : undefined"
      :required="f.required"
      :class="input"
    />
  </UiField>
  <slot name="after" :field="f" />
  </template>
</template>
