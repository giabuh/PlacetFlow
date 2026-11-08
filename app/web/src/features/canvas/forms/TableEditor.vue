<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A decision table: input columns, output columns, rows of cells and a note. Every change is one setTable op, so the cells never fall out of step with the columns. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import { OUTPUT_WORDS, STALE, UNNAMED_OUTPUT, labelOf as labelOfName, rowWord } from '../model/labels.js'
import { labelCtx } from '../model/label-ctx.js'
import { KIND_LABEL, TYPES, renumber, variablesOf } from './table-vars.js'

const props = defineProps({
  graph: { type: Object, required: true },
  table: { type: Object, required: true },
  catalog: { type: Object, default: () => ({ roles: [], sources: [] }) },
})
const emit = defineEmits(['ops'])
const TYPE_OPTIONS = TYPES.map((k) => ({ value: k, label: KIND_LABEL[k] }))
const ctx = computed(() => labelCtx(props.catalog))
const labelOf = (name) => labelOfName(props.graph, ctx.value, name)
// Data that left the catalog stays selectable so the row still shows it: by its label if that can still be read, else as old data.
const varOptions = (cur) => [...vars.value.map((v) => ({ value: v.id, label: v.label })), ...(vars.value.some((v) => v.id === cur) ? [] : [{ value: cur, label: labelOf(cur) === STALE ? STALE : `${labelOf(cur)} (không còn dùng được)` }])]
// An output's label (the ones the builder writes without one read their fixed word).
const outLabel = (o) => (o.label?.trim() ? o.label : OUTPUT_WORDS[o.name] ?? '')
const vars = computed(() => variablesOf(props.graph, props.catalog, props.table.key))
const fixedOut = computed(() => props.table.role === 'reasons')
const put = (next) => emit('ops', [{ op: 'setTable', key: props.table.key, path: '', value: next }])
const patch = (change) => put({ ...props.table, ...change })
const at = (list, i, change) => list.map((x, k) => (k === i ? { ...x, ...change } : x))
const rows = (fn) => patch({ rows: props.table.rows.map(fn) })

