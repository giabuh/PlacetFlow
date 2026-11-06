<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Branch block: rows of conditions, each leading to its own exit, and the optional exit for everything else. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { nextId } from '../model/contract.js'
import { formProps } from './form-props.js'
import { variablesOf } from './table-vars.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const vars = computed(() => variablesOf(props.graph, props.catalog))
const rows = computed(() => props.node.props.rows)
const kindOf = (id) => vars.value.find((v) => v.id === id)?.kind ?? 'string'
const OPS = (kind) => (kind === 'number' ? ['==', '!=', '<', '>', '<=', '>='] : ['==', '!=']).map((o) => ({ value: o }))
const BLANK = { string: '', number: 0, boolean: true }
const rowsOp = (list) => ({ op: 'setProps', id: props.node.id, path: 'props.rows', value: list })
const edit = (r, fn) => emit('ops', [rowsOp(rows.value.map((x, k) => (k === r ? fn(x) : x)))])
const cond = (r, c, next) => edit(r, (x) => ({ ...x, when: x.when.map((y, k) => (k === c ? next : y)) }))
const fresh = (id) => ({ var: id, op: '==', value: BLANK[kindOf(id)] })

function addRow() {
  const id = nextId(new Set(rows.value.map((r) => r.id)), 'r')
  emit('ops', [rowsOp([...rows.value, { id, when: [fresh(vars.value[0].id)], reason: '' }])])
}
function dropRow(i) {
  const edges = props.graph.edges.filter((e) => e.source === props.node.id && e.port === rows.value[i].id).map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, rowsOp(rows.value.filter((_, k) => k !== i))])
}
function otherwise(on) {
  const edges = on ? [] : props.graph.edges.filter((e) => e.source === props.node.id && e.port === 'otherwise').map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, { op: 'setProps', id: props.node.id, path: 'props.otherwise', value: on }])
}
const pickVar = (r, c, id) => cond(r, c, fresh(id))
function toRef(r, c, on) {
  const x = rows.value[r].when[c]
  const other = vars.value.find((v) => v.id !== x.var && v.kind === kindOf(x.var))
  cond(r, c, on ? { var: x.var, op: x.op, ref: other.id } : { var: x.var, op: x.op, value: BLANK[kindOf(x.var)] })
}
function setValue(r, c, raw) {
  const x = rows.value[r].when[c]
  const kind = kindOf(x.var)
  const value = kind === 'number' ? Number(raw) : kind === 'boolean' ? raw === 'true' : raw
  if (kind !== 'number' || (raw.trim() !== '' && Number.isFinite(value))) cond(r, c, { ...x, value })
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <div v-for="(row, r) in rows" :key="row.id" class="flex flex-col gap-3 rounded-card border border-ash p-3">
      <p class="text-small font-medium">Nhánh {{ r + 1 }}</p>
      <div v-for="(c, k) in row.when" :key="k" class="flex flex-col gap-2 border-b border-ash pb-3">
        <UiField :id="`i-b${r}-c${k}-var`" label="Biến">
          <select :id="`i-b${r}-c${k}-var`" :class="control" @change="pickVar(r, k, $event.target.value)">
            <option v-for="v in vars" :key="v.id" :value="v.id" :selected="c.var === v.id">{{ v.label }}</option>
            <option v-if="!vars.some((v) => v.id === c.var)" :value="c.var" selected>{{ c.var }}</option>
          </select>
        </UiField>
        <UiField :id="`i-b${r}-c${k}-op`" label="So sánh">
          <select :id="`i-b${r}-c${k}-op`" :class="control" @change="cond(r, k, { ...c, op: $event.target.value })">
            <option v-for="o in OPS(kindOf(c.var))" :key="o.value" :value="o.value" :selected="c.op === o.value">{{ o.value }}</option>
          </select>
        </UiField>
        <label class="flex items-center gap-2 text-body">
          <input :id="`i-b${r}-c${k}-isref`" type="checkbox" :checked="'ref' in c" :disabled="!('ref' in c) && !vars.some((v) => v.id !== c.var && v.kind === kindOf(c.var))"
            @change="toRef(r, k, $event.target.checked)" />
          So với biến khác
        </label>
        <UiField v-if="'ref' in c" :id="`i-b${r}-c${k}-ref`" label="Biến so sánh">
          <select :id="`i-b${r}-c${k}-ref`" :class="control" @change="cond(r, k, { ...c, ref: $event.target.value })">
            <option v-for="v in vars.filter((x) => x.id !== c.var && x.kind === kindOf(c.var))" :key="v.id" :value="v.id" :selected="c.ref === v.id">{{ v.label }}</option>
          </select>
        </UiField>
        <UiField v-else-if="kindOf(c.var) === 'boolean'" :id="`i-b${r}-c${k}-value`" label="Giá trị">
          <select :id="`i-b${r}-c${k}-value`" :class="control" @change="setValue(r, k, $event.target.value)">
            <option value="true" :selected="c.value === true">Đúng</option>
            <option value="false" :selected="c.value === false">Sai</option>
          </select>
        </UiField>
        <UiField v-else :id="`i-b${r}-c${k}-value`" label="Giá trị">
          <input :id="`i-b${r}-c${k}-value`" maxlength="2000" :class="control" :type="kindOf(c.var) === 'number' ? 'number' : 'text'" :value="c.value" @change="setValue(r, k, $event.target.value)" />
        </UiField>
        <div>
          <UiButton :id="`i-b${r}-c${k}-del`" variant="link-danger" :disabled="row.when.length < 2" :aria-label="`Bỏ điều kiện ${k + 1} của nhánh ${r + 1}`"
            @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))">Bỏ điều kiện</UiButton>
        </div>
      </div>
      <div>
        <UiButton :id="`i-b${r}-c-add`" :disabled="row.when.length >= 10" @click="edit(r, (x) => ({ ...x, when: [...x.when, fresh(vars[0].id)] }))">Thêm điều kiện</UiButton>
      </div>
      <UiField :id="`i-b${r}-reason`" label="Lý do chuyển cấp">
        <input :id="`i-b${r}-reason`" maxlength="2000" :class="control" :value="row.reason" @change="edit(r, (x) => ({ ...x, reason: $event.target.value }))" />
      </UiField>
      <div><UiButton :id="`i-b${r}-del`" variant="link-danger" :aria-label="`Bỏ nhánh ${r + 1}`" @click="dropRow(r)">Bỏ nhánh</UiButton></div>
    </div>
    <div><UiButton id="i-b-add" :disabled="!vars.length || rows.length >= 50" @click="addRow">Thêm nhánh</UiButton></div>
    <label class="flex items-center gap-2 text-body">
      <input id="i-b-otherwise" type="checkbox" :checked="node.props.otherwise" @change="otherwise($event.target.checked)" />
      Có nhánh còn lại
    </label>
  </div>
</template>
