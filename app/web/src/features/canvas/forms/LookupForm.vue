<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The editable list of the process's data sources (graph.lookups), shown in LookupPanel's dialog. The key column is the source's own. -->
<script setup lang="ts">
// @ts-nocheck
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.ts'
import { newLookupName } from '../model/blocks.ts'
import { LOOKUP_LIMIT } from '../model/contract.ts'
import { byOrder, columnsIn } from './lookup-columns.ts'
import { defaultFrom as defaultFrom_, fromChoices as fromChoices_, keyOf as keyOf_, newFromOptions, sourceIn } from './lookup-options.ts'
import { formProps } from './form-props.ts'
import { columnLabel, sourceLabel } from '../model/labels.ts'
import { labelCtx } from '../model/label-ctx.ts'

const props = defineProps({ ...formProps, focusTarget: { type: Object, default: null } })
const emit = defineEmits(['ops'])
const ctx = computed(() => labelCtx(props.catalog))
const sourceOf = (view) => sourceIn(props.catalog, view)
const sorted = computed(() => byOrder(props.graph.lookups))

// Data-identity ref maps keyed strictly by `l.name` (never array index or Vietnamese label).
const sectionRefs = new Map()
const viewRefs = new Map()
const fromRefs = new Map()
const delRefs = new Map()
const addRef = ref(null)
const bindRef = (map, key, el) => { if (el) map.set(key, el); else map.delete(key) }
const isTargeted = (l) => Boolean(props.focusTarget?.lookupName && props.focusTarget.lookupName === l.name)
const isControlTarget = (l, kind) => isTargeted(l) && (props.focusTarget?.control ?? 'from') === kind
const missingTarget = computed(() => Boolean(props.focusTarget?.lookupName && !sorted.value.some((l) => l.name === props.focusTarget.lookupName)))

async function applyFocus() {
  const target = props.focusTarget
  if (!target) return
  await nextTick()
  await nextTick()
  if (target.control === 'add') {
    addRef.value?.scrollIntoView?.({ block: 'center' })
    addRef.value?.focus?.()
    return
  }
  if (!target.lookupName) return
  const section = sectionRefs.get(target.lookupName)
  section?.scrollIntoView?.({ block: 'center' })
  const ctrl = target.control === 'view'
    ? viewRefs.get(target.lookupName)
    : target.control === 'del'
      ? delRefs.get(target.lookupName)
      : fromRefs.get(target.lookupName)
  ctrl?.focus?.()
}
onMounted(applyFocus)
watch(() => props.focusTarget, applyFocus)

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
    <p v-if="focusTarget?.sharedNote" id="i-lk-shared-note" class="rounded-card border border-ash bg-paper px-3 py-2 text-small text-slate">{{ focusTarget.sharedNote }}</p>
    <p v-if="missingTarget" id="i-lk-target-missing" role="alert" class="rounded-card border border-amber bg-amber-tint p-3 text-small text-amber">
      Nguồn dữ liệu cần sửa không còn trong danh sách. Hãy kiểm tra lại bản nháp hiện tại.
    </p>
    <section v-for="(l, i) in sorted" :key="l.name" :ref="(el) => bindRef(sectionRefs, l.name, el)" :data-lookup-name="l.name"
      class="flex flex-col gap-3 rounded-card border p-3" :class="isTargeted(l) ? 'border-blue bg-blue-tint/40' : 'border-ash'" :aria-label="label(l)">
      <div v-if="isTargeted(l) && focusTarget?.title" class="flex flex-col gap-1 rounded-button border border-blue/30 bg-blue-tint px-3 py-2 text-small">
        <p class="font-semibold text-blue-deep">{{ focusTarget.title }}</p>
        <p v-if="focusTarget.detail" class="text-slate">{{ focusTarget.detail }}</p>
        <p v-if="focusTarget.suggestions?.length" class="text-blue-deep">
          Mục tương thích trong bản nháp: {{ focusTarget.suggestions.map((s) => `${s.label} (${s.source})`).join(', ') }}.
        </p>
        <p v-else-if="focusTarget.missingHint" class="text-amber">{{ focusTarget.missingHint }}</p>
      </div>
      <UiField :id="`i-lk${i}-view`" label="Nguồn">
        <UiSelect :ref="(el) => bindRef(viewRefs, l.name, el)" :id="`i-lk${i}-view`" compact :autofocus="isControlTarget(l, 'view')" :model-value="l.view" :options="viewOptions(l.view)" @update:model-value="setView(l, $event)" />
      </UiField>
      <UiField :id="`i-lk${i}-from`" label="Tra theo">
        <UiSelect :ref="(el) => bindRef(fromRefs, l.name, el)" :id="`i-lk${i}-from`" compact :autofocus="isControlTarget(l, 'from')" :model-value="l.from" :options="fromChoices(i, l.from)" @update:model-value="change(l, { from: $event })" />
      </UiField>
      <UiField :id="`i-lk${i}-col`" label="Tra theo cột">
        <input :id="`i-lk${i}-col`" :class="control" readonly :value="columnLabel(ctx, l.view, l.column)" />
      </UiField>
      <p v-if="sourceOf(l.view)" :id="`i-lk-${i}-adds`" class="text-small text-fog">Sau bước này có thêm: {{ [...columnsIn(sourceOf(l.view)).map((c) => c.nhan), `${sourceLabel(ctx, l.view)}: có dữ liệu`].join(', ') }}</p>
      <div><UiButton :ref="(el) => bindRef(delRefs, l.name, el)" :id="`i-lk${i}-del`" size="sm" :aria-label="`Bỏ nguồn ${label(l)}`" @click="remove(l)">Bỏ nguồn</UiButton></div>
    </section>
    <UiField id="i-lk-add" label="Thêm nguồn">
      <!-- pick-to-add: the value stays '' so the placeholder shows after every pick -->
      <UiSelect ref="addRef" id="i-lk-add" compact :autofocus="focusTarget?.control === 'add'" model-value="" placeholder="Chọn nguồn…" :options="addOptions" :disabled="full" @update:model-value="add" />
    </UiField>
  </div>
</template>
