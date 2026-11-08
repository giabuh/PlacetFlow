<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Branch block: rows of conditions, each leading to its own exit, and the optional exit for everything else. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.js'
import { nextId } from '../model/contract.js'
import { branchWord } from '../model/labels.js'
import { labelsFor } from '../model/label-ctx.js'
import { availableVars, comparable } from '../model/sentences.js'
import CondEditor from './CondEditor.vue'
import FreeTextTip from './FreeTextTip.vue'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const vars = computed(() => availableVars(props.graph, props.catalog, props.dataMap, props.node.id))
const pick = computed(() => vars.value.filter(comparable))
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const rows = computed(() => props.node.props.rows)
const BLANK = { string: '', number: 0, boolean: true }
const rowsOp = (list) => ({ op: 'setProps', id: props.node.id, path: 'props.rows', value: list })
const edit = (r, fn) => emit('ops', [rowsOp(rows.value.map((x, k) => (k === r ? fn(x) : x)))])
const cond = (r, c, next) => edit(r, (x) => ({ ...x, when: x.when.map((y, k) => (k === c ? next : y)) }))
const fresh = () => ({ var: pick.value[0].id, op: '==', value: BLANK[pick.value[0].kind] })

function addRow() {
  const id = nextId(new Set(rows.value.map((r) => r.id)), 'r')
  emit('ops', [rowsOp([...rows.value, { id, when: [fresh()], reason: '' }])])
}
function dropRow(i) {
  const edges = props.graph.edges.filter((e) => e.source === props.node.id && e.port === rows.value[i].id).map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, rowsOp(rows.value.filter((_, k) => k !== i))])
}
const addOtherwise = () => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.otherwise', value: true }])
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <FreeTextTip id="i-b-tip" :vars="vars" />
    <div v-for="(row, r) in rows" :key="row.id" class="flex flex-col gap-3 rounded-card border border-ash p-3">
      <h3 class="text-small font-semibold">{{ branchWord(r) }}</h3>
      <div v-for="(c, k) in row.when" :key="k" class="flex min-w-0 flex-col gap-2 border-b border-ash pb-3">
        <p class="text-small font-semibold">{{ k === 0 ? 'Nếu' : 'và' }}</p>
        <CondEditor :id="`i-b${r}-c${k}`" :cond="c" :vars="vars" :pick="pick" :label-of="labelOf" @change="cond(r, k, $event)" />
        <div>
          <UiButton :id="`i-b${r}-c${k}-del`" variant="link-danger" :disabled="row.when.length < 2" :aria-label="`Bỏ điều kiện ${k + 1} của nhánh ${r + 1}`"
            @click="edit(r, (x) => ({ ...x, when: x.when.filter((_, j) => j !== k) }))">Bỏ điều kiện</UiButton>
        </div>
      </div>
      <div>
        <UiButton :id="`i-b${r}-c-add`" :disabled="!pick.length || row.when.length >= 10" @click="edit(r, (x) => ({ ...x, when: [...x.when, fresh()] }))">Thêm điều kiện</UiButton>
      </div>
      <label class="flex min-w-0 flex-col gap-1.5 text-small font-semibold" :for="`i-b${r}-reason`">
        Lý do chuyển cấp
        <input :id="`i-b${r}-reason`" maxlength="2000" :class="control" :value="row.reason" @change="edit(r, (x) => ({ ...x, reason: $event.target.value }))" />
      </label>
      <div><UiButton :id="`i-b${r}-del`" variant="link-danger" :aria-label="`Bỏ nhánh ${r + 1}`" @click="dropRow(r)">Bỏ nhánh</UiButton></div>
    </div>
    <div><UiButton id="i-b-add" :disabled="!pick.length || rows.length >= 50" @click="addRow">Thêm nhánh</UiButton></div>
    <div v-if="node.props.otherwise" id="i-b-otherwise" class="rounded-card border border-ash p-3 text-small font-semibold">Còn lại</div>
    <div v-else><UiButton id="i-b-add-otherwise" @click="addOtherwise">Thêm nhánh Còn lại</UiButton></div>
  </div>
</template>
