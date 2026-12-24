<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The "Sửa" dialog of a Lựa chọn column: rename the values the designer typed, remove values, see where each is used. A rename changes the label only, so no rule or branch breaks. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import { input } from '../../../ui/classes.ts'
import UiDialog from '../../../ui/UiDialog.vue'
import RemoveButton from './RemoveButton.vue'
import ValueIcon from './ValueIcon.vue'
import { sameName, valueKey, valueLabel } from '../model/output-values.ts'
import type { CanvasCatalogRole, CanvasOutputValue, CanvasTableOutput } from '../model/types.ts'

const props = defineProps({
  open: Boolean,
  output: { type: Object as PropType<Pick<CanvasTableOutput, 'name' | 'type' | 'values'> & { label?: string }>, required: true },
  usage: { type: Map as PropType<Map<string, number>>, default: () => new Map() },
  roles: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] }
})
const emit = defineEmits(['update', 'close'])
const values = () => props.output.values ?? []
// An unnamed Đúng/Sai value reads Có/Không, never true/false.
const nameOf = (v: CanvasOutputValue, roles: CanvasCatalogRole[]) => (typeof v.code === 'boolean' && !v.label ? (v.code ? 'Có' : 'Không') : valueLabel(v, roles))
const editable = (v: CanvasOutputValue) => v.from === 'custom'
// The row whose typed name already belongs to another value.
const dupe = ref(-1)
// A name a person typed is never emptied (the slug code would show instead) and never repeats another value's name.
function rename(i: number, label: string) {
  const v = values()[i]
  dupe.value = -1
  if (typeof v.code === 'string' && !label.trim()) return
  if (label.trim() && values().some((o, k) => k !== i && sameName(nameOf(o, props.roles), label))) { dupe.value = i; return }
  emit('update', values().map((x, k) => (k === i ? { ...x, label } : x)))
}
const settle = (i: number, e: Event) => { dupe.value = -1; (e.target as HTMLInputElement).value = values()[i].label as string }
const remove = (i: number) => emit('update', values().filter((_, k) => k !== i))
const blank = (v: CanvasOutputValue) => (typeof v.code === 'boolean' ? (v.code ? 'Có' : 'Không') : typeof v.code === 'number' ? String(v.code) : 'Tên giá trị')
</script>

<template>
  <UiDialog info close-label="Xong" close-id="vl-done" :open="open" :title="`Giá trị của ${output.label || 'cột này'}`" @close="emit('close')">
    <ul class="flex flex-col gap-2">
      <li v-for="(v, n) in values()" :key="valueKey(v)" class="flex flex-wrap items-center gap-2">
        <ValueIcon v-if="v.from === 'group'" kind="group" class="size-4 shrink-0 text-fog" />
        <span v-else class="w-4 shrink-0"></span>
        <input v-if="editable(v)" :id="`vl-${n}-label`" :class="[input, 'min-w-0 grow']" type="text" aria-label="Tên giá trị" :value="v.label" :placeholder="blank(v)" :aria-describedby="dupe === n ? `vl-${n}-dupe` : undefined" @input="rename(n, ($event.target as HTMLInputElement).value)" @blur="settle(n, $event)" />
        <span v-else :id="`vl-${n}-label`" class="min-w-0 grow wrap-anywhere">{{ nameOf(v, roles) }}</span>
        <span :id="`vl-${n}-use`" class="shrink-0 text-small text-fog">{{ `${usage.get(valueKey(v)) ?? 0} chỗ dùng` }}</span>
        <RemoveButton v-if="typeof v.code !== 'boolean'" :id="`vl-${n}-del`" :title="`Bỏ ${nameOf(v, roles)}`" :aria-label="`Bỏ ${nameOf(v, roles)}`" @click="remove(n)" />
        <span v-else class="size-9 shrink-0"></span>
        <p v-if="dupe === n" :id="`vl-${n}-dupe`" class="basis-full pl-6 text-small text-red">Đã có giá trị này.</p>
      </li>
    </ul>
    <p class="text-small text-fog">Tên nhóm theo tổ chức nên không sửa ở đây. Đổi tên giá trị tự đặt không làm hỏng quy tắc hay trường hợp nào.</p>
  </UiDialog>
</template>
