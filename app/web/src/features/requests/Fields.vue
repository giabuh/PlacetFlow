<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, type Component, type PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { ProcessCatalogField } from '../../../../server/requests/types.ts'
import { PAST_DAY, dayWords, isDay, today } from '../../../../server/workflow/day.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { inline } from '../workspace/view.ts'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import AmountInput from './AmountInput.vue'
import { amountWords, isMoney, readAmount } from './amount.ts'
import { fileUrl, MAX_PHOTOS } from './device/capture.ts'
import DauAi from '../../ui/DauAi.vue'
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

// task: the open task this form belongs to, so a reviser still sees the request's earlier photos and signature. byAi: the fields that
// still hold what the assistant wrote.
const props = defineProps({ fields: { type: Array as PropType<FormFieldView[]>, required: true }, task: { type: String, default: '' }, byAi: { type: Array as PropType<string[]>, default: () => [] } })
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
// What the server takes (POST /api/files), said before a file is chosen and checked before it travels.
const FILE_RULE = 'PDF, ảnh PNG hoặc JPEG, hoặc TXT, tối đa 10 MB. Tệp Word: lưu thành PDF trước.'
const refused = ref<Record<string, string>>({})
const refuse = (id: string, why: string) => { refused.value = { ...refused.value, [id]: why } }
function choose(event: Event, id: string) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const why = /\.docx?$/i.test(file.name) ? 'Chưa nhận tệp Word. Hãy lưu thành PDF rồi chọn lại.'
    : !/\.(pdf|png|jpe?g|txt)$/i.test(file.name) ? 'Chỉ nhận PDF, ảnh PNG hoặc JPEG, hoặc TXT.'
      : file.size > 10 * 1024 * 1024 ? 'Tệp lớn hơn 10 MB. Hãy chọn tệp nhỏ hơn.' : ''
  refuse(id, why)
  if (why) (event.target as HTMLInputElement).value = ''
  else emit('upload', event, id)
}
const run = inject(RUN, null)
const { blocked, open } = useOpenFile()
const view = (key: string) => {
  const work = () => open(key, fileName(key), () => api<Blob>(fileUrl(key, props.task)))
  return run ? run('Đang mở tệp…', work) : work()
}
const clearFile = (id: string) => {
  refuse(id, '')
  const el = fileInputs.get(id)
  if (el) el.value = ''
  values.value = { ...values.value, [id]: '' }
}
// A half-typed date reads as empty; only the browser knows. Told as soon as the person leaves the box, or it would be left out unseen.
const halfDates = ref<Record<string, boolean>>({})
const half = (el: unknown) => !!(el as HTMLInputElement | null)?.validity?.badInput
const attempted = ref(false)
const writable = computed(() => props.fields.filter((field) => field.writable))
// What a box takes, before a mistake. A date or an amount that is there is repeated in words in the same place.
const DEVICE_RULE: Record<DeviceKind, string> = { photo: `Tối đa ${MAX_PHOTOS} ảnh, chụp ngay hoặc chọn từ máy.`, signature: 'Ký trong khung bằng ngón tay, bút hoặc chuột.',
  location: 'Bấm nút để lấy vị trí hiện tại. Trình duyệt sẽ hỏi bạn có cho phép không.', scan: 'Gõ mã, hoặc quét mã vạch, mã QR.' }
