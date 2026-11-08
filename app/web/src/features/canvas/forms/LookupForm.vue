<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The editable list of the process's data sources (graph.lookups), shown in LookupPanel's dialog. The key column is the source's own. -->
<script setup>
import { computed } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.js'
import { newLookupName } from '../model/blocks.js'
import { LOOKUP_LIMIT } from '../model/contract.js'
import { byOrder, columnsIn } from './lookup-columns.js'
import { defaultFrom as defaultFrom_, fromChoices as fromChoices_, keyOf as keyOf_, newFromOptions, sourceIn } from './lookup-options.js'
import { formProps } from './form-props.js'
import { columnLabel, sourceLabel } from '../model/labels.js'
import { labelCtx } from '../model/label-ctx.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const ctx = computed(() => labelCtx(props.catalog))
const sourceOf = (view) => sourceIn(props.catalog, view)
const sorted = computed(() => byOrder(props.graph.lookups))

const viewOptions = (cur) => [...props.catalog.sources.map((s) => ({ value: s.view, label: s.nhan })), ...(sourceOf(cur) ? [] : [{ value: cur, label: sourceLabel(ctx.value, cur) }])]
// A source whose every "Tra theo" value is already used by an earlier lookup of it has nothing new to add.
const addOptions = computed(() => props.catalog.sources.filter((s) => newFromOptions(props.graph, props.catalog, s.view).length > 0).map((s) => ({ value: s.view, label: s.nhan })))
const keyOf = (view) => keyOf_(props.catalog, view)
const fromChoices = (i, cur) => fromChoices_(props.graph, props.catalog, i, cur)
const defaultFrom = (view) => defaultFrom_(props.graph, props.catalog, view)
const full = computed(() => props.graph.lookups.length >= LOOKUP_LIMIT)
const label = (l) => sourceLabel(ctx.value, l.view)

const save = (lookups, extra = []) => emit('ops', [{ op: 'setProcess', path: 'lookups', value: lookups }, ...extra])
function add(view) {
  if (!view || full.value) return
  const order = Math.max(0, ...props.graph.lookups.map((l) => l.order)) + 1
  save([...props.graph.lookups, { order, name: newLookupName(props.graph, view), view, column: keyOf(view)?.id ?? '', from: defaultFrom(view) }])
}
// The name stays when the source changes: other blocks may already read `<name>_<column>`.
const change = (l, patch) => save(props.graph.lookups.map((x) => (x === l ? { ...x, ...patch } : x)))
// The lookup's columns leave screening.context in the same list.
function dropContext(l) {
  const sc = props.graph.screening
  const context = sc?.context.filter((c) => !c.startsWith(`${l.name}_`))
  return sc && context.length !== sc.context.length ? [{ op: 'setProcess', path: 'screening.context', value: context }] : []
}
function setView(l, view) {
  save(props.graph.lookups.map((x) => (x === l ? { ...x, view, column: keyOf(view)?.id ?? '', from: defaultFrom(view) } : x)), dropContext(l))
}
const remove = (l) => save(props.graph.lookups.filter((x) => x !== l), dropContext(l))
</script>

<template>
  <div class="flex flex-col gap-4">
    <section v-for="(l, i) in sorted" :key="l.name" class="flex flex-col gap-3 rounded-card border border-ash p-3" :aria-label="label(l)">
      <UiField :id="`i-lk${i}-view`" label="Nguồn">
        <UiSelect :id="`i-lk${i}-view`" compact :model-value="l.view" :options="viewOptions(l.view)" @update:model-value="setView(l, $event)" />
      </UiField>
      <UiField :id="`i-lk${i}-from`" label="Tra theo">
        <UiSelect :id="`i-lk${i}-from`" compact :model-value="l.from" :options="fromChoices(i, l.from)" @update:model-value="change(l, { from: $event })" />
      </UiField>
      <UiField :id="`i-lk${i}-col`" label="Tra theo cột">
        <input :id="`i-lk${i}-col`" :class="control" readonly :value="columnLabel(ctx, l.view, l.column)" />
      </UiField>
      <p v-if="sourceOf(l.view)" :id="`i-lk-${i}-adds`" class="text-small text-fog">Sau bước này có thêm: {{ [...columnsIn(sourceOf(l.view)).map((c) => c.nhan), `${sourceLabel(ctx, l.view)}: có dữ liệu`].join(', ') }}</p>
      <div><UiButton :id="`i-lk${i}-del`" size="sm" :aria-label="`Bỏ nguồn ${label(l)}`" @click="remove(l)">Bỏ nguồn</UiButton></div>
    </section>
    <UiField id="i-lk-add" label="Thêm nguồn">
      <!-- pick-to-add: the value stays '' so the placeholder shows after every pick -->
      <UiSelect id="i-lk-add" compact model-value="" placeholder="Chọn nguồn…" :options="addOptions" :disabled="full" @update:model-value="add" />
    </UiField>
  </div>
</template>
