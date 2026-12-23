<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases of one application still open: the number opens their list there, or its source when the viewer's own list would be shorter. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { OverviewTableRow } from '../../../../server/insights/types.ts'
import { number } from '../../core/format.ts'
import { listBehind, nounOf, OPEN, type AppRef } from './app-lists.ts'

const props = defineProps({ row: { type: Object as PropType<OverviewTableRow>, required: true }, app: Object as PropType<AppRef>, words: Boolean })
const emit = defineEmits(['source'])
const href = computed(() => listBehind(props.app, OPEN, props.row.running))
const text = computed(() => number(props.row.running) + (props.words ? ' đang chạy' : ''))
</script>

<template>
  <a v-if="href" :href="href" :aria-label="`${number(row.running)} ${nounOf(app)} đang chạy, ${row.name}: mở danh sách`" class="font-semibold tabular-nums text-blue hover:underline">{{ text }}</a>
  <button v-else type="button" :aria-label="`Nguồn của Đang chạy, ${row.name}: ${number(row.running)}`" class="min-h-6 min-w-6 cursor-pointer text-left font-semibold tabular-nums text-blue hover:underline" @click="emit('source')">{{ text }}</button>
</template>
