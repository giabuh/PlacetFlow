<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup lang="ts">
import type { Component, PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { ProcessCatalogField } from '../../../../server/requests/types.ts'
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
defineProps({ fields: { type: Array as PropType<FormFieldView[]>, required: true }, task: { type: String, default: '' } })
const values = defineModel<Record<string, string>>({ type: Object, required: true })
const emit = defineEmits(['upload'])
// Fields people write sentences in (an opinion, a reason, a note): a box that wraps and grows with the text.
const PROSE = new Set(['comment', 'exceptionNote', 'lyDo', 'note', 'ghiChuPhong'])
const DEVICE: Record<DeviceKind, Component> = { photo: PhotoInput, signature: SignaturePad, location: LocationInput, scan: ScanInput }
const uploaded = (key: string | undefined) => (key ? `Đã tải lên: ${key.split('/').pop()}` : undefined)
</script>

<template>
  <UiField v-for="f in fields.filter((x) => x.writable)" :key="f.id" :id="`f-${f.id}`" :label="f.name" :required="f.required"
    :wide="f.type === 'string' || !!f.device" :hint="f.id === 'attachment' ? uploaded(values[f.id]) : undefined">
    <component :is="DEVICE[f.device as DeviceKind]" v-if="DEVICE[f.device as DeviceKind]" :id="`f-${f.id}`" v-model="values[f.id]" v-bind="f.device === 'photo' || f.device === 'signature' ? { task } : {}" />
    <UiSelect v-else-if="f.type === 'enum'" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required"
      :options="[{ value: '', label: 'Chọn…', disabled: true }, ...(f.enumValues as Array<{ id: string; name: string }>).map((o) => ({ value: o.id, label: o.name }))]" />
    <input v-else-if="f.id === 'attachment'" :id="`f-${f.id}`" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"
      class="w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium hover:file:bg-paper"
      @change="emit('upload', $event, f.id)" />
    <textarea v-else-if="PROSE.has(f.id)" :id="`f-${f.id}`" v-model="values[f.id]" rows="3" :required="f.required"
      :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
    <input
      v-else
      :id="`f-${f.id}`"
      v-model="values[f.id]"
      type="text"
      :inputmode="f.type === 'long' ? 'numeric' : undefined"
      :required="f.required"
      :class="input"
    />
  </UiField>
</template>
