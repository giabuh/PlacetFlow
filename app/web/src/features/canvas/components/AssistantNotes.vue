<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The notes that belong to no block (spec §8.2): what the assistant asks the person to read before deploying. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import NhanAiNgoai from '../../../ui/NhanAiNgoai.vue'
import { canvasNoteText } from '../model/assistant.ts'
import type { CanvasAssistantNote } from '../model/types.ts'

defineProps({ notes: { type: Array as PropType<CanvasAssistantNote[]>, required: true }, aiNgoai: Boolean })
const emit = defineEmits(['read'])
</script>

<template>
  <section class="flex flex-col gap-2 rounded-card border border-violet bg-paper-soft p-3 text-body" aria-label="Trợ lý ghi chú">
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="font-semibold text-violet">Trợ lý ghi chú</h3>
      <NhanAiNgoai v-if="aiNgoai" />
    </div>
    <p class="font-medium">Trợ lý đã vẽ bản nháp. Hãy xem lại từng khối, chạy thử rồi mới đưa vào sử dụng.</p>
    <ul v-if="notes.length" class="flex list-disc flex-col gap-1 pl-5">
      <li v-for="(note, i) in notes" :key="i">{{ canvasNoteText(note) }}</li>
    </ul>
    <div><UiButton id="c-notes-read" variant="quiet" size="sm" class="px-0" @click="emit('read')">Đã đọc</UiButton></div>
  </section>
</template>
