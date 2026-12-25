<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders any Flowable form definition: the app has no hard-coded forms. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, watch, type Component, type PropType } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { ProcessCatalogField } from '../../../../server/requests/types.ts'
import { COUNT_RULE, PAST_DAY, dayWords, daysCounted, isDay, showDay, today, wrongOrder } from '../../../../server/workflow/day.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { inline } from '../workspace/view.ts'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import AmountInput from './AmountInput.vue'
import { amountWords, isMoney, NO_AMOUNT, readAmount, readMoney } from './amount.ts'
import { fileUrl, MAX_PHOTOS } from './device/capture.ts'
import DauAi from '../../ui/DauAi.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { input, textarea } from '../../ui/classes.ts'
import { dateError } from '../../ui/date.ts'
import PhotoInput from './device/PhotoInput.vue'
import SignaturePad from './device/SignaturePad.vue'
import LocationInput from './device/LocationInput.vue'
import ScanInput from './device/ScanInput.vue'
import SupplierInput from './SupplierInput.vue'

export type FormFieldView = Omit<ProcessCatalogField, 'name' | 'enumValues'> & {
  name: string
  enumValues?: Array<{ id: string; name: string }>
}

// task: the open task this form belongs to, so a reviser still sees the request's earlier photos and signature. byAi: the fields that
// still hold what the assistant wrote. definition: the process whose form this is, where its suppliers are asked.
const props = defineProps({ definition: { type: String, default: '' }, callApi: { type: Function as PropType<typeof api>, default: api }, fields: { type: Array as PropType<FormFieldView[]>, required: true }, task: { type: String, default: '' }, byAi: { type: Array as PropType<string[]>, default: () => [] },
  // What was found about a field that is filled in as asked: said beside it, and stops nothing. oldFile: the attachment came with the form.
  notes: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
  // What reviewers often ask about a field, while it is empty.
  asked: { type: Object as PropType<Record<string, string>>, default: () => ({}) }, oldFile: Boolean })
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
const FILE_RULE = 'Một tệp PDF, ảnh PNG hoặc JPEG, hoặc TXT, tối đa 10 MB. Có nhiều tệp thì gộp thành một tệp PDF. Tệp Word: lưu thành PDF trước.'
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
const attempted = ref(false)
// Suppliers who are not in the list: the field that looks one up stays empty, and the field for their name takes its place.
const unlisted = ref<Record<string, boolean>>({})
const asSupplier = (field: FormFieldView) => (props.definition ? field.supplier : undefined)
const isUnlisted = (field: FormFieldView) => !!asSupplier(field)?.nameField && !values.value[field.id] && !!unlisted.value[field.id]
const named = computed(() => new Map(props.fields.flatMap((field) => { const name = asSupplier(field)?.nameField; return name ? [[name, field] as const] : [] })))
// A form that comes with such a name (a kept one, the request it was made from) opens that way.
watch(() => [...named.value].filter(([name, field]) => values.value[name] && !values.value[field.id]).map(([, field]) => field.id), (ids) => { for (const id of ids) unlisted.value[id] = true }, { immediate: true })
const writable = computed(() => props.fields.filter((field) => field.writable && (!named.value.has(field.id) || isUnlisted(named.value.get(field.id)!))))
const mustFill = (field: FormFieldView) => field.required || !!asSupplier(field)?.nameField || named.value.has(field.id)
const focusOn = (id: string) => nextTick(() => globalThis.document?.getElementById(`f-${id}`)?.focus?.())
function notListed(field: FormFieldView, typed: string) {
  unlisted.value = { ...unlisted.value, [field.id]: true }
  values.value = { ...values.value, [field.id]: '', [field.supplier!.nameField!]: typed }
  void focusOn(field.supplier!.nameField!)
}
function searchAgain(field: FormFieldView) {
  unlisted.value = { ...unlisted.value, [field.id]: false }
  values.value = { ...values.value, [field.supplier!.nameField!]: '' }
  void focusOn(field.id)
}
const supplierHint = (field: FormFieldView) => {
  const { department, nameField } = asSupplier(field)!, who = department || 'nơi giữ danh sách nhà cung cấp'
  return nameField ? 'Gõ tên hoặc mã số thuế rồi chọn trong danh sách.'
    : `Gõ tên hoặc mã số thuế. Bắt buộc có mã số thuế để tiền về đúng nơi nhận: mã này có trên hóa đơn. Không thấy trong danh sách thì gõ đủ mã số thuế và hỏi ${who}.`
}
// What a box takes, before a mistake. A date or an amount that is there is repeated in words in the same place.
const DEVICE_RULE: Record<DeviceKind, string> = { photo: `Tối đa ${MAX_PHOTOS} ảnh, chụp ngay hoặc chọn từ máy.`, signature: 'Ký trong khung bằng ngón tay, bút hoặc chuột.',
  location: 'Bấm nút để lấy vị trí hiện tại. Trình duyệt sẽ hỏi bạn có cho phép không.', scan: 'Gõ mã, hoặc quét mã vạch, mã QR.' }
