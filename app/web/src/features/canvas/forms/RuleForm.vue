<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Rule block: the table's kind (a value or the reasons to escalate), its name, what it works out and hit policy, then its rules in words and the table to read. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import { availableVars } from '../model/sentences.ts'
import { labelsFor, labelCtx } from '../model/label-ctx.ts'
import { valueNamer } from '../model/labels.ts'
import type { CanvasTable, RuleNode } from '../model/types.ts'
import RuleOverview from './RuleOverview.vue'
import RuleSentences from './RuleSentences.vue'
import { formProps, type FocusableEl, type FocusTarget } from './form-props.ts'

const ROLES = [{ value: 'value', label: 'Tính ra một giá trị' }, { value: 'reasons', label: 'Liệt kê lý do' }]
const HITS = [{ value: 'FIRST', label: 'Khi nhiều quy tắc cùng đúng: dùng quy tắc đầu tiên' }, { value: 'UNIQUE', label: 'Khi nhiều quy tắc cùng đúng: chỉ được một quy tắc đúng' }]
const props = defineProps({ ...formProps, focusTarget: { type: Object as PropType<FocusTarget | null>, default: null } })
const emit = defineEmits(['ops'])
const sentences = ref<{ focusRule: (i: number) => void } | null>(null)
const roleSel = ref<FocusableEl | null>(null)
const hitSel = ref<FocusableEl | null>(null)
const vars = computed(() => availableVars(props.graph, props.catalog, props.dataMap, props.node.id))
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const valueOf = computed(() => valueNamer(props.graph, labelCtx(props.catalog)))
const table = computed(() => props.graph.tables.find((t) => t.key === (props.node as RuleNode).props.table))
const put = (next: CanvasTable) => emit('ops', [{ op: 'setTable', key: next.key, path: '', value: next }])

async function applyFocus() {
  const part = props.focusTarget?.focusPart
  if (part !== 'role' && part !== 'hit') return
  await nextTick()
  await nextTick()
  const ctrl = part === 'role' ? roleSel.value : hitSel.value
  ctrl?.scrollIntoView?.({ block: 'center' })
  ctrl?.focus?.()
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)

// Reasons tables have the one fixed output; a value table starts with none. Each row's `out` follows in the same value.
function kind(role: 'reasons' | 'value') {
  const t = table.value!
  if (role === 'reasons') {
    put({ ...t, role, hit: 'COLLECT', outputs: [{ name: 'reason', type: 'string', label: '' }], rows: t.rows.map((r) => ({ ...r, out: [''] })) })
  } else put({ ...t, role, hit: 'FIRST', outputs: [], rows: t.rows.map((r) => ({ ...r, out: [] })) })
}
</script>

<template>
  <div v-if="table" :data-table-key="table.key" class="flex min-w-0 flex-col gap-4">
    <div v-if="focusTarget?.title" id="i-r-guide" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
      <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
      <p v-if="focusTarget.detail && focusTarget.detail !== focusTarget.title" class="text-slate">{{ focusTarget.detail }}</p>
    </div>
    <UiField id="i-r-role" label="Loại bảng">
      <UiSelect ref="roleSel" id="i-r-role" compact :autofocus="focusTarget?.focusPart === 'role'" :model-value="table.role === 'reasons' ? 'reasons' : 'value'" :options="ROLES" @update:model-value="kind" />
    </UiField>
    <UiField id="i-r-name" label="Tên bảng">
      <input id="i-r-name" maxlength="200" :class="control" :value="table.name" @change="put({ ...table, name: ($event.target as HTMLInputElement).value })" />
    </UiField>
    <RuleSentences ref="sentences" :table="table" :vars="vars" :label-of="labelOf" :graph="graph" :catalog="catalog" :focus-target="focusTarget" @ops="emit('ops', $event)">
      <template #after-outputs>
        <UiField v-if="table.role !== 'reasons'" id="i-r-hit" label="Cách chọn dòng">
          <UiSelect ref="hitSel" id="i-r-hit" compact :autofocus="focusTarget?.focusPart === 'hit'" :model-value="table.hit" :options="HITS" @update:model-value="put({ ...table, hit: $event })" />
        </UiField>
      </template>
    </RuleSentences>
    <RuleOverview clickable :table="table" :label-of="labelOf" :name-of="valueOf" @pick="sentences?.focusRule($event)" />
  </div>
  <p v-else class="text-body text-fog">Bảng luật của khối này không còn.</p>
</template>
