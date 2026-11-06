<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The notes that belong to no block (spec §8.2): what the assistant asks the person to read before deploying. -->
<script setup>
import UiButton from '../../../ui/UiButton.vue'
import { canvasNoteText } from '../model/assistant.js'

defineProps({ notes: { type: Array, required: true } })
const emit = defineEmits(['read'])
</script>

<template>
  <section class="flex flex-col gap-2 rounded-card border border-violet bg-paper-soft p-3 text-body" aria-label="Trợ lý ghi chú">
    <h3 class="font-semibold text-violet">Trợ lý ghi chú</h3>
    <p class="font-medium">Trợ lý đã vẽ bản nháp. Hãy xem lại từng khối, chạy thử rồi mới triển khai.</p>
    <ul class="flex list-disc flex-col gap-1 pl-5">
      <li v-for="(note, i) in notes" :key="i">{{ canvasNoteText(note) }}</li>
    </ul>
    <div><UiButton id="c-notes-read" variant="link" size="sm" class="px-0" @click="emit('read')">Đã đọc</UiButton></div>
  </section>
</template>