function addInput() {
  const taken = new Set(props.table.inputs.map((c) => c.var))
  const v = vars.value.find((x) => !taken.has(x.id)) ?? vars.value[0]
  patch({ inputs: [...props.table.inputs, { var: v.id, type: v.kind, label: '' }], rows: props.table.rows.map((r) => ({ ...r, cells: [...r.cells, '-'] })) })
}
const dropInput = (i) => patch({ inputs: props.table.inputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, cells: r.cells.filter((_, k) => k !== i) })) })
function pickVar(i, id) {
  const v = vars.value.find((x) => x.id === id)
  patch({ inputs: at(props.table.inputs, i, { var: id, type: v?.kind ?? props.table.inputs[i].type }) })
}
function freeName() {
  const taken = new Set(props.table.outputs.map((o) => o.name))
  let n = 1
  while (taken.has(`kq${n}`)) n++
  return `kq${n}`
}
// The internal name is made up; the designer reads and edits the label.
const addOutput = () => patch({ outputs: [...props.table.outputs, { name: freeName(), type: 'string', label: `Kết quả ${props.table.outputs.length + 1}` }], rows: props.table.rows.map((r) => ({ ...r, out: [...r.out, ''] })) })
const dropOutput = (i) => patch({ outputs: props.table.outputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, out: r.out.filter((_, k) => k !== i) })) })
const addRow = () => patch({ rows: renumber([...props.table.rows, { id: '', cells: props.table.inputs.map(() => '-'), out: props.table.outputs.map(() => ''), note: '' }]) })
const dropRow = (i) => patch({ rows: renumber(props.table.rows.filter((_, k) => k !== i)) })
const setCell = (r, key, c, v) => rows((x, k) => (k === r ? { ...x, [key]: x[key].map((y, j) => (j === c ? v : y)) } : x))
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <section class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Cột điều kiện</h3>
      <div v-for="(c, i) in table.inputs" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <UiField :id="`i-in${i}-var`" label="Dữ liệu">
          <UiSelect :id="`i-in${i}-var`" compact :model-value="c.var" :options="varOptions(c.var)" @update:model-value="pickVar(i, $event)" />
        </UiField>
        <UiField :id="`i-in${i}-type`" label="Kiểu">
          <UiSelect :id="`i-in${i}-type`" compact :model-value="c.type" :options="TYPE_OPTIONS" @update:model-value="patch({ inputs: at(table.inputs, i, { type: $event }) })" />
        </UiField>
        <div><UiButton :id="`i-in${i}-del`" variant="link-danger" :aria-label="`Bỏ cột điều kiện ${i + 1}`" @click="dropInput(i)">Bỏ cột</UiButton></div>
      </div>
      <div><UiButton id="i-in-add" :disabled="!vars.length || table.inputs.length >= 10" @click="addInput">Thêm cột điều kiện</UiButton></div>
    </section>
    <section v-if="!fixedOut" class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Cột kết quả</h3>
      <div v-for="(o, i) in table.outputs" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <UiField :id="`i-out${i}-name`" label="Tên kết quả">
          <input :id="`i-out${i}-name`" maxlength="200" :class="control" :value="outLabel(o)" @change="patch({ outputs: at(table.outputs, i, { label: $event.target.value }) })" />
        </UiField>
        <UiField :id="`i-out${i}-type`" label="Kiểu">
          <UiSelect :id="`i-out${i}-type`" compact :model-value="o.type" :options="TYPE_OPTIONS" @update:model-value="patch({ outputs: at(table.outputs, i, { type: $event }) })" />
        </UiField>
        <div><UiButton :id="`i-out${i}-del`" variant="link-danger" :aria-label="`Bỏ cột kết quả ${i + 1}`" @click="dropOutput(i)">Bỏ cột</UiButton></div>
      </div>
      <div><UiButton id="i-out-add" :disabled="table.outputs.length >= 50" @click="addOutput">Thêm cột kết quả</UiButton></div>
    </section>
    <section class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Các dòng</h3>
      <p class="text-micro text-fog">Dấu - nghĩa là bất kỳ giá trị nào.</p>
      <div v-for="(r, i) in table.rows" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <p class="text-small font-medium">{{ rowWord(i) }}</p>
        <UiField v-for="(c, k) in table.inputs" :id="`i-row${i}-c${k}`" :key="`c${k}`" :label="labelOf(c.var)">
          <input :id="`i-row${i}-c${k}`" maxlength="2000" :class="control" :value="r.cells[k]" @change="setCell(i, 'cells', k, $event.target.value)" />
        </UiField>
        <UiField v-for="(o, k) in (fixedOut ? [{ name: 'reason', label: 'Lý do' }] : table.outputs)" :id="`i-row${i}-o${k}`" :key="`o${k}`" :label="outLabel(o) || UNNAMED_OUTPUT">
          <input :id="`i-row${i}-o${k}`" maxlength="2000" :class="control" :value="r.out[k]" @change="setCell(i, 'out', k, $event.target.value)" />
        </UiField>
        <UiField :id="`i-row${i}-note`" label="Ghi chú dòng">
          <input :id="`i-row${i}-note`" maxlength="2000" :class="control" :value="r.note" @change="rows((x, k) => (k === i ? { ...x, note: $event.target.value } : x))" />
        </UiField>
        <div><UiButton :id="`i-row${i}-del`" variant="link-danger" :aria-label="`Bỏ dòng ${i + 1}`" @click="dropRow(i)">Bỏ dòng</UiButton></div>
      </div>
      <div><UiButton id="i-row-add" :disabled="table.rows.length >= 200" @click="addRow">Thêm dòng</UiButton></div>
    </section>
  </div>
</template>
