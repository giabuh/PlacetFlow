<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The lookup block's Thiết lập tab: a read-only summary of the process's data sources and a button that opens the editor (LookupForm) in a dialog. -->
<script setup>
import { computed, ref } from 'vue'
import { t } from '../../../core/terms.js'
import { GUIDE_URL } from '../model/guide.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { byOrder, columnsIn } from './lookup-columns.js'
import { fromChoices, sourceIn } from './lookup-options.js'
import { columnLabel, sourceLabel } from '../model/labels.js'
import { labelCtx } from '../model/label-ctx.js'
import { formProps } from './form-props.js'
import LookupForm from './LookupForm.vue'

const props = defineProps(formProps)
const emit = defineEmits(['ops'])
// Opens only from the button, never on selecting the block.
const open = ref(false)
const ctx = computed(() => labelCtx(props.catalog))
const sorted = computed(() => byOrder(props.graph.lookups))
// The label the editor's "Tra theo" shows for this lookup, a stale value included.
const fromLabel = (i, l) => fromChoices(props.graph, props.catalog, i, l.from).find((o) => o.value === l.from)?.label
const adds = (l) => [...columnsIn(sourceIn(props.catalog, l.view)).map((c) => c.nhan), `${sourceLabel(ctx.value, l.view)}: có dữ liệu`].join(', ')
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="text-small text-fog">Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên.</p>
    <p class="text-small text-fog">{{ `Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` }}<a id="i-lk-guide" :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>.</p>
    <p v-if="!sorted.length" id="i-lk-none" class="text-small text-fog">Chưa chọn nguồn dữ liệu</p>
    <section v-for="(l, i) in sorted" :key="l.name" class="flex flex-col gap-1 rounded-card border border-ash p-3" :aria-label="sourceLabel(ctx, l.view)">
      <h3 class="text-body font-semibold">{{ sourceLabel(ctx, l.view) }}</h3>
      <p :id="`i-lks-${i}-from`" class="text-body">Tra theo: {{ fromLabel(i, l) }}</p>
      <p :id="`i-lks-${i}-col`" class="text-body">Dò cột: {{ columnLabel(ctx, l.view, l.column) }}</p>
      <p v-if="sourceIn(catalog, l.view)" :id="`i-lks-${i}-adds`" class="text-small text-fog">Sau bước này có thêm: {{ adds(l) }}</p>
    </section>
    <div><UiButton id="i-open-lookups" variant="primary" @click="open = true">Mở trình chọn nguồn</UiButton></div>
    <UiDialog full info :open="open" title="Nguồn dữ liệu" @close="open = false">
      <LookupForm v-if="open" v-bind="props" @ops="emit('ops', $event)" />
    </UiDialog>
  </div>
</template>
