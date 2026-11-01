<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { nextTick } from 'vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import { control } from '../../ui/classes.js'
import { t } from '../../terms.js'
import { stepProps } from './step-props.js'
import {
  errorAt, addField, patchField, moveField, removeField, setFieldType, typeLocked, requiredLocked, hasFileField,
  addChoice, patchChoice, removeChoice,
} from './form-state.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])

const KINDS = [{ value: 'string', label: 'Chữ' }, { value: 'long', label: 'Số' }, { value: 'enum', label: 'Lựa chọn' }, { value: 'file', label: 'Tệp' }]

// The choices an item had when it left "Lựa chọn", by position, so going back restores them (the spec cannot hold `values` on
// another kind). Moving or deleting an item moves its entry with it.
let kept = []

const update = (next) => emit('update', next)
const add = () => update(addField(props.spec))
const patch = (i, change) => update(patchField(props.spec, i, change))
const remove = (i) => { kept.splice(i, 1); update(removeField(props.spec, i)) }
const retype = (i, type) => {
  const field = props.spec.fields[i]
  if (field.type === 'enum' && type !== 'enum') kept[i] = field.values ?? []
  update(setFieldType(props.spec, i, type, type === 'enum' ? kept[i] ?? null : null))
}

// After a move the same button of the moved card takes focus, or the other arrow when this one is now disabled.
const move = async (i, delta) => {
  const to = i + delta
  if (to < 0 || to >= props.spec.fields.length) return
  kept.splice(to, 0, kept.splice(i, 1)[0])
  update(moveField(props.spec, i, delta))
  await nextTick()
  const last = props.spec.fields.length - 1
  const same = delta < 0 ? 'up' : 'down'
  const other = delta < 0 ? 'down' : 'up'
  const blocked = (delta < 0 && to === 0) || (delta > 0 && to === last)
  document.getElementById(`d-item-${to}-${blocked ? other : same}`)?.focus()
}

// Errors on this card that no control above shows: the name, the kind, the choices and each choice's name have their own place.
const pathOf = (e) => String(e.field ?? '').replace(/\[(\d+)\]/g, '.$1')
const footErrors = (i, f) => {
  const prefix = `fields.${i}`
  const placed = f.type === 'enum' ? /^\.(name|type|values|values\.\d+\.name)$/ : /^\.(name|type)$/
  return props.errors.filter((e) => {
    const path = pathOf(e)
    return (path === prefix || path.startsWith(`${prefix}.`)) && !placed.test(path.slice(prefix.length))
  }).map((e) => e.message)
}
</script>

<template>
  <UiPanel title="Mục cần điền" :description="`Những gì ${t('nguoiGui')} điền khi gửi ${t('deNghi')}.`">
    <template v-if="!spec.fields.length">
      <p class="text-fog">Chưa có mục nào. Thêm mục đầu tiên, ví dụ "Nội dung cần xử lý".</p>
      <p v-if="errorAt(errors, 'fields')" role="alert" class="mt-2 text-small text-red-deep">{{ errorAt(errors, 'fields') }}</p>
    </template>
    <p v-else-if="errorAt(errors, 'fields')" role="alert" class="mb-3 text-small text-red-deep">{{ errorAt(errors, 'fields') }}</p>

    <div class="flex flex-col gap-4">
      <div v-for="(f, i) in spec.fields" :key="i" class="flex flex-col gap-3 rounded-card border border-ash p-4">
        <div class="grid gap-4 md:grid-cols-2">
          <UiField :id="`d-item-${i}-name`" label="Tên mục" required :error="errorAt(errors, `fields.${i}.name`)" v-slot="{ attrs }">
            <input :id="`d-item-${i}-name`" v-bind="attrs" :class="control" placeholder="Ví dụ: Nội dung cần xử lý" :value="f.name"
              @input="patch(i, { name: $event.target.value })" />
          </UiField>
          <UiField :id="`d-item-${i}-type`" label="Kiểu" :hint="f.type === 'long' ? 'Chỉ nhận số nguyên.' : undefined" :error="errorAt(errors, `fields.${i}.type`)" v-slot="{ attrs }">
            <select :id="`d-item-${i}-type`" v-bind="attrs" :class="control" :disabled="typeLocked(f)" @change="retype(i, $event.target.value)">
              <option v-for="k in KINDS" :key="k.value" :value="k.value" :selected="f.type === k.value" :disabled="k.value === 'file' && hasFileField(spec, i)">{{ k.label }}</option>
            </select>
          </UiField>
        </div>

        <label class="flex items-center gap-2 text-body">
          <input :id="`d-item-${i}-required`" type="checkbox" :checked="f.required" :disabled="requiredLocked(f)" @change="patch(i, { required: $event.target.checked })" />
          Bắt buộc
        </label>
        <small v-if="f.id === 'title'" class="text-micro text-fog">{{ `Mục này là tiêu đề hiện trong ${t('hopViec')}, tối đa 200 ký tự, nên luôn bắt buộc và không đổi kiểu.` }}</small>
        <small v-else-if="f.id === 'attachment'" class="text-micro text-fog">Mục này giữ tệp đính kèm, nên không đổi kiểu.</small>

        <div v-if="f.type === 'enum'" class="flex flex-col gap-2">
          <h3 class="text-small font-medium">Các lựa chọn</h3>
          <div v-for="(v, c) in f.values ?? []" :key="c" class="flex flex-col gap-1">
            <div class="flex items-center gap-2">
              <label :for="`d-item-${i}-choice-${c}`" class="sr-only">{{ `Lựa chọn ${c + 1}` }}</label>
              <input :id="`d-item-${i}-choice-${c}`" :class="control" :value="v.name"
                v-bind="errorAt(errors, `fields.${i}.values.${c}.name`) ? { 'aria-invalid': 'true', 'aria-describedby': `d-item-${i}-choice-${c}-error` } : {}"
                @input="update(patchChoice(spec, i, c, $event.target.value))" />
              <UiButton variant="link-danger" @click="update(removeChoice(spec, i, c))">Bỏ</UiButton>
            </div>
            <small v-if="errorAt(errors, `fields.${i}.values.${c}.name`)" :id="`d-item-${i}-choice-${c}-error`" class="text-small text-red-deep">{{ errorAt(errors, `fields.${i}.values.${c}.name`) }}</small>
          </div>
          <div><UiButton @click="update(addChoice(spec, i))">Thêm lựa chọn</UiButton></div>
          <p v-if="errorAt(errors, `fields.${i}.values`)" role="alert" class="text-small text-red-deep">{{ errorAt(errors, `fields.${i}.values`) }}</p>
        </div>

        <p v-for="(m, k) in footErrors(i, f)" :key="k" role="alert" class="text-small text-red-deep">{{ m }}</p>

        <div class="flex flex-wrap items-center gap-2">
          <UiButton :id="`d-item-${i}-up`" size="sm" aria-label="Chuyển mục này lên" :disabled="i === 0" @click="move(i, -1)">↑</UiButton>
          <UiButton :id="`d-item-${i}-down`" size="sm" aria-label="Chuyển mục này xuống" :disabled="i === spec.fields.length - 1" @click="move(i, 1)">↓</UiButton>
          <UiButton variant="link-danger" @click="remove(i)">Xóa mục</UiButton>
        </div>
      </div>
    </div>

    <div class="mt-4"><UiButton @click="add">Thêm mục</UiButton></div>
  </UiPanel>
</template>