const amountOf = (field: FormFieldView) => (isMoney(field) ? readAmount(String(values.value[field.id] ?? '')) : null)
const inWords = (field: FormFieldView) => { const n = amountOf(field), day = values.value[field.id]; return n !== null && n >= 0 ? amountWords(n) : field.type === 'date' && isDay(day) ? dayWords(day) : '' }
function hintOf(field: FormFieldView) {
  const rule = field.device ? DEVICE_RULE[field.device as DeviceKind] : field.id === 'attachment' ? FILE_RULE : inWords(field) ? ''
    : field.type === 'date' ? 'Chọn trên lịch, hoặc gõ đủ ngày, tháng, năm.' : isMoney(field) ? 'Gõ số tiền, ví dụ 12.500.000.' : ''
  return [field.hint, rule].filter(Boolean).join(' ') || undefined
}
function missing(field: FormFieldView) {
  const name = inline(field.name)
  if (field.id === 'attachment') return 'Hãy chọn tệp đính kèm.'
  if (field.device === 'photo') return `Hãy thêm ảnh: ${name}.`
  if (field.device === 'signature') return 'Hãy ký vào khung.'
  if (field.device === 'location') return 'Hãy bấm “Lấy vị trí hiện tại”.'
  return `${field.type === 'enum' ? 'Hãy chọn' : 'Vui lòng điền'} ${name}.`
}
function message(field: FormFieldView) {
  const text = String(values.value[field.id] ?? '').trim()
  if (field.type === 'date' && (text ? !isDay(text) : halfDates.value[field.id])) return 'Chọn đủ ngày, tháng, năm có thật.'
  if (field.notPast && text && text < today()) return `${field.name} ${PAST_DAY}.`
  if (!text) return field.required ? missing(field) : ''
  if (field.type === 'long' && readAmount(text) === null) return 'Nhập số nguyên, ví dụ 12.500.000.'
  if (isMoney(field) && readAmount(text)! < 0) return 'Số tiền không được âm.'
  if (!field.device && text.length > 2000) return 'Rút gọn nội dung còn tối đa 2.000 ký tự.'
  return ''
}
const errors = computed<Record<string, string>>(() => Object.fromEntries(writable.value.filter((f) => attempted.value || halfDates.value[f.id] || refused.value[f.id]).map((f) => [f.id, refused.value[f.id] || message(f)])))
// How many boxes still stop the form, once the person has tried to send it.
const left = computed(() => attempted.value ? Object.values(errors.value).filter(Boolean).length : 0)
function validate() {
  for (const f of writable.value) if (f.type === 'date') halfDates.value[f.id] = half(globalThis.document?.getElementById(`f-${f.id}`))
  attempted.value = true
  refused.value = {}
  const first = writable.value.find((field) => errors.value[field.id])
  if (!first) return true
  void nextTick(() => {
    const el = globalThis.document?.getElementById(`f-${first.id}`)
    el?.scrollIntoView?.({ block: 'center' })
    el?.focus?.({ preventScroll: true })
  })
  return false
}
defineExpose({ validate, refuse, left })
</script>

<template>
  <template v-for="f in writable" :key="f.id">
  <UiField v-slot="{ attrs }" :data-field="f.id" @focusout="emit('leave', f.id)" :error="errors[f.id]" :id="`f-${f.id}`" :label="f.name" :required="f.required"
    :hint="hintOf(f)" :wide="f.type === 'string' || !!f.device">
    <component :is="DEVICE[f.device as DeviceKind]" v-if="DEVICE[f.device as DeviceKind]" :id="`f-${f.id}`" v-model="values[f.id]" v-bind="f.device === 'photo' || f.device === 'signature' ? { task } : {}" />
    <UiSelect :invalid="!!errors[f.id]" v-else-if="f.type === 'enum'" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required"
      :options="[{ value: '', label: 'Chọn…', disabled: true }, ...(f.enumValues as Array<{ id: string; name: string }>).map((o) => ({ value: o.id, label: o.name }))]" />
    <div v-else-if="f.id === 'attachment'" class="flex flex-wrap items-center gap-2">
      <input v-bind="attrs" :id="`f-${f.id}`" :ref="(el) => setFileInput(f.id, el as HTMLInputElement | null)" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt"
        class="peer sr-only" :aria-label="f.name" @change="choose($event, f.id)" />
      <UiButton size="sm" class="peer-focus-visible:ring-2 peer-focus-visible:ring-blue" @click="pickFile(f.id)">{{ values[f.id] ? 'Đổi tệp' : 'Chọn tệp' }}</UiButton>
      <template v-if="values[f.id]">
        <span class="min-w-0 text-small text-charcoal wrap-anywhere">Đã tải lên: {{ fileName(values[f.id]) }}</span>
        <UiButton variant="quiet" :aria-label="`Xem tệp ${fileName(values[f.id])}`" @click="view(values[f.id]!)">Xem</UiButton>
        <UiButton variant="quiet-danger" :aria-label="`Xóa tệp ${fileName(values[f.id])}`" @click="clearFile(f.id)">Xóa tệp</UiButton>
        <BlockedTab v-if="blocked?.id === values[f.id]" :url="blocked.url" />
      </template>
    </div>
    <textarea v-bind="attrs" v-else-if="PROSE.has(f.id)" :id="`f-${f.id}`" v-model="values[f.id]" rows="3" :required="f.required"
      :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
    <input v-else-if="f.type === 'date'" v-bind="attrs" :id="`f-${f.id}`" v-model="values[f.id]" type="date" :min="f.notPast ? today() : '1000-01-01'" max="9999-12-31" :required="f.required" :class="input"
      @blur="halfDates[f.id] = half($event.target)" />
    <AmountInput v-else-if="isMoney(f)" v-bind="attrs" :id="`f-${f.id}`" v-model="values[f.id]" :required="f.required" />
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
    <p v-if="inWords(f)" class="text-small text-steel">{{ inWords(f) }}</p>
    <DauAi v-if="byAi.includes(f.id)" nhan="AI điền, bạn kiểm tra lại" class="self-start" />
  </UiField>
  <slot name="after" :field="f" />
  </template>
</template>
