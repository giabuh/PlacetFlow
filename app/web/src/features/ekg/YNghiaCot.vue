<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What each row of a source is and what its columns mean, for whoever corrects the proposal: the head of a unit for their file
     (NapTep.vue), the system administrator for any source (DangKyNguon.vue). -->
<script setup lang="ts">
import { computed } from 'vue'
import { KEY, setKind, setMeaning, type SourceForm } from './ban-do.ts'
import { shapeText } from './lien-thong.ts'
import type { Column, ColumnShapes, Concepts } from './tep.ts'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'

const props = defineProps<{ columns: Column[]; concepts: Concepts; shapes?: ColumnShapes; examples?: Record<string, string[]>; file?: boolean; disabled?: boolean }>()
const form = defineModel<SourceForm>({ required: true })
// Another kind can be tried without losing the columns of the first: coming back to a kind finds it as it was left.
const left = new Map<string, SourceForm>()
const place = (kind: string) => `${form.value.view}|${kind}`
function pickKind(kind: string) {
  left.set(place(form.value.thuc_the), form.value)
  form.value = left.get(place(kind)) ?? setKind(form.value, kind)
}
const hint = (name: string) => (props.examples ? props.examples[name]?.length && `Ví dụ: ${props.examples[name]!.join('; ')}` : shapeText(props.shapes?.[name]))
const kinds = computed(() => [{ value: '', label: 'Chọn', disabled: true }, ...Object.entries(props.concepts).map(([value, k]) => ({ value, label: k.label }))])
const keys = computed(() => [{ value: '', label: 'Chọn một cột', disabled: true }, ...props.columns.map((c) => ({ value: c.name, label: c.label }))])
const meanings = computed(() => [{ value: '', label: 'Không dùng cột này' }, ...(props.concepts[form.value.thuc_the]?.concepts ?? []).map((c) => ({ value: c.value, label: c.label }))])
const said = (f: SourceForm) => Object.values(f.khai_niem)
const trusted = computed(() => form.value.goc.length > 0)
// A source that is trusted stays trusted for the column that just got a meaning.
function mean(column: string, value: string) {
  const all = trusted.value && form.value.goc.length === said(form.value).length
  const next = setMeaning(form.value, column, value)
  form.value = all ? { ...next, goc: said(next) } : next
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="grid gap-4 md:grid-cols-2">
      <UiField id="lt-kind" label="Mỗi dòng là một…" required>
        <UiSelect id="lt-kind" :model-value="form.thuc_the" :options="kinds" :disabled="disabled" required @update:model-value="(v) => pickKind(String(v))" />
      </UiField>
      <UiField id="lt-key" label="Cột để nhận ra từng dòng" required hint="Mỗi dòng một giá trị riêng, ví dụ mã số thuế.">
        <UiSelect id="lt-key" :model-value="form[KEY]" :options="keys" :disabled="disabled" required @update:model-value="(v) => (form = { ...form, [KEY]: String(v) })" />
      </UiField>
    </div>
    <fieldset class="min-w-0">
      <legend class="mb-1 text-small font-semibold text-charcoal">Mỗi cột ghi gì</legend>
      <ul class="divide-y divide-ash border-y border-ash">
        <li v-for="c in columns" :key="c.name" class="grid items-center gap-x-4 gap-y-1.5 py-2.5 md:grid-cols-2">
          <div class="min-w-0">
            <p class="font-medium wrap-anywhere">{{ c.label }}</p>
            <p v-if="hint(c.name)" class="text-small text-fog wrap-anywhere">{{ hint(c.name) }}</p>
          </div>
          <UiSelect :model-value="form.khai_niem[c.name] ?? ''" :options="meanings" :disabled="disabled || !form.thuc_the" :aria-label="`Cột ${c.label} ghi gì`" @update:model-value="(v) => mean(c.name, String(v))" />
        </li>
      </ul>
    </fieldset>
    <!-- The file of a unit is kept from the other units, so nobody is asked to follow it. -->
    <label v-if="!file" class="flex items-start gap-2.5 py-1">
      <input id="lt-goc" type="checkbox" class="mt-1" :checked="trusted" :disabled="disabled || !said(form).length" @change="form = { ...form, goc: ($event.target as HTMLInputElement).checked ? said(form) : [] }">
      <span class="min-w-0">Khi hai phòng ghi khác nhau, lấy dữ liệu này làm chuẩn<span class="block text-small text-fog">Phòng kia sẽ được nhờ sửa theo.</span></span>
    </label>
  </div>
</template>
