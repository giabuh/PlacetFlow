<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A table on a wide screen; a phone gets the list, whose rows carry the same fields. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../../server/workspaces/types.ts'
import { date } from '../../../core/format.ts'
import { usePage } from '../context.ts'
import { isFile, showValue } from '../view.ts'
import CaseFile from './CaseFile.vue'
import RecordList from './RecordList.vue'
import StepBadge from './StepBadge.vue'

defineProps<{ found: RecordPage; fields: FlowField[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const page = usePage()
const phone = computed(() => page.value.device === 'phone')
const cell = 'border-b border-ash px-3.5 py-2.5 align-middle first:pl-4.5 last:pr-4.5'
</script>

<template>
  <RecordList v-if="phone" :found="found" :fields="fields" @open="emit('open', $event)" />
  <div v-else tabindex="0" role="region" :aria-label="page.app.subject" class="overflow-x-auto">
    <table class="w-full border-collapse text-left text-body">
      <thead><tr>
        <th v-for="h in [page.app.subject, ...fields.map((f) => f.name), 'Bước', 'Ngày tạo']" :key="h" scope="col" class="h-10 whitespace-nowrap border-b-2 border-card-border bg-paper px-3.5 text-micro font-semibold text-steel first:pl-4.5 last:pr-4.5">{{ h }}</th>
      </tr></thead>
      <tbody>
        <tr v-for="r in found.rows" :key="r.id" class="hover:bg-row-hover last:*:border-b-0">
          <th scope="row" class="min-w-48 font-normal" :class="cell"><button type="button" :data-case="r.id" class="min-h-6 cursor-pointer text-left font-semibold text-blue-deep wrap-anywhere hover:underline" @click="emit('open', r.id)">{{ r.title }}</button></th>
          <td v-for="f in fields" :key="f.id" class="min-w-24 max-w-xs wrap-anywhere" :class="[cell, f.type === 'long' && 'tabular-nums', f.type === 'file' && 'min-w-40']"><CaseFile v-if="isFile(f.type)" :row="r" :field="f" brief /><template v-else>{{ showValue(f.type, r.values[f.id]) }}</template></td>
          <td class="min-w-40" :class="cell"><StepBadge :row="r" /></td>
          <td class="whitespace-nowrap tabular-nums" :class="cell">{{ date(r.startedAt) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
