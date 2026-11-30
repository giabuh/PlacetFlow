<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The lookup block's Tổng quan: what each source is looked up by (the sources and columns themselves are the facts rows), and the editor (LookupForm) dialog, opened by openSetup. -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { t } from '../../../core/terms.ts'
import { GUIDE_URL } from '../model/guide.ts'
import UiDialog from '../../../ui/UiDialog.vue'
import { byOrder } from './lookup-columns.ts'
import { fromChoices } from './lookup-options.ts'
import { columnLabel, sourceLabel } from '../model/labels.ts'
import { labelCtx } from '../model/label-ctx.ts'
import type { CanvasLookup } from '../model/types.ts'
import { formProps, type FocusTarget } from './form-props.ts'
import LookupForm from './LookupForm.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
// Opens only through openSetup, never on selecting the block.
const open = ref(false)
const focusTarget = shallowRef<FocusTarget | null>(null)
let seq = 0
function openSetup(target: FocusTarget | null = null) {
  focusTarget.value = target ? { ...target, _seq: ++seq } : null
  open.value = true
}
function close() {
  open.value = false
  focusTarget.value = null
}
defineExpose({ openSetup })
const ctx = computed(() => labelCtx(props.catalog))
const sorted = computed(() => byOrder(props.graph.lookups))
// The label the editor's "Tra theo" shows for this lookup, a stale value included.
const fromLabel = (i: number, l: CanvasLookup) => fromChoices(props.graph, props.catalog, i, l.from).find((o) => o.value === l.from)?.label
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="text-small text-fog">Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên.</p>
    <p class="text-small text-fog">{{ `Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` }}<a id="i-lk-guide" :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>.</p>
    <p v-if="!sorted.length" id="i-lk-none" class="text-small text-fog">Chưa chọn nguồn dữ liệu</p>
    <section v-for="(l, i) in sorted" :key="l.name" class="flex flex-col gap-1" :aria-label="sourceLabel(ctx, l.view)">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ sourceLabel(ctx, l.view) }}</h3>
      <p :id="`i-lks-${i}-from`" class="text-body">Tra theo: {{ fromLabel(i, l) }}</p>
      <p :id="`i-lks-${i}-col`" class="text-body">Dò cột: {{ columnLabel(ctx, l.view, l.column) }}</p>
    </section>
    <UiDialog full info :open="open" title="Nguồn dữ liệu" @close="close">
      <LookupForm v-if="open" v-bind="props" :focus-target="focusTarget" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
