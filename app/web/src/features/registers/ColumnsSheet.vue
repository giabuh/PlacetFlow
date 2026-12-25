<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The columns of a register: rename, hide, add. All of it is one change. due: opened to add what a reminder needs; date: a day, though there is one of another meaning. -->
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { types, type Field, type Sheet } from '../../../../server/registers/model.ts'
import { dueColumn } from '../../../../server/registers/inspection-list.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import type { Send } from './book.ts'
import { MAX_COLUMNS } from './paste.ts'

const props = defineProps<{ sheet: Sheet; send: Send; busy: boolean; due?: boolean; date?: boolean }>()
const emit = defineEmits<{ close: []; reminders: [] }>()
const old = props.sheet.fields.length
const row = (name: string, type: Field['type'] | '') => ({ name, type, hidden: false })
const list = ref([...props.sheet.fields.map((f) => ({ name: f.name, type: f.type as Field['type'] | '', hidden: !!f.hidden })),
  ...props.due && !props.sheet.fields.some((f) => f.type === 'team' && !f.hidden) ? [row('Nhóm phụ trách', 'team')] : [], ...props.due && (props.date || !props.sheet.fields.some(dueColumn)) ? [row(props.date ? 'Ngày cần nhắc' : 'Ngày kiểm tra', 'date')] : []])
const error = ref('')
const tried = ref(false)
const asking = ref(false)
const start = JSON.stringify(props.sheet.fields.map((f) => [f.name, f.type, !!f.hidden]))
const changed = computed(() => JSON.stringify(list.value.map((f) => [f.name, f.type, f.hidden])) !== start)
const nameError = (i: number) => {
  if (!tried.value) return ''
  const name = list.value[i]!.name.trim().toLowerCase()
  return !name ? 'Đặt tên cho cột này.' : ['mã', 'mã liên kết'].includes(name) ? 'Tên này đã dành cho cột mã.' : list.value.some((f, j) => j < i && f.name.trim().toLowerCase() === name) ? 'Tên này đã có ở cột khác.' : ''
}
const options = computed(() => (Object.entries(types) as [Field['type'], string][]).filter(([id]) => id !== 'lifecycle' || !props.sheet.fields.some((f) => f.type === 'lifecycle')).map(([value, label]) => ({ value, label })))
const focus = async (id: string) => { await nextTick(); document.getElementById(id)?.focus() }
function add() { list.value.push(row('', 'text')); void focus('name-' + (list.value.length - 1)) }
// Several names may be typed by now: they are not thrown away on a slip.
function close() { if (changed.value && !asking.value) { asking.value = true; void focus('columns-stay') } else emit('close') }
async function save() {
  tried.value = true
  error.value = ''
  asking.value = false
  const wrong = list.value.findIndex((_, i) => nameError(i))
  if (wrong >= 0) return void focus('name-' + wrong)
  if (!changed.value) return emit('close')
  const seen = JSON.stringify(props.sheet.fields)
  try {
    await props.send((now) => {
      if (JSON.stringify(now.fields) !== seen) throw new Error('Các cột vừa được đổi ở nơi khác. Đóng bảng này rồi mở lại để xem.')
      return { action: 'columns', fields: list.value }
    })
    toast({ title: 'Đã lưu các cột' })
    if (props.due) emit('reminders')
    else emit('close')
  } catch (e) { error.value = (e as Error).message }
}
</script>

<template>
  <UiSheet open title="Sửa cột" description="Ẩn một cột không làm mất dữ liệu. Bạn hiện lại được bất cứ lúc nào." :busy="busy" full @close="close" @submit="save">
    <UiAlert v-if="asking" tone="wait">Bạn chưa lưu các thay đổi.<template #action><UiButton id="columns-stay" size="sm" @click="asking = false">Sửa tiếp</UiButton><UiButton size="sm" variant="quiet-danger" @click="emit('close')">Bỏ thay đổi</UiButton></template></UiAlert>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <ul class="divide-y divide-ash border-y border-ash">
      <li v-for="(f, i) in list" :key="i" class="flex flex-col gap-2 py-3.5">
        <UiField :id="'name-' + i" v-slot="{ attrs }" :label="i < old ? `Cột ${i + 1}` : 'Cột mới'" :hint="i >= old && f.type === 'team' ? 'Ghi nhóm nào lo dòng đó.' : ''" :error="nameError(i)"><input :id="'name-' + i" :data-autofocus="(due && i === old) || undefined" v-bind="attrs" v-model="f.name" maxlength="60" :class="input"></UiField>
        <div v-if="i < old" class="flex flex-wrap items-center justify-between gap-2 text-small text-steel">
          <span>{{ types[f.type as Field['type']] }}</span>
          <label v-if="f.type !== 'lifecycle'" class="flex min-h-8 items-center gap-2 text-body text-charcoal"><input :id="'hide-' + i" v-model="f.hidden" type="checkbox">Ẩn cột</label>
        </div>
        <div v-else class="flex flex-wrap items-end gap-3">
          <UiField :id="'kind-' + i" label="Loại" class="flex-1 basis-40"><UiSelect :id="'kind-' + i" v-model="f.type" :options="options" /></UiField>
          <UiButton variant="quiet-danger" :aria-label="`Gỡ cột ${f.name || 'mới'}`" @click="list.splice(i, 1)">Gỡ</UiButton>
        </div>
      </li>
    </ul>
    <UiButton id="add-column" icon="plus" class="self-start" :disabled="list.length >= MAX_COLUMNS" @click="add">Thêm cột</UiButton>
    <template #footer><UiButton :disabled="busy" @click="close">Hủy</UiButton><UiButton id="save-columns" type="submit" variant="primary" :loading="busy">Lưu</UiButton></template>
  </UiSheet>
</template>
