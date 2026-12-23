<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The register rows that are due, over other work: the first few, so what is under them stays in sight. -->
<script setup lang="ts">
import { ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import UiButton from '../../ui/UiButton.vue'
import UiPanel from '../../ui/UiPanel.vue'
import DueRow from './DueRow.vue'

defineProps<{ title: string; dues: Notice[]; here?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const FIRST = 3
const all = ref(false)
</script>

<template>
  <UiPanel v-if="dues.length" :title="title" flush>
    <ul class="divide-y divide-ash"><DueRow v-for="n in all ? dues : dues.slice(0, FIRST)" :key="n.book + n.item + n.due" :notice="n" :here="here" @done="emit('done')" /></ul>
    <template v-if="dues.length > FIRST && !all" #footer><UiButton size="sm" @click="all = true">Xem thêm {{ dues.length - FIRST }} dòng đến hạn</UiButton></template>
  </UiPanel>
</template>
