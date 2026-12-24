<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- 3-pane studio form builder: field palette left, elevated live form sheet center, field inspector right. One setProps op per change. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import { COUNT_RULE } from '../../../../../server/workflow/day.ts'
import { t, T } from '../../../core/terms.ts'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import { newEnumId } from '../model/blocks.ts'
import { MEANING_LABEL } from '../model/contract.ts'
import { DEVICE_KINDS, KINDS, KIND_MIME, isDeviceKind, addFieldOps, datesOf, firstDates, meaningsOf, moveFieldOps, patchFieldOps, removeFieldOps, retypeField, fieldFindings, type FormFieldNode } from '../model/form-fields.ts'
import { cleanText } from '../model/text.ts'
import { datCaNhan, datDinhDang, datDinhDanh, kieuCaNhanOf, gioiHan, type KieuCaNhan } from '../model/cong-khai.ts'
import type { CanvasEnumValue, CanvasField, CanvasFieldType, CanvasFinding, CanvasGraph, GraphOp } from '../model/types.ts'
import type { FocusableEl, FocusTarget } from '../forms/form-props.ts'
import FieldKindIcon from './FieldKindIcon.vue'
import FieldPreview from './FieldPreview.vue'

type FormBuilderNode = FormFieldNode | { id: string; kind: string; name: string; props: { fields: CanvasField[] } }

const props = defineProps({
  open: Boolean,
  title: { type: String, default: '' },
  noFile: Boolean,
  noMeaning: Boolean,
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  node: { type: Object as PropType<FormBuilderNode>, required: true },
  findings: { type: Array as PropType<CanvasFinding[]>, default: () => [] },
  focusTarget: { type: Object as PropType<FocusTarget | null>, default: null },
})
const emit = defineEmits(['ops', 'close'])
const KIND_LABEL: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.value, k.label]))
const KIND_DESC: Record<string, string> = {
  string: 'Dòng chữ, mô tả ngắn',
  long: 'Số nguyên, số tiền',
  date: 'Chọn trên lịch',
  enum: 'Chọn từ danh sách',
  file: 'PDF, ảnh, tài liệu',
  photo: 'Chụp hoặc tải ảnh',
  signature: 'Ký trực tiếp',
  location: 'Tọa độ thiết bị',
  scan: 'Quét QR, mã vạch',
}
const kinds = computed(() => KINDS.filter((k) => !(props.noFile && k.value === 'file')))
const basicKinds = computed(() => kinds.value.filter((k) => !isDeviceKind(k.value)))
const deviceKinds = computed(() => kinds.value.filter((k) => isDeviceKind(k.value)))
const fields = computed(() => props.node.props.fields ?? [])
const mine = computed(() => fieldFindings(props.findings))
const selected = ref<string | null>(props.focusTarget?.fieldId && fields.value.some((f) => f.id === props.focusTarget!.fieldId) ? props.focusTarget.fieldId : (fields.value[0]?.id ?? null))
const at = computed(() => fields.value.findIndex((f) => f.id === selected.value))
const field = computed(() => fields.value[at.value])
const isTitle = computed(() => field.value?.id === 'title')
const lockTitleType = computed(() => isTitle.value && field.value?.type === 'string')
const lockTitleReq = computed(() => isTitle.value && Boolean(field.value?.required))
const hasFile = computed(() => fields.value.some((f) => f.type === 'file' || f.id === 'attachment'))
// A removed field leaves nothing selected.
watch(fields, (list) => { if (!list.some((f) => f.id === selected.value)) selected.value = list[0]?.id ?? null })

const nameRef = ref<HTMLInputElement | null>(null)
const typeRef = ref<FocusableEl | null>(null)
const requiredRef = ref<HTMLInputElement | null>(null)
const hintRef = ref<HTMLInputElement | null>(null)
const meaningRef = ref<FocusableEl | null>(null)
const delRef = ref<FocusableEl | null>(null)
const focusPart = computed(() => (props.focusTarget && (!props.focusTarget.fieldId || props.focusTarget.fieldId === field.value?.id) ? (props.focusTarget.focusPart || 'name') : ''))
const meaningOptions = computed(() => {
  if (!field.value) return []
  const list = meaningsOf(field.value)
  const cur = field.value.meaning
  const all = cur && !list.includes(cur as typeof list[number]) ? [cur, ...list] : list
  return [{ value: '', label: 'Không' }, ...all.map((m: string) => ({ value: m, label: MEANING_LABEL[m as keyof typeof MEANING_LABEL] ?? m }))]
})
const focusEl = (el: FocusableEl | null | undefined) => { el?.focus?.() ?? el?.$el?.focus?.() }

