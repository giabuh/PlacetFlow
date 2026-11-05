<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A decision table: input columns, output columns, rows of cells and a note. Every change is one setTable op, so the cells never fall out of step with the columns. -->
<script setup>
import { computed, ref } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { KIND_LABEL, NAME, TYPES, renumber, variablesOf } from './table-vars.js'

const props = defineProps({
  graph: { type: Object, required: true },
  table: { type: Object, required: true },
  catalog: { type: Object, default: () => ({ roles: [], sources: [] }) },
})
const emit = defineEmits(['ops'])
const vars = computed(() => variablesOf(props.graph, props.catalog, props.table.key))
const fixedOut = computed(() => props.table.role === 'reasons')
const bad = ref('')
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
const addOutput = () => patch({ outputs: [...props.table.outputs, { name: freeName(), type: 'string', label: '' }], rows: props.table.rows.map((r) => ({ ...r, out: [...r.out, ''] })) })
const dropOutput = (i) => patch({ outputs: props.table.outputs.filter((_, k) => k !== i), rows: props.table.rows.map((r) => ({ ...r, out: r.out.filter((_, k) => k !== i) })) })
function nameOutput(i, name) {
  if (!NAME.test(name)) bad.value = `Tên kết quả chỉ gồm chữ không dấu, số và dấu gạch dưới, và không bắt đầu bằng số (cột ${i + 1}).`
  else if (props.table.outputs.some((o, k) => k !== i && o.name === name)) bad.value = `Tên kết quả "${name}" đã có ở cột khác.`
  else bad.value = ''
  if (!bad.value) patch({ outputs: at(props.table.outputs, i, { name }) })
}
const addRow = () => patch({ rows: renumber([...props.table.rows, { id: '', cells: props.table.inputs.map(() => '-'), out: props.table.outputs.map(() => ''), note: '' }]) })
const dropRow = (i) => patch({ rows: renumber(props.table.rows.filter((_, k) => k !== i)) })
const setCell = (r, key, c, v) => rows((x, k) => (k === r ? { ...x, [key]: x[key].map((y, j) => (j === c ? v : y)) } : x))
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <section class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Cột điều kiện</h3>
      <div v-for="(c, i) in table.inputs" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <UiField :id="`i-in${i}-var`" label="Biến">
          <select :id="`i-in${i}-var`" :class="control" @change="pickVar(i, $event.target.value)">
            <option v-for="v in vars" :key="v.id" :value="v.id" :selected="c.var === v.id">{{ v.label }}</option>
            <option v-if="!vars.some((v) => v.id === c.var)" :value="c.var" selected>{{ c.var }}</option>
          </select>
        </UiField>
        <UiField :id="`i-in${i}-type`" label="Kiểu">
          <select :id="`i-in${i}-type`" :class="control" @change="patch({ inputs: at(table.inputs, i, { type: $event.target.value }) })">
            <option v-for="k in TYPES" :key="k" :value="k" :selected="c.type === k">{{ KIND_LABEL[k] }}</option>
          </select>
        </UiField>
        <div><UiButton :id="`i-in${i}-del`" variant="link-danger" :aria-label="`Bỏ cột điều kiện ${i + 1}`" @click="dropInput(i)">Bỏ cột</UiButton></div>
      </div>
      <div><UiButton id="i-in-add" :disabled="!vars.length || table.inputs.length >= 10" @click="addInput">Thêm cột điều kiện</UiButton></div>
    </section>
    <section v-if="!fixedOut" class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Cột kết quả</h3>
      <div v-for="(o, i) in table.outputs" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <UiField :id="`i-out${i}-name`" label="Tên kết quả">
          <input :id="`i-out${i}-name`" maxlength="200" :class="control" :value="o.name" @change="nameOutput(i, $event.target.value)" />
        </UiField>
        <UiField :id="`i-out${i}-type`" label="Kiểu">
          <select :id="`i-out${i}-type`" :class="control" @change="patch({ outputs: at(table.outputs, i, { type: $event.target.value }) })">
            <option v-for="k in TYPES" :key="k" :value="k" :selected="o.type === k">{{ KIND_LABEL[k] }}</option>
          </select>
        </UiField>
        <div><UiButton :id="`i-out${i}-del`" variant="link-danger" :aria-label="`Bỏ cột kết quả ${i + 1}`" @click="dropOutput(i)">Bỏ cột</UiButton></div>
      </div>
      <p v-if="bad" id="i-out-error" class="text-small text-red-deep">{{ bad }}</p>
      <div><UiButton id="i-out-add" :disabled="table.outputs.length >= 50" @click="addOutput">Thêm cột kết quả</UiButton></div>
    </section>
    <section class="flex flex-col gap-2">
      <h3 class="text-small font-semibold">Các dòng</h3>
      <p class="text-micro text-fog">Dấu - nghĩa là bất kỳ giá trị nào.</p>
      <div v-for="(r, i) in table.rows" :key="i" class="flex flex-col gap-2 rounded-card border border-ash p-3">
        <p class="text-small font-medium">Dòng {{ i + 1 }}</p>
        <UiField v-for="(c, k) in table.inputs" :id="`i-row${i}-c${k}`" :key="`c${k}`" :label="c.var">
          <input :id="`i-row${i}-c${k}`" maxlength="2000" :class="control" :value="r.cells[k]" @change="setCell(i, 'cells', k, $event.target.value)" />
        </UiField>
        <UiField v-for="(o, k) in (fixedOut ? [{ name: 'Lý do' }] : table.outputs)" :id="`i-row${i}-o${k}`" :key="`o${k}`" :label="o.name">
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
