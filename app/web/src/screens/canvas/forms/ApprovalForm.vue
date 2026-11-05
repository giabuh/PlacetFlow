<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Approval, single-gate approval and staff blocks: who acts, then the decisions (approval) or the fields to fill (staff). -->
<script setup>
import { computed } from 'vue'
import UiField from '../../../ui/UiField.vue'
import { control } from '../../../ui/classes.js'
import { roleChoices } from '../../shared/managers.js'
import { DECISION_ORDER } from '../contract.js'
import FieldsEditor from './FieldsEditor.vue'
import GroupPicker from './GroupPicker.vue'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const id = computed(() => props.node.id)
const fromColumn = computed(() => props.node.props.groupFrom !== null)
const set = (path, value) => ({ op: 'setProps', id: id.value, path: `props.${path}`, value })
// Columns a lookup can name approvers from: <lookup>_<column> where the source lists the column in cot_nhom_duyet.
const columns = computed(() => props.graph.lookups.flatMap((l) => {
  const source = props.catalog.sources.find((s) => s.view === l.view)
  return (source?.cot_nhom_duyet ?? []).map((c) => ({ id: `${l.name}_${c}`, label: `${source.nhan}: ${source.cot?.[c]?.nhan ?? c}` }))
}))
const decisionOn = (d) => props.node.props.decisions.includes(d)
function decide(d, on) {
  const decisions = DECISION_ORDER.filter((x) => x === 'duyet' || (x === d ? on : decisionOn(x)))
  const edges = on ? [] : props.graph.edges.filter((e) => e.source === id.value && e.port === d).map((e) => ({ op: 'removeEdge', id: e.id }))
  emit('ops', [...edges, set('decisions', decisions)])
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <fieldset class="flex flex-col gap-2">
      <legend class="text-small font-medium">Ai duyệt</legend>
      <label class="flex items-center gap-2 text-body">
        <input id="i-who-fixed" type="radio" name="i-who" :checked="!fromColumn" @change="emit('ops', [set('groups', node.props.groups), set('groupFrom', null)])" />
        Nhóm cố định
      </label>
      <label class="flex items-center gap-2 text-body">
        <input id="i-who-from" type="radio" name="i-who" :checked="fromColumn" :disabled="!columns.length && !fromColumn"
          @change="emit('ops', [set('groupFrom', columns[0].id), set('groups', null)])" />
        Theo cột dữ liệu
      </label>
      <GroupPicker v-if="!fromColumn" id-prefix="i-grp" legend="Nhóm" :choices="roleChoices(catalog.roles)" :model-value="node.props.groups ?? []"
        @change="emit('ops', [set('groups', $event.length ? $event : null)])" />
      <UiField v-else id="i-from" label="Cột dữ liệu">
        <select id="i-from" :class="control" @change="emit('ops', [set('groupFrom', $event.target.value)])">
          <option v-for="c in columns" :key="c.id" :value="c.id" :selected="node.props.groupFrom === c.id">{{ c.label }}</option>
          <option v-if="!columns.some((c) => c.id === node.props.groupFrom)" :value="node.props.groupFrom" selected>{{ node.props.groupFrom }}</option>
        </select>
      </UiField>
    </fieldset>
    <template v-if="node.kind === 'approval'">
      <label class="flex items-center gap-2 text-body">
        <input id="i-dec-tu-choi" type="checkbox" :checked="decisionOn('tu-choi')" @change="decide('tu-choi', $event.target.checked)" />
        Cho phép từ chối
      </label>
      <label class="flex items-center gap-2 text-body">
        <input id="i-dec-bo-sung" type="checkbox" :checked="decisionOn('bo-sung')" @change="decide('bo-sung', $event.target.checked)" />
        Cho phép yêu cầu bổ sung
      </label>
    </template>
    <label v-if="node.kind !== 'staff'" class="flex items-center gap-2 text-body">
      <input id="i-exc" type="checkbox" :checked="node.props.exceptionNote" @change="emit('ops', [set('exceptionNote', $event.target.checked)])" />
      Ghi lý do khi duyệt ngoại lệ
    </label>
    <FieldsEditor v-if="node.kind === 'staff'" :graph="graph" :node="node" no-file @ops="emit('ops', $event)" />
  </div>
</template>
