<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The facts of the open case. A page without a case has none. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import DeviceValue from '../../requests/device/DeviceValue.vue'
import { usePage } from '../context.ts'
import { showValue } from '../view.ts'
import BlockCard from './BlockCard.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const DEVICE = new Set(['photo', 'signature', 'location', 'scan'])
const row = computed(() => page.value.data.record?.row)
const long = (v: unknown) => String(v ?? '').length > 60
// A preview has no file behind its invented values.
const captured = (type: string) => DEVICE.has(type) && !page.value.designing
</script>

<template>
  <BlockCard v-if="row" :block="block" title="Thông tin">
    <dl v-if="block.fields?.length" class="grid gap-x-6 gap-y-4" :class="page.device === 'phone' ? 'grid-cols-1' : 'grid-cols-2'">
      <div v-for="f in block.fields" :key="f.id" class="min-w-0" :class="page.device !== 'phone' && long(row.values[f.id]) && 'col-span-2'">
        <dt class="mb-1 text-small text-steel">{{ f.name }}</dt>
        <dd class="text-body font-medium whitespace-pre-line wrap-anywhere">
          <DeviceValue v-if="captured(f.type)" :kind="f.type" :value="String(row.values[f.id] ?? '')" :task="row.taskId ?? ''" />
          <template v-else>{{ showValue(f.type, row.values[f.id]) }}</template>
        </dd>
      </div>
    </dl>
    <p v-else class="text-body text-steel">Không có thông tin nào để hiện.</p>
  </BlockCard>
</template>
