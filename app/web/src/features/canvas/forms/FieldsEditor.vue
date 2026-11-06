<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The list of fields of a start, staff or revise block: name, kind, required, the values of a choice and, on the start block, what the field means to the knowledge graph. One setProps op per change. -->
<script setup>
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { newFieldId, newEnumId } from '../model/blocks.js'
import { MEANINGS, MEANING_LABEL } from '../model/contract.js'

const props = defineProps({ graph: { type: Object, required: true }, node: { type: Object, required: true }, noFile: Boolean })
const emit = defineEmits(['ops'])

const KINDS = [{ value: 'string', label: 'Chữ' }, { value: 'long', label: 'Số' }, { value: 'enum', label: 'Chọn một' }, { value: 'file', label: 'Tệp' }]
const kinds = () => KINDS.filter((k) => !(props.noFile && k.value === 'file'))
const put = (fields) => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.fields', value: fields }])
const patch = (i, change) => put(props.node.props.fields.map((f, k) => (k === i ? { ...f, ...change } : f)))
// The amount is a number; the unit, category and vendor's tax code are text or a choice.
const fits = (meaning, type) => (meaning === 'amount' ? type === 'long' : type === 'string' || type === 'enum')
const meanings = (f) => MEANINGS.filter((m) => fits(m, f.type))
// `values` exists exactly on a choice (shape check), so leaving the kind drops it and a choice starts with one value; a
// meaning the new kind cannot hold is dropped too.
function retype(i, type) {
  put(props.node.props.fields.map((f, k) => {
    if (k !== i) return f
    const { values, meaning, ...rest } = f
    const kept = meaning && fits(meaning, type) ? { meaning } : {}
    return type === 'enum' ? { ...rest, type, values: values ?? [{ id: newEnumId({}), name: '' }], ...kept } : { ...rest, type, ...kept }
  }))
}
function mean(i, meaning) {
  put(props.node.props.fields.map((f, k) => {
    if (k !== i) return f
    const { meaning: _old, ...rest } = f
    return meaning ? { ...rest, meaning } : rest
  }))
}
const add = () => put([...props.node.props.fields, { id: newFieldId(props.graph), name: '', type: 'string', required: false }])
const remove = (i) => put(props.node.props.fields.filter((_, k) => k !== i))
function move(i, d) {
  const list = [...props.node.props.fields]
  const to = i + d
  if (to < 0 || to >= list.length) return
  list.splice(to, 0, list.splice(i, 1)[0])
  put(list)
}
const values = (i, fn) => patch(i, { values: fn(props.node.props.fields[i].values) })
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-for="(f, i) in node.props.fields" :key="f.id" class="flex flex-col gap-3 rounded-card border border-ash p-3">
      <UiField :id="`i-f${i}-name`" label="Tên mục">
        <input :id="`i-f${i}-name`" :class="control" maxlength="200" :value="f.name" @change="patch(i, { name: $event.target.value })" />
      </UiField>
      <UiField :id="`i-f${i}-type`" label="Kiểu">
        <select :id="`i-f${i}-type`" :class="control" @change="retype(i, $event.target.value)">
          <option v-for="k in kinds()" :key="k.value" :value="k.value" :selected="f.type === k.value">{{ k.label }}</option>
        </select>
      </UiField>
      <label class="flex items-center gap-2 text-body">
        <input :id="`i-f${i}-required`" type="checkbox" :checked="f.required" @change="patch(i, { required: $event.target.checked })" />
        Bắt buộc
      </label>
      <UiField v-if="node.kind === 'start' && f.type !== 'file'" :id="`i-f${i}-meaning`" label="Ý nghĩa với đồ thị tri thức">
        <select :id="`i-f${i}-meaning`" :class="control" @change="mean(i, $event.target.value)">
          <option value="" :selected="!f.meaning">Không</option>
          <option v-for="m in meanings(f)" :key="m" :value="m" :selected="f.meaning === m">{{ MEANING_LABEL[m] }}</option>
        </select>
      </UiField>
      <div v-if="f.type === 'enum'" class="flex flex-col gap-2">
        <div v-for="(v, c) in f.values" :key="v.id" class="flex items-center gap-2">
          <label :for="`i-f${i}-v${c}`" class="sr-only">Tên lựa chọn</label>
          <input :id="`i-f${i}-v${c}`" :class="control" maxlength="200" :value="v.name" @change="values(i, (vs) => vs.map((x, k) => (k === c ? { ...x, name: $event.target.value } : x)))" />
          <UiButton :id="`i-f${i}-v${c}-del`" variant="link-danger" :disabled="f.values.length < 2" @click="values(i, (vs) => vs.filter((_, k) => k !== c))">Bỏ</UiButton>
        </div>
        <div><UiButton :id="`i-f${i}-v-add`" @click="values(i, (vs) => [...vs, { id: newEnumId(f), name: '' }])">Thêm lựa chọn</UiButton></div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton :id="`i-f${i}-up`" size="sm" aria-label="Chuyển mục này lên" :disabled="i === 0" @click="move(i, -1)">↑</UiButton>
        <UiButton :id="`i-f${i}-down`" size="sm" aria-label="Chuyển mục này xuống" :disabled="i === node.props.fields.length - 1" @click="move(i, 1)">↓</UiButton>
        <UiButton :id="`i-f${i}-del`" variant="link-danger" @click="remove(i)">Xóa mục</UiButton>
      </div>
    </div>
    <div><UiButton id="i-f-add" @click="add">Thêm mục</UiButton></div>
  </div>
</template>
