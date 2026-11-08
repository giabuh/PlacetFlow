<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process's data sources (graph.lookups). Every lookup is read at the first lookup block; the key column is the source's own. -->
<script setup>
import { computed } from 'vue'
import { T, t } from '../../../core/terms.js'
import { GUIDE_URL } from '../model/guide.js'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.js'
import { newLookupName } from '../model/blocks.js'
import { LOOKUP_LIMIT } from '../model/contract.js'
import { byOrder, columnsIn } from './lookup-columns.js'
import { formProps } from './form-props.js'
import { STALE, UNNAMED_FIELD, columnLabel, sourceColumnLabel, sourceLabel } from '../model/labels.js'
import { labelCtx, labelsFor } from '../model/label-ctx.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const ctx = computed(() => labelCtx(props.catalog))
const sourceOf = (view) => props.catalog.sources.find((s) => s.view === view)
const sorted = computed(() => byOrder(props.graph.lookups))
const startFields = computed(() => props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? [])

const viewOptions = (cur) => [...props.catalog.sources.map((s) => ({ value: s.view, label: s.nhan })), ...(sourceOf(cur) ? [] : [{ value: cur, label: sourceLabel(ctx.value, cur) }])]
const addOptions = computed(() => props.catalog.sources.map((s) => ({ value: s.view, label: s.nhan })))
// A "Tra theo" value that is no longer offered reads by its label if that still resolves, else as old data.
const fromChoices = (i, cur) => {
  const o = fromOptions(i)
  if (o.some((x) => x.value === cur)) return o
  const known = labelsFor(props.graph, props.catalog)(cur)
  return [...o, { value: cur, label: known === STALE ? STALE : `${known} (không còn dùng được)` }]
}
// A personal source is read only for the sender, or by a column that came from the sender.
function fromOptions(i) {
  const personal = sourceOf(sorted.value[i].view)?.ca_nhan !== false
  const options = [{ value: 'initiator', label: T('nguoiGui') }]
  if (!personal) for (const f of startFields.value) if (f.required && f.type !== 'file') options.push({ value: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD })
  const fromSender = new Set(['initiator'])
  for (const l of sorted.value.slice(0, i)) {
    const source = sourceOf(l.view)
    const traced = fromSender.has(l.from)
    for (const c of columnsIn(source)) {
      const value = `${l.name}_${c.id}`
      if (traced) fromSender.add(value)
      if (traced || !personal) options.push({ value, label: sourceColumnLabel(ctx.value, l.view, c.id) })
    }
  }
  return options
}
// A source with no thu_tu 1 column falls back to its first; the lookup-key-column finding then reports it.
const keyOf = (view) => { const cols = columnsIn(sourceOf(view)); return cols.find((c) => c.thu_tu === 1) ?? cols[0] }
// shortcut: the source declares no meaning for its key column, so the known one (don_vi = unit) is matched by id; add pairs here as sources do.
const KEY_MEANING = { don_vi: 'unit' }
// A shared source keyed by a column the sender fills in (the start field with that meaning) reads by that field; otherwise by the sender.
function defaultFrom(view) {
  const key = keyOf(view)
  const field = sourceOf(view)?.ca_nhan === false && startFields.value.find((f) => f.meaning && f.meaning === KEY_MEANING[key?.id] && f.required && f.type !== 'file')
  return field ? field.id : 'initiator'
}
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
    <p class="text-small text-fog">Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên.</p>
    <p class="text-small text-fog">{{ `Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` }}<a id="i-lk-guide" :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>.</p>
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