// Days counted from two dates of this form: written here for whoever reads the form meanwhile, counted again on the server.
const fieldOf = (id: string) => writable.value.find((f) => f.id === id)
const both = (field: FormFieldView) => { const a = fieldOf(field.count!.from), b = fieldOf(field.count!.to); return a && b ? [a, b] as const : null }
const counts = computed(() => writable.value.filter((f) => f.count && both(f)).map((f) => [f.id, String(daysCounted(values.value[f.count!.from], values.value[f.count!.to]) ?? '')] as const))
watch(counts, (list) => {
  const changed = list.filter(([id, n]) => (values.value[id] ?? '') !== n)
  if (changed.length) values.value = { ...values.value, ...Object.fromEntries(changed) }
}, { immediate: true })
const countOf = (field: FormFieldView) => counts.value.find(([id]) => id === field.id)?.[1] ?? values.value[field.id]
const toChoose = (field: FormFieldView) => { const pair = both(field); return pair ? `Chọn “${pair[0].name}” và “${pair[1].name}”.` : 'Tự tính từ hai ngày.' }
// The last day is not before the first one.
const firstDay = (field: FormFieldView) => { const c = writable.value.find((f) => f.count?.to === field.id)?.count, day = c && values.value[c.from]; return isDay(day) ? day : '' }
const earliest = (field: FormFieldView) => [firstDay(field), field.notPast ? today() : ''].sort().at(-1) || undefined
const amountOf = (field: FormFieldView) => (isMoney(field) ? readMoney(String(values.value[field.id] ?? '')) : null)
const inWords = (field: FormFieldView) => { const n = amountOf(field), day = values.value[field.id]; return n !== null && n >= 0 ? amountWords(n) : field.type === 'date' ? dayWords(day) : '' }
function hintOf(field: FormFieldView) {
  if (isUnlisted(field)) return undefined
  if (field.count) return [field.hint, COUNT_RULE].filter(Boolean).join(' ')
  const rule = asSupplier(field) ? values.value[field.id] ? '' : supplierHint(field) : named.value.has(field.id) ? `${T('nguoiDuyet')} sẽ thấy tên này. Chưa biết mua ở đâu thì ghi “chưa chọn”.` : field.device ? DEVICE_RULE[field.device as DeviceKind] : field.id === 'attachment' ? FILE_RULE : inWords(field) ? ''
    : field.type === 'date' ? values.value[field.id] ? '' : 'Gõ ngày/tháng/năm, hoặc chọn trên lịch.' : isMoney(field) ? 'Gõ số tiền, ví dụ 12.500.000.' : ''
  return [field.hint, rule, props.asked[field.id]].filter(Boolean).join(' ') || undefined
}
function missing(field: FormFieldView) {
  const name = inline(field.name)
  if (field.id === 'attachment') return 'Hãy chọn tệp đính kèm.'
  if (asSupplier(field)) return `Chọn một nhà cung cấp trong danh sách${field.supplier!.nameField ? ', hoặc bấm “Chưa chọn, hoặc không thấy trong danh sách”' : ', hoặc gõ mã số thuế'}.`
  if (field.device === 'photo') return `Hãy thêm ảnh: ${name}.`
  if (field.device === 'signature') return 'Hãy ký vào khung.'
  if (field.device === 'location') return 'Hãy bấm “Lấy vị trí hiện tại”.'
  return `${field.type === 'enum' ? 'Hãy chọn' : 'Vui lòng điền'} ${name}.`
}
function message(field: FormFieldView): string {
  const text = String(values.value[field.id] ?? '').trim()
  if (field.type === 'date' && dateError(text)) return dateError(text)
  if (field.notPast && text && text < today()) return `${field.name} ${PAST_DAY}.`
  if (field.type === 'date' && wrongOrder(firstDay(field), text)) return `Chọn từ ngày ${showDay(firstDay(field))} trở đi.`
  // What is missing is said at the dates; a number whose dates may both stay empty says it itself.
  if (field.count) return !text && field.required && !both(field)?.some((d) => d.required || message(d)) ? toChoose(field) : ''
  if (isUnlisted(field)) return ''
  if (!text) return mustFill(field) ? missing(field) : ''
  if (isMoney(field) && readMoney(text) === null) return NO_AMOUNT
  if (!isMoney(field) && field.type === 'long' && readAmount(text) === null) return 'Nhập số nguyên, ví dụ 12.500.000.'
  if (isMoney(field) && readMoney(text)! < 0) return 'Số tiền không được âm.'
  if (!field.device && text.length > 2000) return 'Rút gọn nội dung còn tối đa 2.000 ký tự.'
  return ''
}
const errors = computed<Record<string, string>>(() => Object.fromEntries(writable.value.filter((f) => attempted.value || refused.value[f.id]).map((f) => [f.id, refused.value[f.id] || message(f)])))
// How many boxes still stop the form, once the person has tried to send it.
const left = computed(() => attempted.value ? Object.values(errors.value).filter(Boolean).length : 0)
function validate() {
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
  <UiField v-slot="{ attrs }" :data-field="f.id" @focusout="emit('leave', f.id)" :error="errors[f.id] || notes[f.id]" :id="`f-${f.id}`" :label="f.name" :required="mustFill(f) && !f.count"
    :hint="hintOf(f)" :wide="f.type === 'string' || !!f.device">
    <component :is="DEVICE[f.device as DeviceKind]" v-if="DEVICE[f.device as DeviceKind]" :id="`f-${f.id}`" v-model="values[f.id]" v-bind="f.device === 'photo' || f.device === 'signature' ? { task } : {}" />
    <div v-else-if="isUnlisted(f)" class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p class="text-body text-charcoal wrap-anywhere">Chưa chọn nhà cung cấp nào trong danh sách{{ f.supplier!.department && ` của ${f.supplier!.department}` }}.</p>
      <UiButton :id="`f-${f.id}`" size="sm" variant="quiet" @click="searchAgain(f)">Tìm lại trong danh sách</UiButton>
    </div>
    <SupplierInput v-else-if="asSupplier(f)" v-bind="attrs" :id="`f-${f.id}`" v-model="values[f.id]" :field="f.id" :definition="definition" :nameable="!!f.supplier!.nameField" :call-api="callApi" :aria-required="mustFill(f) || undefined" @unlisted="(typed: string) => notListed(f, typed)" />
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
        <p v-if="oldFile" class="basis-full text-small text-amber">Tệp của {{ t('deNghi') }} cũ. Đổi tệp nếu số tiền hoặc nội dung đã khác.</p>
      </template>
    </div>
    <textarea v-bind="attrs" v-else-if="PROSE.has(f.id)" :id="`f-${f.id}`" v-model="values[f.id]" rows="3" :required="f.required"
      :class="[textarea, 'field-sizing-content min-h-20 max-h-80 resize-y']"></textarea>
    <UiDate v-else-if="f.type === 'date'" v-bind="attrs" :id="`f-${f.id}`" v-model="values[f.id]" :min="earliest(f)" :required="f.required" />
    <output v-else-if="f.count" v-bind="attrs" :id="`f-${f.id}`" tabindex="-1" class="flex min-h-10 items-center rounded-input bg-paper px-3 text-body focus:outline-none">
      <b v-if="countOf(f)" class="font-semibold tabular-nums">{{ countOf(f) }} ngày</b><span v-else class="text-slate">{{ toChoose(f) }}</span>
    </output>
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
