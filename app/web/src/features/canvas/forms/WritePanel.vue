<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The write block's Thiết lập tab (Liên thông, luồng ghi): the source, add or change a row, the key column with the form field
     holding its value, and each column from a field or a fixed value. The step makes a ticket for the owner; it writes nothing. -->
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { t } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import type { CanvasWriteField, WriteNode } from '../model/types.ts'
import { formProps, type FocusableEl, type FocusTarget, type FormProps } from './form-props.ts'
import { columnChoices, fieldChoices, writableSources } from './write-options.ts'

const props = defineProps(formProps as FormProps<WriteNode>)
const emit = defineEmits(['ops'])
// bpmn.ts WRITE_FIELDS_MAX
const MAX = 20
const OPS = [{ value: 'them', label: 'Thêm dòng' }, { value: 'sua', label: 'Sửa dòng' }]
const MODES = [{ value: 'from', label: 'Lấy từ ô' }, { value: 'value', label: 'Giá trị cố định' }]
const p = computed(() => props.node.props)
const set = (path: string, value: unknown) => emit('ops', [{ op: 'setProps', id: props.node.id, path, value }])
const columns = computed(() => columnChoices(props.catalog, p.value.view))
const fields = computed(() => fieldChoices(props.graph))
// A column is written once: not the key, not one another row already writes.
const freeFor = (i: number) => columns.value.filter((c) => c.value !== p.value.key.column && !p.value.fields.some((f, j) => j !== i && f.column === c.value))
// Another source's columns mean nothing here: the key and columns start over.
const setView = (view: string) => set('props', { ...p.value, view, key: { column: '', from: '' }, fields: [] })
const setKey = (patch: Partial<{ column: string; from: string }>) => set('props.key', { ...p.value.key, ...patch })
const putFields = (list: CanvasWriteField[]) => set('props.fields', list)
const change = (i: number, patch: Partial<CanvasWriteField>) => putFields(p.value.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)))
const modeOf = (f: CanvasWriteField) => (f.value !== null ? 'value' : 'from')
const setMode = (i: number, mode: string) => change(i, mode === 'value' ? { from: null, value: '' } : { from: null, value: null })

const viewSel = ref<FocusableEl | null>(null)
const keyColSel = ref<FocusableEl | null>(null)
const keyFromSel = ref<FocusableEl | null>(null)
const addBtn = ref<FocusableEl | null>(null)
const fieldColRefs = new Map<number, FocusableEl>()
const fieldFromRefs = new Map<number, FocusableEl>()
const bindRef = (map: Map<number, FocusableEl>, key: number, el: unknown) => { if (el) map.set(key, el as FocusableEl); else map.delete(key) }
const focusEl = (el: FocusableEl | null | undefined) => { el?.focus?.() ?? el?.$el?.focus?.() }