async function applyFocus() {
  if (!props.open || !props.focusTarget) return
  if (props.focusTarget.fieldId && fields.value.some((f) => f.id === props.focusTarget!.fieldId)) {
    selected.value = props.focusTarget.fieldId
  }
  await nextTick()
  await nextTick()
  const part = props.focusTarget.focusPart || 'name'
  const map: Record<string, FocusableEl | null> = { required: requiredRef.value, hint: hintRef.value, type: typeRef.value, meaning: meaningRef.value, delete: delRef.value, name: nameRef.value }
  const ctrl: FocusableEl | null = map[part] ?? nameRef.value
  ;(ctrl?.$el ?? ctrl)?.scrollIntoView?.({ block: 'nearest' })
  focusEl(ctrl)
}
onMounted(applyFocus)
watch(() => [props.open, props.focusTarget], applyFocus)

const send = (ops: GraphOp[]) => ops.length && emit('ops', ops)
function add(type: CanvasFieldType, index?: number) {
  const ops = addFieldOps(props.graph, props.node as FormFieldNode, type, index)
  if (!ops.length) return
  selected.value = (ops[0] as { value: CanvasField[] }).value[Math.min(index ?? fields.value.length, fields.value.length)].id
  send(ops)
}
// A blank name is refused (a field is never nameless): the box shows the kept name again.
function rename(event: Event) {
  const name = (event.target as HTMLInputElement).value.trim()
  if (name) patch({ name })
  else (event.target as HTMLInputElement).value = field.value.name
}
const patch = (change: Partial<CanvasField>) => send(patchFieldOps(props.node as FormFieldNode, at.value, change))
const set = (list: CanvasField[]) => send([{ op: 'setProps', id: props.node.id, path: 'props.fields', value: list }])
const retype = (type: CanvasFieldType) => set(fields.value.map((f, k) => (k === at.value ? retypeField(f, type, 'Lựa chọn 1') : f)))
const mean = (meaning: string) => {
  const { meaning: _old, ...rest } = field.value
  set(fields.value.map((f, k) => (k === at.value ? (meaning ? { ...rest, meaning } : rest) : f)))
}
const thay = (f: CanvasField) => set(fields.value.map((x, k) => (k === at.value ? f : x)))
const CA_NHAN: { value: KieuCaNhan; label: string }[] = [{ value: '', label: 'Không' }, { value: 'cccd', label: 'Căn cước công dân' }, { value: 'bam', label: 'Chỉ lưu dạng băm' }, { value: 'che', label: 'Chỉ lưu dạng che bớt' }]
const CA_NHAN_Y: Record<KieuCaNhan, string> = {
  '': 'Lưu và hiện như mọi mục khác.',
  cccd: 'Kiểm tra đủ 12 số, chỉ lưu dạng băm, và mỗi người chỉ lấy một số mỗi ngày.',
  bam: 'So khớp được nhưng không đọc lại được.',
  che: 'Chỉ giữ dạng đã che bớt, ví dụ: N. V. An.',
}
const dinhDang = (doi: { chars?: string; min?: string; max?: string }) => {
  const cu = field.value.personal?.format ?? { chars: 'digits' as const, min: 1, max: 20 }
  const chars = (doi.chars ?? cu.chars) as 'digits' | 'alnum' | ''
  if (!chars) return thay(datDinhDang(field.value, null))
  const min = doi.min === undefined ? cu.min : gioiHan(doi.min, 1, 64)
  const max = Math.max(min, doi.max === undefined ? cu.max : gioiHan(doi.max, 1, 64))
  thay(datDinhDang(field.value, { chars, min, max }))
}
// "Số ngày, tính từ hai ngày": the sender's own form only.
const dates = computed(() => datesOf(fields.value).map((f) => ({ value: f.id, label: f.name })))
function setCount(on: boolean) {
  const { count: _, meaning: _amount, ...rest } = field.value
  thay(on ? { ...rest, count: firstDates(fields.value)! } : rest)
}
const setDate = (end: 'from' | 'to', id: string) => thay({ ...field.value, count: { ...field.value.count!, [end]: id } })
function setHint(event: Event) {
  const el = event.target as HTMLInputElement
  const hint = cleanText(el.value).trim().slice(0, 200).trim()
  el.value = hint
  if (hint === (field.value.hint ?? '')) return
  const { hint: _old, ...rest } = field.value
  set(fields.value.map((f, k) => (k === at.value ? (hint ? { ...rest, hint } : rest) : f)))
}
const values = (fn: (vs: CanvasEnumValue[]) => CanvasEnumValue[]) => patch({ values: fn(field.value.values!) })
const shift = (d: number) => send(moveFieldOps(props.node as FormFieldNode, at.value, at.value + d))
const remove = () => send(removeFieldOps(props.node as FormFieldNode, at.value))
const dragKind = (event: DragEvent, type: CanvasFieldType) => { event.dataTransfer?.setData(KIND_MIME, type) }
const TILE = 'group flex w-full cursor-pointer items-center gap-2.5 rounded-md border border-ash bg-canvas px-2.5 py-2 text-left transition-colors hover:border-blue/60 hover:bg-blue-tint/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-ash disabled:hover:bg-canvas'
</script>

