<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender form builder: field kinds on the left, the live form in the middle, the selected field's settings on the right. One setProps op per change. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import { t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import { newEnumId } from '../model/blocks.ts'
import { MEANING_LABEL } from '../model/contract.ts'
import { DEVICE_KINDS, KINDS, KIND_MIME, isDeviceKind, addFieldOps, meaningsOf, moveFieldOps, patchFieldOps, removeFieldOps, retypeField, fieldFindings, type FormFieldNode } from '../model/form-fields.ts'
import { cleanText } from '../model/text.ts'
import type { CanvasEnumValue, CanvasField, CanvasFieldType, CanvasFinding, CanvasGraph, GraphOp } from '../model/types.ts'
import type { FocusableEl, FocusTarget } from '../forms/form-props.ts'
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
const ICON: Record<string, string> = { string: 'Aa', long: '#', enum: '◉', file: '📎', ...Object.fromEntries(DEVICE_KINDS.map((k) => [k.value, k.icon])) }
const kinds = computed(() => KINDS.filter((k) => !(props.noFile && k.value === 'file')))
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
</script>

<template>
  <UiDialog :open="open" full info :title="title || `Biểu mẫu ${t('nguoiGui')}`" description="Bấm một loại ô để thêm vào cuối biểu mẫu, hoặc kéo vào vị trí muốn đặt." @close="emit('close')">
    <div class="flex min-w-0 flex-col gap-4 md:flex-row">
      <section aria-label="Loại ô" class="flex shrink-0 flex-col gap-2 md:w-56">
        <h4 class="text-small font-semibold">Loại ô</h4>
        <UiButton v-for="k in kinds" :id="`fb-add-${k.value}`" :key="k.value" draggable="true" :aria-label="`Thêm ô ${k.label}`" :disabled="k.value === 'file' && hasFile"
          @click="add(k.value)" @dragstart="dragKind($event, k.value)">
          {{ ICON[k.value] }} {{ k.label }}
        </UiButton>
        <p v-if="hasFile && !noFile" class="text-micro text-fog">Mỗi biểu mẫu chỉ có một tệp đính kèm.</p>
      </section>
      <section aria-label="Xem trước" class="min-w-0 flex-1">
        <h4 class="mb-2 text-small font-semibold">Xem trước</h4>
        <FieldPreview :fields="fields" :selected="selected" @select="selected = $event" @drop="add($event.type, $event.index)" @move="send(moveFieldOps(node as FormFieldNode, $event.from, $event.to))" />
        <ul v-if="mine.length" class="mt-3 flex flex-col gap-1">
          <li v-for="(f, i) in mine" :key="i" class="text-small" :class="f.severity === 'error' ? 'text-red-deep' : 'text-charcoal'">{{ f.message }}</li>
        </ul>
      </section>
      <section aria-label="Cài đặt ô" :data-selected-field-id="field?.id ?? ''" class="flex min-w-0 shrink-0 flex-col gap-3 md:w-80">
        <h4 class="text-small font-semibold">Cài đặt ô</h4>
        <div v-if="focusTarget?.title" id="fb-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
          <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
          <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
        </div>
        <p v-if="!field" class="text-small text-fog">Chọn một ô trong biểu mẫu để chỉnh.</p>
        <template v-else>
          <UiField id="fb-name" label="Tên mục">
            <input ref="nameRef" id="fb-name" :data-autofocus="focusPart === 'name' ? '' : undefined" :class="control" maxlength="200" :value="field.name" @change="rename($event)" />
          </UiField>
          <UiField id="fb-type" label="Kiểu" :hint="isTitle ? 'Tiêu đề luôn là chữ và bắt buộc.' : DEVICE_KINDS.find((k) => k.value === field.type)?.hint">
            <UiSelect ref="typeRef" id="fb-type" compact :autofocus="focusPart === 'type'" :disabled="lockTitleType" :model-value="field.type" :options="kinds.filter((k) => k.value !== 'file' || field.type === 'file')" @update:model-value="retype" />
          </UiField>
          <label class="flex items-center gap-2 text-body" :class="focusPart === 'required' && 'rounded-button border border-blue bg-blue-tint/40 px-2 py-1'">
            <input ref="requiredRef" id="fb-required" :data-autofocus="focusPart === 'required' ? '' : undefined" type="checkbox" :checked="field.required" :disabled="lockTitleReq" @change="patch({ required: ($event.target as HTMLInputElement).checked })" />
            Bắt buộc
          </label>
          <UiField id="fb-hint" label="Gợi ý">
            <input ref="hintRef" id="fb-hint" :data-autofocus="focusPart === 'hint' ? '' : undefined" :class="control" maxlength="200" placeholder="Hướng dẫn ngắn hiện dưới ô điền" :value="field.hint ?? ''" @change="setHint($event)" />
          </UiField>
          <UiField v-if="!noMeaning && field.type !== 'file' && !isDeviceKind(field.type)" id="fb-meaning" label="Ý nghĩa của mục">
            <UiSelect ref="meaningRef" id="fb-meaning" compact :autofocus="focusPart === 'meaning'" :model-value="field.meaning || ''" :options="meaningOptions" @update:model-value="mean" />
          </UiField>
          <div v-if="field.type === 'enum'" class="flex flex-col gap-2">
            <div v-for="(v, c) in field.values" :key="v.id" class="flex items-center gap-2">
              <label :for="`fb-v${c}`" class="sr-only">Tên lựa chọn</label>
              <input :id="`fb-v${c}`" :class="control" maxlength="200" :value="v.name" @change="values((vs) => vs.map((x, k) => (k === c ? { ...x, name: ($event.target as HTMLInputElement).value } : x)))" />
              <UiButton :id="`fb-v${c}-del`" variant="link-danger" :aria-label="`Bỏ lựa chọn ${v.name}`" :disabled="field.values!.length < 2" @click="values((vs) => vs.filter((_, k) => k !== c))">Bỏ</UiButton>
            </div>
            <div><UiButton id="fb-v-add" @click="values((vs) => [...vs, { id: newEnumId(field), name: `Lựa chọn ${vs.length + 1}` }])">Thêm lựa chọn</UiButton></div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton id="fb-up" size="sm" aria-label="Chuyển mục này lên" :disabled="at === 0" @click="shift(-1)">↑</UiButton>
            <UiButton id="fb-down" size="sm" aria-label="Chuyển mục này xuống" :disabled="at === fields.length - 1" @click="shift(1)">↓</UiButton>
            <UiButton v-if="!isTitle" ref="delRef" id="fb-del" :data-autofocus="focusPart === 'delete' ? '' : undefined" variant="link-danger" @click="remove">Xóa mục</UiButton>
          </div>
        </template>
      </section>
    </div>
  </UiDialog>
</template>
