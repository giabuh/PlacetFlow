<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The facts of the open case. A page without a case has none. What nobody has filled in yet is one line at the end. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { FlowField, ResolvedBlock } from '../../../../../server/studio/app.ts'
import DeviceValue from '../../requests/device/DeviceValue.vue'
import { usePage } from '../context.ts'
import { isFile, showValue } from '../view.ts'
import BlockCard from './BlockCard.vue'
import CaseFile from './CaseFile.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const row = computed(() => page.value.data.record?.row)
const filled = computed(() => (props.block.fields ?? []).filter((f) => showValue(f.type, row.value?.values[f.id]) !== '—'))
// Of two fields where one stands in for the other, one is enough.
const answered = (f: FlowField) => filled.value.some((g) => g.insteadOf === f.id || g.id === f.insteadOf)
const missing = computed(() => (props.block.fields ?? []).filter((f) => !filled.value.includes(f) && !answered(f)).map((f) => f.name).join(', '))
const long = (v: unknown) => String(v ?? '').length > 60
const place = (type: string) => type === 'location' && !page.value.designing
</script>

<template>
  <BlockCard v-if="row" :block="block" title="Thông tin">
    <dl v-if="filled.length" class="grid gap-x-6 gap-y-4" :class="page.device === 'phone' ? 'grid-cols-1' : 'grid-cols-2'">
      <div v-for="f in filled" :key="f.id" class="min-w-0" :class="page.device !== 'phone' && long(row.values[f.id]) && 'col-span-2'">
        <dt class="mb-1 text-small text-steel">{{ f.name }}</dt>
        <dd class="text-body font-medium whitespace-pre-line wrap-anywhere">
          <DeviceValue v-if="place(f.type)" :kind="f.type" :value="String(row.values[f.id] ?? '')" />
          <CaseFile v-else-if="isFile(f.type)" :row="row" :field="f" />
          <template v-else>{{ page.data.record?.names?.[f.id] ?? showValue(f.type, row.values[f.id]) }}</template>
        </dd>
      </div>
    </dl>
    <p v-if="missing" class="text-small text-fog" :class="filled.length > 0 && 'mt-4 border-t border-ash pt-3'">Chưa có: {{ missing }}.</p>
    <p v-else-if="!filled.length" class="text-body text-steel">Không có thông tin nào để hiện.</p>
  </BlockCard>
</template>
