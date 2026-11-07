<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Rule block: the table's kind (a value or the reasons to escalate), its name and hit policy, then the table itself. -->
<script setup>
import { computed } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.js'
import TableEditor from './TableEditor.vue'
import { formProps } from './form-props.js'

const ROLES = [{ value: 'value', label: 'Cho ra giá trị' }, { value: 'reasons', label: 'Cho ra lý do' }]
const HITS = [{ value: 'FIRST', label: 'Khi nhiều dòng khớp: lấy dòng đầu' }, { value: 'UNIQUE', label: 'Khi nhiều dòng khớp: chỉ một dòng được khớp' }]
const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const table = computed(() => props.graph.tables.find((t) => t.key === props.node.props.table))
const put = (next) => emit('ops', [{ op: 'setTable', key: next.key, path: '', value: next }])
// Reasons tables have the one fixed output; a value table starts with none. Each row's `out` follows in the same value.
function kind(role) {
  const t = table.value
  if (role === 'reasons') {
    put({ ...t, role, hit: 'COLLECT', outputs: [{ name: 'reason', type: 'string', label: '' }], rows: t.rows.map((r) => ({ ...r, out: [''] })) })
  } else put({ ...t, role, hit: 'FIRST', outputs: [], rows: t.rows.map((r) => ({ ...r, out: [] })) })
}
</script>

<template>
  <div v-if="table" class="flex min-w-0 flex-col gap-4">
    <UiField id="i-r-role" label="Loại bảng">
      <UiSelect id="i-r-role" compact :model-value="table.role === 'reasons' ? 'reasons' : 'value'" :options="ROLES" @update:model-value="kind" />
    </UiField>
    <UiField id="i-r-name" label="Tên bảng">
      <input id="i-r-name" maxlength="200" :class="control" :value="table.name" @change="put({ ...table, name: $event.target.value })" />
    </UiField>
    <UiField v-if="table.role !== 'reasons'" id="i-r-hit" label="Cách chọn dòng">
      <UiSelect id="i-r-hit" compact :model-value="table.hit" :options="HITS" @update:model-value="put({ ...table, hit: $event })" />
    </UiField>
    <TableEditor :graph="graph" :table="table" :catalog="catalog" @ops="emit('ops', $event)" />
  </div>
  <p v-else class="text-body text-fog">Bảng luật của khối này không còn.</p>
</template>
