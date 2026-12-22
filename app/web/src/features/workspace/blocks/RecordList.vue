<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../../server/workspaces/types.ts'
import { ago, dateTime } from '../../../core/format.ts'
import { showValue } from '../view.ts'
import StepBadge from './StepBadge.vue'

defineProps<{ found: RecordPage; fields: FlowField[] }>()
const emit = defineEmits<{ open: [id: string] }>()
</script>

<template>
  <ul class="divide-y divide-ash">
    <li v-for="r in found.rows" :key="r.id">
      <button type="button" :data-case="r.id" class="flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4.5 py-3 text-left text-body hover:bg-paper" @click="emit('open', r.id)">
        <span class="min-w-0">
          <strong class="block font-semibold wrap-anywhere">{{ r.title }}</strong>
          <span class="block text-small text-steel wrap-anywhere"><template v-for="f in fields.filter((f) => showValue(f.type, r.values[f.id]) !== '—').slice(0, 3)" :key="f.id">{{ f.name }}: {{ showValue(f.type, r.values[f.id]) }} · </template><time :datetime="r.startedAt" :title="dateTime(r.startedAt)">{{ ago(r.startedAt) }}</time></span>
        </span>
        <StepBadge :row="r" />
      </button>
    </li>
  </ul>
</template>
