<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One new row. What was typed stays when the sheet is closed; a mistake is told at its field. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { check, controlled, fold, headers, usesTeams, type Pasted, type PreviewRow, type Sheet } from '../../../../server/registers/model.ts'
import { routeOf } from '../../core/router.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import { input } from '../../ui/classes.ts'
import CellInput from './CellInput.vue'
import type { Send } from './book.ts'
import { kept, rowOf } from './kept.ts'
import { toText } from './paste.ts'

const props = defineProps<{ open: boolean; sheet: Sheet; send: Send; busy: boolean }>()
const emit = defineEmits<{ close: []; row: [id: string] }>()
const place = computed(() => rowOf(props.sheet.id))
const first = computed(() => (props.sheet.parent ? 2 : 1))
const fields = computed(() => props.sheet.fields.filter((f) => !controlled(f) && !f.hidden))
// By place, so what was typed before the owner changed the columns no longer fits.
const cells = computed(() => { const now = headers(props.sheet), typed = kept.get(place.value)?.cells; return now.map((_, i) => (typed?.length === now.length ? typed[i]! : '')) })
function type(i: number, value: string) {
  const now = cells.value.map((v, j) => (j === i ? value : v))
  if (now.some(Boolean)) kept.set(place.value, { cells: now })
  else kept.delete(place.value)
}
const tried = ref(false)
const error = ref('')
watch(() => props.open, () => { tried.value = false; error.value = '' })
const asSheet = (): Pasted => ({ titles: headers(props.sheet), rows: [{ row: 2, cells: cells.value.map((v) => v.trim()) }] })
const verdict = (sheet: Sheet): PreviewRow => check(sheet, asSheet()).rows[0]!
// An empty code is a field not filled in yet, not a code that is too short.
const errors = computed((): Record<number, string> => {
  if (!tried.value) return {}
  const found = { ...verdict(props.sheet).cells }
  if (!cells.value[0]!.trim()) found[0] = 'Điền mã của dòng này.'
  if (props.sheet.parent && !cells.value[1]) found[1] = 'Chọn dòng được liên kết.'
  return found
})
const twin = computed(() => { const code = cells.value[0]!.trim(); return code ? props.sheet.rows.find((r) => fold(r.code) === fold(code)) : undefined })
const goTo = async () => { await nextTick(); const at = Object.keys(errors.value)[0]; if (at !== undefined) document.getElementById('row-' + at)?.focus() }
async function save() {
  tried.value = true
  error.value = ''
  if (verdict(props.sheet).errors.length) return goTo()
  const code = cells.value[0]!.trim()
  try {
    await props.send((now) => {
      if (verdict(now).errors.length) throw new Error('Mã này vừa được người khác thêm vào sổ.')
      return { action: 'insert', text: toText(asSheet()), confirm: true }
    })
    kept.delete(place.value)
    emit('close')
    toast({ title: `Đã thêm ${code} vào ${props.sheet.name}` })
  } catch (e) { error.value = (e as Error).message; void goTo() }
}
</script>

<template>
  <UiSheet :open="open" title="Thêm dòng" :description="sheet.name" :busy="busy" full @close="emit('close')" @submit="save">
    <template v-if="sheet.parent && !sheet.links.length">
      <p class="text-body">Mỗi dòng của sổ này thuộc về một dòng của sổ khác, mà sổ đó chưa có dòng nào.</p>
      <UiButton class="self-start" :href="routeOf('register', { id: sheet.parent })">Mở sổ được liên kết</UiButton>
    </template>
    <template v-else>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiField id="row-0" v-slot="{ attrs }" label="Mã" required hint="Dùng mã có sẵn, như số thiết bị hoặc số hợp đồng. Mỗi mã chỉ dùng một lần." :error="twin && errors[0] ? `Mã ${twin.code} đã có trong sổ.` : errors[0]">
        <input id="row-0" v-bind="attrs" :value="cells[0]" maxlength="80" :class="input" autocomplete="off" @input="type(0, ($event.target as HTMLInputElement).value)">
      </UiField>
      <UiButton v-if="twin && errors[0]" variant="quiet" class="self-start" @click="emit('row', twin.id)">Mở dòng {{ twin.code }}</UiButton>
      <UiField v-if="sheet.parent" id="row-1" label="Thuộc về" required :error="errors[1]">
        <UiSelect id="row-1" :model-value="cells[1]" placeholder="Chọn mã" :invalid="!!errors[1]" :options="sheet.links.map((l) => ({ value: l.code, label: l.code }))" @update:model-value="type(1, String($event))" />
      </UiField>
      <CellInput v-for="(f, i) in fields" :id="`row-${i + first}`" :key="i" :field="f" :model-value="cells[i + first]!" :teams="usesTeams(sheet) ? sheet.teams ?? [] : []" :error="errors[i + first]" @update:model-value="type(i + first, $event)" />
    </template>
    <template v-if="!sheet.parent || sheet.links.length" #footer><UiButton :disabled="busy" @click="emit('close')">Đóng</UiButton><UiButton id="save-row" type="submit" variant="primary" :loading="busy">Lưu dòng</UiButton></template>
  </UiSheet>
</template>
