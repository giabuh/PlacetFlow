<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender form builder: field kinds on the left, the live form in the middle, the selected field's settings on the right. One setProps op per change. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { t } from '../../../core/terms.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import { newEnumId } from '../model/blocks.js'
import { MEANING_LABEL } from '../model/contract.js'
import { KINDS, KIND_MIME, addFieldOps, meaningsOf, moveFieldOps, patchFieldOps, removeFieldOps, retypeField, fieldFindings } from '../model/form-fields.js'
import FieldPreview from './FieldPreview.vue'

const props = defineProps({ open: Boolean, title: { type: String, default: '' }, noFile: Boolean, noMeaning: Boolean, graph: { type: Object, required: true }, node: { type: Object, required: true }, findings: { type: Array, default: () => [] } })
const emit = defineEmits(['ops', 'close'])
const ICON = { string: 'Aa', long: '#', enum: '◉', file: '📎' }
const kinds = computed(() => KINDS.filter((k) => !(props.noFile && k.value === 'file')))
const fields = computed(() => props.node.props.fields ?? [])
const mine = computed(() => fieldFindings(props.findings))
const selected = ref(fields.value[0]?.id ?? null)
const at = computed(() => fields.value.findIndex((f) => f.id === selected.value))
const field = computed(() => fields.value[at.value])
const isTitle = computed(() => field.value?.id === 'title')
const hasFile = computed(() => fields.value.some((f) => f.type === 'file' || f.id === 'attachment'))
// A removed field leaves nothing selected.
watch(fields, (list) => { if (!list.some((f) => f.id === selected.value)) selected.value = list[0]?.id ?? null })

const send = (ops) => ops.length && emit('ops', ops)
function add(type, index) {
  const ops = addFieldOps(props.graph, props.node, type, index)
  if (!ops.length) return
  selected.value = ops[0].value[Math.min(index ?? fields.value.length, fields.value.length)].id
  send(ops)
}
// A blank name is refused (a field is never nameless): the box shows the kept name again.
function rename(event) {
  const name = event.target.value.trim()
  if (name) patch({ name })
  else event.target.value = field.value.name
}
const patch = (change) => send(patchFieldOps(props.node, at.value, change))
const set = (list) => send([{ op: 'setProps', id: props.node.id, path: 'props.fields', value: list }])
const retype = (type) => set(fields.value.map((f, k) => (k === at.value ? retypeField(f, type, 'Lựa chọn 1') : f)))
const mean = (meaning) => {
  const { meaning: _old, ...rest } = field.value
  set(fields.value.map((f, k) => (k === at.value ? (meaning ? { ...rest, meaning } : rest) : f)))
}
const values = (fn) => patch({ values: fn(field.value.values) })
const shift = (d) => send(moveFieldOps(props.node, at.value, at.value + d))
const remove = () => send(removeFieldOps(props.node, at.value))
const dragKind = (event, type) => { event.dataTransfer?.setData(KIND_MIME, type) }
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
        <FieldPreview :fields="fields" :selected="selected" @select="selected = $event" @drop="add($event.type, $event.index)" @move="send(moveFieldOps(node, $event.from, $event.to))" />
        <ul v-if="mine.length" class="mt-3 flex flex-col gap-1">
          <li v-for="(f, i) in mine" :key="i" class="text-small" :class="f.severity === 'error' ? 'text-red-deep' : 'text-charcoal'">{{ f.message }}</li>
        </ul>
      </section>
      <section aria-label="Cài đặt ô" class="flex min-w-0 shrink-0 flex-col gap-3 md:w-80">
        <h4 class="text-small font-semibold">Cài đặt ô</h4>
        <p v-if="!field" class="text-small text-fog">Chọn một ô trong biểu mẫu để chỉnh.</p>
        <template v-else>
          <UiField id="fb-name" label="Tên mục">
            <input id="fb-name" :class="control" maxlength="200" :value="field.name" @change="rename($event)" />
          </UiField>
          <UiField id="fb-type" label="Kiểu" :hint="isTitle ? 'Tiêu đề luôn là chữ và bắt buộc.' : undefined">
            <UiSelect id="fb-type" compact :disabled="isTitle" :model-value="field.type" :options="kinds.filter((k) => k.value !== 'file' || field.type === 'file')" @update:model-value="retype" />
          </UiField>
          <label class="flex items-center gap-2 text-body">
            <input id="fb-required" type="checkbox" :checked="field.required" :disabled="isTitle" @change="patch({ required: $event.target.checked })" />
            Bắt buộc
          </label>
          <UiField v-if="!noMeaning && field.type !== 'file'" id="fb-meaning" label="Ý nghĩa với đồ thị tri thức">
            <UiSelect id="fb-meaning" compact :model-value="field.meaning || ''" :options="[{ value: '', label: 'Không' }, ...meaningsOf(field).map((m) => ({ value: m, label: MEANING_LABEL[m] }))]" @update:model-value="mean" />
          </UiField>
          <div v-if="field.type === 'enum'" class="flex flex-col gap-2">
            <div v-for="(v, c) in field.values" :key="v.id" class="flex items-center gap-2">
              <label :for="`fb-v${c}`" class="sr-only">Tên lựa chọn</label>
              <input :id="`fb-v${c}`" :class="control" maxlength="200" :value="v.name" @change="values((vs) => vs.map((x, k) => (k === c ? { ...x, name: $event.target.value } : x)))" />
              <UiButton :id="`fb-v${c}-del`" variant="link-danger" :aria-label="`Bỏ lựa chọn ${v.name}`" :disabled="field.values.length < 2" @click="values((vs) => vs.filter((_, k) => k !== c))">Bỏ</UiButton>
            </div>
            <div><UiButton id="fb-v-add" @click="values((vs) => [...vs, { id: newEnumId(field), name: `Lựa chọn ${vs.length + 1}` }])">Thêm lựa chọn</UiButton></div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton id="fb-up" size="sm" aria-label="Chuyển mục này lên" :disabled="at === 0" @click="shift(-1)">↑</UiButton>
            <UiButton id="fb-down" size="sm" aria-label="Chuyển mục này xuống" :disabled="at === fields.length - 1" @click="shift(1)">↓</UiButton>
            <UiButton v-if="!isTitle" id="fb-del" variant="link-danger" @click="remove">Xóa mục</UiButton>
          </div>
        </template>
      </section>
    </div>
  </UiDialog>
</template>