<template>
  <UiDialog :open="open" full info :title="title || `Biểu mẫu ${t('nguoiGui')}`" description="Bấm một loại ô để thêm vào cuối biểu mẫu, hoặc kéo vào vị trí muốn đặt." @close="emit('close')">
    <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-ash bg-paper-soft md:flex-row">
      <!-- LEFT PANE: FIELD PALETTE -->
      <section aria-label="Loại ô" class="flex shrink-0 flex-col border-b border-ash bg-canvas md:min-h-0 md:w-60 md:border-r md:border-b-0">
        <div class="flex h-11 shrink-0 items-center justify-between border-b border-ash px-4">
          <h4 class="whitespace-nowrap text-small font-semibold text-ink">Loại ô</h4>
          <span class="rounded-pill bg-paper px-2 py-0.5 text-label font-semibold text-steel tabular-nums">{{ kinds.length }}</span>
        </div>
        <div class="flex flex-1 flex-col gap-3.5 overflow-y-auto p-3">
          <div class="flex flex-col gap-1.5">
            <p class="px-1 text-label font-semibold tracking-wider text-fog uppercase">Cơ bản</p>
            <button v-for="k in basicKinds" :id="`fb-add-${k.value}`" :key="k.value" type="button" draggable="true"
              :aria-label="`Thêm ô ${k.label}`" :disabled="k.value === 'file' && hasFile" :class="TILE"
              @click="add(k.value)" @dragstart="dragKind($event, k.value)">
              <span class="grid size-8 shrink-0 place-items-center rounded-button bg-paper text-steel transition-colors group-hover:bg-blue-tint group-hover:text-blue">
                <FieldKindIcon :name="k.value" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-small font-semibold text-charcoal">{{ k.label }}</span>
                <span class="block truncate text-label text-fog">{{ KIND_DESC[k.value] }}</span>
              </span>
              <span v-if="k.value === 'file' && hasFile" class="shrink-0 rounded-pill bg-paper px-1.5 py-0.5 text-label font-medium text-fog">Đã có</span>
              <span v-else class="text-silver transition-colors group-hover:text-fog" aria-hidden="true"><FieldKindIcon name="grip" /></span>
            </button>
            <p v-if="hasFile && !noFile" class="flex items-start gap-1.5 rounded-button border border-ash bg-paper-soft px-2.5 py-1.5 text-label text-fog">
              <FieldKindIcon name="info" class="mt-0.5 size-3.5 shrink-0 text-steel" />
              <span>Mỗi biểu mẫu chỉ có một tệp đính kèm.</span>
            </p>
          </div>
          <div class="flex flex-col gap-1.5">
            <p class="px-1 text-label font-semibold tracking-wider text-fog uppercase">Thiết bị</p>
            <button v-for="k in deviceKinds" :id="`fb-add-${k.value}`" :key="k.value" type="button" draggable="true"
              :aria-label="`Thêm ô ${k.label}`" :class="TILE"
              @click="add(k.value)" @dragstart="dragKind($event, k.value)">
              <span class="grid size-8 shrink-0 place-items-center rounded-button bg-paper text-steel transition-colors group-hover:bg-blue-tint group-hover:text-blue">
                <FieldKindIcon :name="k.value" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-small font-semibold text-charcoal">{{ k.label }}</span>
                <span class="block truncate text-label text-fog">{{ KIND_DESC[k.value] }}</span>
              </span>
              <span class="text-silver transition-colors group-hover:text-fog" aria-hidden="true"><FieldKindIcon name="grip" /></span>
            </button>
          </div>
        </div>
      </section>

      <!-- CENTER PANE: LIVE FORM WORKBENCH -->
      <section aria-label="Xem trước" class="flex min-h-0 min-w-0 flex-1 flex-col bg-paper-soft">
        <div class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-ash bg-canvas px-5">
          <div class="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <h4 class="text-small font-semibold text-ink">Xem trước</h4>
            <span class="rounded-pill bg-paper px-2 py-0.5 text-label font-semibold text-steel tabular-nums">{{ fields.length }} mục</span>
          </div>
          <span class="hidden truncate text-micro text-fog xl:inline">Kéo thả để đổi thứ tự · bấm ô để chỉnh</span>
        </div>
        <div class="flex-1 overflow-y-auto p-4 md:p-6">
          <FieldPreview :fields="fields" :selected="selected" @select="selected = $event" @drop="add($event.type, $event.index)" @move="send(moveFieldOps(node as FormFieldNode, $event.from, $event.to))" />
          <div v-if="mine.length" class="mx-auto mt-4 flex w-full max-w-2xl flex-col gap-1.5 rounded-md border border-red/25 bg-red-tint/70 px-4 py-3">
            <div v-for="(f, i) in mine" :key="i" class="flex items-start gap-2 text-small" :class="f.severity === 'error' ? 'text-red-deep' : 'text-charcoal'">
              <FieldKindIcon name="alert" class="mt-0.5 size-4" />
              <span>{{ f.message }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- RIGHT PANE: FIELD INSPECTOR -->
      <section aria-label="Cài đặt ô" :data-selected-field-id="field?.id ?? ''" class="flex min-h-0 shrink-0 flex-col border-t border-ash bg-canvas md:w-80 md:border-t-0 md:border-l">
        <div class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-ash px-4">
          <h4 class="whitespace-nowrap text-small font-semibold text-ink">Cài đặt ô</h4>
          <span v-if="field" class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill bg-blue-tint px-2.5 py-0.5 text-label font-semibold text-blue-deep">
            <FieldKindIcon :name="field.type" class="size-3.5" />{{ KIND_LABEL[field.type] ?? field.type }}
          </span>
        </div>
        <div class="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          <div v-if="focusTarget?.title" id="fb-guide" class="flex flex-col gap-1 rounded-md border border-blue/30 bg-blue-tint px-3 py-2.5 text-small">
            <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
            <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
          </div>
          <div v-if="!field" class="flex flex-1 flex-col items-center justify-center rounded-md border border-dashed border-ash bg-paper-soft/60 px-4 py-8 text-center">
            <p class="text-small text-fog">Chọn một ô trong biểu mẫu để chỉnh.</p>
          </div>
          <template v-else>
            <UiField id="fb-name" label="Tên mục">
              <input ref="nameRef" id="fb-name" :data-autofocus="focusPart === 'name' ? '' : undefined" :class="input" maxlength="200" :value="field.name" @change="rename($event)" />
            </UiField>
            <UiField id="fb-type" label="Kiểu" :hint="isTitle ? 'Tiêu đề luôn là chữ và bắt buộc.' : DEVICE_KINDS.find((k) => k.value === field.type)?.hint">
              <UiSelect ref="typeRef" id="fb-type" :autofocus="focusPart === 'type'" :disabled="lockTitleType" :model-value="field.type" :options="kinds.filter((k) => k.value !== 'file' || field.type === 'file')" @update:model-value="retype" />
            </UiField>
            <label class="flex items-center justify-between gap-3 rounded-md border px-3 py-2 transition-colors"
              :class="[
                focusPart === 'required' ? 'border-blue bg-blue-tint/40' : 'border-ash bg-paper-soft/70 hover:border-field',
                lockTitleReq ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
              ]">
              <span class="min-w-0">
                <span class="block text-small font-semibold text-charcoal">Bắt buộc</span>
                <span class="block text-micro text-fog">{{ lockTitleReq ? 'Tiêu đề luôn bắt buộc' : 'Không bỏ trống khi gửi' }}</span>
              </span>
              <span class="relative inline-flex shrink-0 items-center">
                <input ref="requiredRef" id="fb-required" :data-autofocus="focusPart === 'required' ? '' : undefined" type="checkbox" class="peer sr-only" :checked="field.required" :disabled="lockTitleReq" @change="patch({ required: ($event.target as HTMLInputElement).checked })" />
                <span class="h-5 w-9 rounded-pill bg-smoke transition-colors peer-checked:bg-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue"></span>
                <span class="pointer-events-none absolute left-0.5 size-4 rounded-pill bg-canvas transition-transform peer-checked:translate-x-4"></span>
              </span>
            </label>
            <UiField id="fb-hint" label="Gợi ý">
              <input ref="hintRef" id="fb-hint" :data-autofocus="focusPart === 'hint' ? '' : undefined" :class="input" maxlength="200" placeholder="Hướng dẫn ngắn hiện dưới ô điền" :value="field.hint ?? ''" @change="setHint($event)" />
            </UiField>
            <div v-if="node.kind === 'start' && field.type === 'long'" class="flex flex-col gap-3 rounded-md border border-ash p-3">
              <label class="flex items-start gap-2 text-body" :class="!firstDates(fields) && !field.count && 'text-fog'">
                <input id="fb-count" type="checkbox" class="mt-1" aria-describedby="fb-count-hint" :checked="!!field.count" :disabled="!firstDates(fields) && !field.count" @change="setCount(($event.target as HTMLInputElement).checked)" />
                Số ngày, tính từ hai ngày
              </label>
              <p id="fb-count-hint" class="text-small text-steel">{{ firstDates(fields) || field.count ? `${T('nguoiGui')} không phải điền ô này. ${COUNT_RULE}` : 'Thêm hai ô Ngày vào biểu mẫu để dùng cách này.' }}</p>
              <template v-if="field.count">
                <UiField id="fb-count-from" label="Từ ngày"><UiSelect id="fb-count-from" :model-value="field.count.from" :options="dates" @update:model-value="setDate('from', $event)" /></UiField>
                <UiField id="fb-count-to" label="Đến ngày"><UiSelect id="fb-count-to" :model-value="field.count.to" :options="dates" @update:model-value="setDate('to', $event)" /></UiField>
              </template>
            </div>
            <UiField v-if="!noMeaning && !field.count && field.type !== 'file' && !isDeviceKind(field.type)" id="fb-meaning" label="Ý nghĩa của mục">
              <UiSelect ref="meaningRef" id="fb-meaning" :autofocus="focusPart === 'meaning'" :model-value="field.meaning || ''" :options="meaningOptions" @update:model-value="mean" />
            </UiField>
            <template v-if="node.kind === 'start' && !isTitle && (field.type === 'string' || field.personal)">
              <UiField id="fb-ca-nhan" label="Dữ liệu cá nhân" :hint="CA_NHAN_Y[kieuCaNhanOf(field)]">
                <UiSelect id="fb-ca-nhan" :model-value="kieuCaNhanOf(field)" :options="CA_NHAN" @update:model-value="thay(datCaNhan(field, $event))" />
              </UiField>
              <UiDisclosure v-if="field.personal && field.personal.kind !== 'cccd'" summary="Nâng cao">
                <div class="mt-3 flex flex-col gap-3">
                  <label v-if="field.personal.mode === 'hash'" class="flex items-center gap-2 text-body">
                    <input id="fb-dinh-danh" type="checkbox" :checked="!!field.personal.identity" @change="thay(datDinhDanh(field, ($event.target as HTMLInputElement).checked))" />
                    Dùng để nhận ra một người (mỗi người một số mỗi ngày)
                  </label>
                  <UiField id="fb-dd-kieu" label="Kiểm tra khi nhập">
                    <UiSelect id="fb-dd-kieu" :model-value="field.personal.format?.chars ?? ''" :options="[{ value: '', label: 'Không kiểm tra' }, { value: 'digits', label: 'Chỉ chữ số' }, { value: 'alnum', label: 'Chữ và số' }]" @update:model-value="dinhDang({ chars: $event })" />
                  </UiField>
                  <div v-if="field.personal.format" class="grid grid-cols-2 gap-3">
                    <UiField id="fb-dd-min" label="Ít nhất (ký tự)"><input id="fb-dd-min" type="number" min="1" max="64" :class="input" :value="field.personal.format.min" @change="dinhDang({ min: ($event.target as HTMLInputElement).value })" /></UiField>
                    <UiField id="fb-dd-max" label="Nhiều nhất (ký tự)"><input id="fb-dd-max" type="number" min="1" max="64" :class="input" :value="field.personal.format.max" @change="dinhDang({ max: ($event.target as HTMLInputElement).value })" /></UiField>
                  </div>
                  <p v-if="field.personal.extract?.length" class="text-small text-fog">Mục này có {{ field.personal.extract.length }} phần được tách ra thành dữ liệu riêng; phần đó khai trong tệp gói {{ t('quyTrinh') }}.</p>
                </div>
              </UiDisclosure>
            </template>
            <div v-if="field.type === 'enum'" class="flex flex-col gap-2">
              <div class="flex items-center justify-between">
                <span class="text-small font-semibold text-charcoal">Danh sách lựa chọn</span>
                <span class="rounded-pill bg-paper px-2 py-0.5 text-label font-semibold text-steel tabular-nums">{{ field.values?.length ?? 0 }}</span>
              </div>
              <div class="flex flex-col gap-1.5 rounded-md border border-ash bg-paper-soft/70 p-2">
                <div v-for="(v, c) in field.values" :key="v.id" class="flex items-center gap-1.5">
                  <span class="w-5 shrink-0 text-center text-label font-semibold text-fog tabular-nums">{{ c + 1 }}</span>
                  <label :for="`fb-v${c}`" class="sr-only">Tên lựa chọn</label>
                  <input :id="`fb-v${c}`" :class="input" class="min-w-0 flex-1" maxlength="200" :value="v.name" @change="values((vs) => vs.map((x, k) => (k === c ? { ...x, name: ($event.target as HTMLInputElement).value } : x)))" />
                  <button :id="`fb-v${c}-del`" type="button" :aria-label="`Bỏ lựa chọn ${v.name}`" :disabled="field.values!.length < 2"
                    class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-button text-fog transition-colors hover:bg-red-tint hover:text-red disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-fog"
                    @click="values((vs) => vs.filter((_, k) => k !== c))">
                    <FieldKindIcon name="trash" />
                  </button>
                </div>
                <button id="fb-v-add" type="button"
                  class="mt-1 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-button border border-dashed border-field bg-canvas text-small font-semibold text-blue transition-colors hover:border-blue hover:bg-blue-tint"
                  @click="values((vs) => [...vs, { id: newEnumId(field), name: `Lựa chọn ${vs.length + 1}` }])">
                  <FieldKindIcon name="plus" />Thêm lựa chọn
                </button>
              </div>
            </div>
          </template>
        </div>
        <div v-if="field" class="flex shrink-0 items-center justify-between gap-2 border-t border-ash bg-paper-soft/80 px-4 py-2.5">
          <div class="inline-flex items-center overflow-hidden rounded-button border border-field bg-canvas">
            <button id="fb-up" type="button" aria-label="Chuyển mục này lên" :disabled="at === 0"
              class="inline-flex h-8 cursor-pointer items-center gap-1 border-r border-ash px-2.5 text-micro font-medium text-charcoal transition-colors hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40"
              @click="shift(-1)">
              <FieldKindIcon name="up" class="size-3.5" />Lên
            </button>
            <button id="fb-down" type="button" aria-label="Chuyển mục này xuống" :disabled="at === fields.length - 1"
              class="inline-flex h-8 cursor-pointer items-center gap-1 px-2.5 text-micro font-medium text-charcoal transition-colors hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40"
              @click="shift(1)">
              <FieldKindIcon name="down" class="size-3.5" />Xuống
            </button>
          </div>
          <button v-if="!isTitle" ref="delRef" id="fb-del" type="button" :data-autofocus="focusPart === 'delete' ? '' : undefined"
            class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-button px-2.5 text-micro font-semibold text-red transition-colors hover:bg-red-tint"
            @click="remove">
            <FieldKindIcon name="trash" class="size-3.5" />Xóa mục
          </button>
          <span v-else class="inline-flex items-center gap-1 text-micro text-fog">
            <FieldKindIcon name="lock" class="size-3.5" />Mục cố định
          </span>
        </div>
      </section>
    </div>
  </UiDialog>
</template>