async function openSetup(target: FocusTarget | null = null) {
  await nextTick()
  const pr = p.value
  const knownView = Boolean(pr.view && columns.value.length)
  if (!pr.view || !knownView) { viewSel.value?.scrollIntoView?.({ block: 'center' }); viewSel.value?.focus?.(); return }
  if (!pr.key.column || (target?.fieldName && pr.key.column === target.fieldName)) { keyColSel.value?.scrollIntoView?.({ block: 'center' }); keyColSel.value?.focus?.(); return }
  if (!pr.key.from || (target?.varName && pr.key.from === target.varName)) { keyFromSel.value?.scrollIntoView?.({ block: 'center' }); keyFromSel.value?.focus?.(); return }
  if (!pr.fields.length) { (addBtn.value?.$el ?? addBtn.value)?.scrollIntoView?.({ block: 'center' }); focusEl(addBtn.value); return }
  const badIdx = pr.fields.findIndex((f) => !f.column || (!f.from && f.value === null) || (target?.varName && f.from === target.varName) || (target?.fieldName && f.column === target.fieldName))
  if (badIdx >= 0) {
    const f = pr.fields[badIdx]
    const ctrl = (!f.column || (target?.fieldName && f.column === target.fieldName)) ? fieldColRefs.get(badIdx) : (fieldFromRefs.get(badIdx) ?? fieldColRefs.get(badIdx))
    ctrl?.scrollIntoView?.({ block: 'center' })
    focusEl(ctrl)
    return
  }
  viewSel.value?.focus?.()
}
defineExpose({ openSetup })
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiField id="i-wr-view" label="Nguồn được ghi">
      <UiSelect ref="viewSel" id="i-wr-view" compact :model-value="p.view" placeholder="Chọn nguồn…" :options="writableSources(catalog)" @update:model-value="setView" />
    </UiField>
    <fieldset class="flex flex-col gap-1.5">
      <legend class="text-small font-medium">Thao tác</legend>
      <div class="flex gap-2">
        <UiButton v-for="o in OPS" :id="`i-wr-op-${o.value}`" :key="o.value" size="sm" :variant="p.op === o.value ? 'primary' : 'secondary'"
          :aria-pressed="p.op === o.value" @click="set('props.op', o.value)">{{ o.label }}</UiButton>
      </div>
    </fieldset>
    <template v-if="p.view">
      <section class="flex flex-col gap-3 rounded-card border border-ash p-3" aria-label="Khóa tìm dòng">
        <UiField id="i-wr-key-col" label="Cột khóa">
          <UiSelect ref="keyColSel" id="i-wr-key-col" compact :model-value="p.key.column" placeholder="Chọn cột…" :options="columns" @update:model-value="setKey({ column: $event })" />
        </UiField>
        <UiField id="i-wr-key-from" label="Giá trị khóa lấy từ ô">
          <UiSelect ref="keyFromSel" id="i-wr-key-from" compact :model-value="p.key.from" placeholder="Chọn ô…" :options="fields" @update:model-value="setKey({ from: $event })" />
        </UiField>
      </section>
      <section v-for="(f, i) in p.fields" :key="i" class="flex flex-col gap-3 rounded-card border border-ash p-3" :aria-label="`Cột ghi ${i + 1}`">
        <UiField :id="`i-wr${i}-col`" label="Cột">
          <UiSelect :ref="(el) => bindRef(fieldColRefs, i, el)" :id="`i-wr${i}-col`" compact :model-value="f.column" placeholder="Chọn cột…" :options="freeFor(i)" @update:model-value="change(i, { column: $event })" />
        </UiField>
        <UiField :id="`i-wr${i}-mode`" label="Giá trị">
          <UiSelect :id="`i-wr${i}-mode`" compact :model-value="modeOf(f)" :options="MODES" @update:model-value="setMode(i, $event)" />
        </UiField>
        <UiField v-if="modeOf(f) === 'from'" :id="`i-wr${i}-from`" label="Lấy từ ô">
          <UiSelect :ref="(el) => bindRef(fieldFromRefs, i, el)" :id="`i-wr${i}-from`" compact :model-value="f.from ?? ''" placeholder="Chọn ô…" :options="fields" @update:model-value="change(i, { from: $event })" />
        </UiField>
        <UiField v-else :id="`i-wr${i}-value`" label="Giá trị cố định">
          <input :id="`i-wr${i}-value`" :class="control" maxlength="200" :value="f.value" @change="change(i, { value: ($event.target as HTMLInputElement).value })" />
        </UiField>
        <div><UiButton :id="`i-wr${i}-del`" size="sm" :aria-label="`Bỏ cột ghi ${i + 1}`" @click="putFields(p.fields.filter((_, j) => j !== i))">Bỏ cột</UiButton></div>
      </section>
      <div><UiButton ref="addBtn" id="i-wr-add" size="sm" :disabled="p.fields.length >= MAX" @click="putFields([...p.fields, { column: '', from: null, value: null }])">+ Thêm cột</UiButton></div>
    </template>
    <p class="text-small text-fog">Đến bước này, PlacetFlow tạo phiếu thay đổi dữ liệu gửi {{ t('phongBan') }} chủ nguồn; PlacetFlow không tự ghi.</p>
  </div>
</template>
