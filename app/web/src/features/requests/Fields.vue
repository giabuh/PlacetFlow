<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup lang="ts">
import type { Component, PropType } from 'vue'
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
  suggestions?: string[]
}

// task: the open task this form belongs to, so a reviser still sees the request's earlier photos and signature.
defineProps({ fields: { type: Array as PropType<FormFieldView[]>, required: true }, task: { type: String, default: '' } })
const values = defineModel<Record<string, string>>({ type: Object, required: true })
const emit = defineEmits(['upload'])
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
</script>

<template>
  <UiField v-for="f in fields.filter((x) => x.writable)" :key="f.id" :id="`f-${f.id}`" :label="f.name" :required="f.required"
    :hint="f.hint" :wide="f.type === 'string' || !!f.device">
    <component :is="DEVICE[f.device as DeviceKind]" v-if="DEVICE[f.device as DeviceKind]" :id="`f-${f.id}`" v-model="values[f.id]" v-bind="f.device === 'photo' || f.device === 'signature' ? { task } : {}" />
    <UiSelect v-else-if="f.type === 'enum'" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required"
      :options="[{ value: '', label: 'Chọn…', disabled: true }, ...(f.enumValues as Array<{ id: string; name: string }>).map((o) => ({ value: o.id, label: o.name }))]" />
    <div v-else-if="f.id === 'attachment'" class="flex flex-wrap items-center gap-2">
      <input :id="`f-${f.id}`" :ref="(el) => setFileInput(f.id, el as HTMLInputElement | null)" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"
        class="peer sr-only" :aria-label="f.name" @change="emit('upload', $event, f.id)" />
      <UiButton size="sm" class="peer-focus-visible:ring-2 peer-focus-visible:ring-blue" @click="pickFile(f.id)">{{ values[f.id] ? 'Đổi tệp' : 'Chọn tệp' }}</UiButton>
      <template v-if="values[f.id]">
        <span class="min-w-0 text-small text-charcoal wrap-anywhere">Đã tải lên: {{ fileName(values[f.id]) }}</span>
        <UiButton variant="link-danger" :aria-label="`Xóa tệp ${fileName(values[f.id])}`" @click="clearFile(f.id)">Xóa tệp</UiButton>
      </template>
    </div>
    <textarea v-else-if="PROSE.has(f.id)" :id="`f-${f.id}`" v-model="values[f.id]" rows="3" :required="f.required"
      :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
    <template v-else>
      <input
        :id="`f-${f.id}`"
        v-model="values[f.id]"
        type="text"
        :list="f.suggestions?.length ? `fl-${f.id}` : undefined"
        :inputmode="f.type === 'long' ? 'numeric' : undefined"
        :required="f.required"
        :class="input"
      />
      <datalist v-if="f.suggestions?.length" :id="`fl-${f.id}`">
        <option v-for="s in f.suggestions" :key="s" :value="s" />
      </datalist>
    </template>
  </UiField>
</template>
