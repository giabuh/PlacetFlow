<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process's data sources (graph.lookups). Every lookup is read at the first lookup block; the key column is the source's own. -->
<script setup>
import { computed } from 'vue'
import { T, t } from '../../../core/terms.js'
import { GUIDE_URL } from '../model/guide.js'
import UiField from '../../../ui/UiField.vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.js'
import { newLookupName } from '../model/blocks.js'
import { LOOKUP_LIMIT } from '../model/contract.js'
import { byOrder, columnsIn } from './lookup-columns.js'
import { formProps } from './form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
const sourceOf = (view) => props.catalog.sources.find((s) => s.view === view)
const sorted = computed(() => byOrder(props.graph.lookups))
const startFields = computed(() => props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? [])

// A personal source is read only for the sender, or by a column that came from the sender.
function fromOptions(i) {
  const personal = sourceOf(sorted.value[i].view)?.ca_nhan !== false
  const options = [{ value: 'initiator', label: T('nguoiGui') }]
  if (!personal) for (const f of startFields.value) if (f.required && f.type !== 'file') options.push({ value: f.id, label: f.name })
  const fromSender = new Set(['initiator'])
  for (const l of sorted.value.slice(0, i)) {
    const source = sourceOf(l.view)
    const traced = fromSender.has(l.from)
    for (const c of columnsIn(source)) {
      const value = `${l.name}_${c.id}`
      if (traced) fromSender.add(value)
      if (traced || !personal) options.push({ value, label: `${source.nhan}: ${c.nhan}` })
    }
  }
  return options
}
// A source with no thu_tu 1 column falls back to its first; the lookup-key-column finding then reports it.
const keyOf = (view) => { const cols = columnsIn(sourceOf(view)); return cols.find((c) => c.thu_tu === 1) ?? cols[0] }
const full = computed(() => props.graph.lookups.length >= LOOKUP_LIMIT)
const label = (l) => `${sourceOf(l.view)?.nhan ?? l.view} (${l.name})`

const save = (lookups, extra = []) => emit('ops', [{ op: 'setProcess', path: 'lookups', value: lookups }, ...extra])
function add(view) {
  if (!view || full.value) return
  const order = Math.max(0, ...props.graph.lookups.map((l) => l.order)) + 1
  save([...props.graph.lookups, { order, name: newLookupName(props.graph, view), view, column: keyOf(view)?.id ?? '', from: 'initiator' }])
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
  save(props.graph.lookups.map((x) => (x === l ? { ...x, view, column: keyOf(view)?.id ?? '', from: 'initiator' } : x)), dropContext(l))
}
const remove = (l) => save(props.graph.lookups.filter((x) => x !== l), dropContext(l))
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="text-small text-fog">Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên.</p>
    <p class="text-small text-fog">{{ `Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` }}<a id="i-lk-guide" :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>.</p>
    <section v-for="(l, i) in sorted" :key="l.name" class="flex flex-col gap-3 rounded-card border border-ash p-3" :aria-label="label(l)">
      <UiField :id="`i-lk${i}-view`" label="Nguồn">
        <select :id="`i-lk${i}-view`" :class="control" @change="setView(l, $event.target.value)">
          <option v-for="s in catalog.sources" :key="s.view" :value="s.view" :selected="s.view === l.view">{{ s.nhan }}</option>
          <option v-if="!sourceOf(l.view)" :value="l.view" selected>{{ l.view }}</option>
        </select>
      </UiField>
      <UiField :id="`i-lk${i}-from`" label="Tra theo">
        <select :id="`i-lk${i}-from`" :class="control" @change="change(l, { from: $event.target.value })">
          <option v-for="o in fromOptions(i)" :key="o.value" :value="o.value" :selected="o.value === l.from">{{ o.label }}</option>
          <option v-if="!fromOptions(i).some((o) => o.value === l.from)" :value="l.from" selected>{{ l.from }}</option>
        </select>
      </UiField>
      <UiField :id="`i-lk${i}-col`" label="Cột khóa">
        <input :id="`i-lk${i}-col`" :class="control" readonly :value="sourceOf(l.view)?.cot?.[l.column]?.nhan ?? l.column" />
      </UiField>
      <div><UiButton :id="`i-lk${i}-del`" size="sm" :aria-label="`Bỏ nguồn ${label(l)}`" @click="remove(l)">Bỏ nguồn</UiButton></div>
    </section>
    <UiField id="i-lk-add" label="Thêm nguồn">
      <select id="i-lk-add" :class="control" :disabled="full" @change="add($event.target.value); $event.target.value = ''">
        <option value="" selected>Chọn nguồn…</option>
        <option v-for="s in catalog.sources" :key="s.view" :value="s.view">{{ s.nhan }}</option>
      </select>
    </UiField>
  </div>
</template>
