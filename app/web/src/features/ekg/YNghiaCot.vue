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

const props = defineProps<{ columns: Column[]; concepts: Concepts; shapes?: ColumnShapes; disabled?: boolean }>()
const form = defineModel<SourceForm>({ required: true })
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
        <UiSelect id="lt-kind" :model-value="form.thuc_the" :options="kinds" :disabled="disabled" required @update:model-value="(v) => (form = setKind(form, String(v)))" />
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
            <p v-if="shapes?.[c.name]" class="text-small text-fog">{{ shapeText(shapes[c.name]) }}</p>
          </div>
          <UiSelect :model-value="form.khai_niem[c.name] ?? ''" :options="meanings" :disabled="disabled || !form.thuc_the" :aria-label="`Cột ${c.label} ghi gì`" @update:model-value="(v) => mean(c.name, String(v))" />
        </li>
      </ul>
    </fieldset>
    <label class="flex items-start gap-2.5 py-1">
      <input id="lt-goc" type="checkbox" class="mt-1" :checked="trusted" :disabled="disabled || !said(form).length" @change="form = { ...form, goc: ($event.target as HTMLInputElement).checked ? said(form) : [] }">
      <span class="min-w-0">Khi hai phòng ghi khác nhau, tin dữ liệu này<span class="block text-small text-fog">Phòng kia sẽ được nhờ sửa theo.</span></span>
    </label>
  </div>
</template>
