<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../../server/workspaces/types.ts'
import { usePage } from '../context.ts'
import RecordCard from './RecordCard.vue'

defineProps<{ found: RecordPage; fields: FlowField[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const page = usePage()
</script>

<template>
  <ul class="grid gap-3 p-4" :class="{ phone: 'grid-cols-1', tablet: 'grid-cols-2', desktop: 'grid-cols-3' }[page.device]">
    <li v-for="r in found.rows" :key="r.id" class="flex min-w-0"><RecordCard :row="r" :fields="fields.slice(0, 6)" step @open="emit('open', $event)" /></li>
  </ul>
</template>
