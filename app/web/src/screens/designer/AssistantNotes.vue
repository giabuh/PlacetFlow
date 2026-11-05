<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the assistant asks the person to read, grouped by step, above the steps (spec §8.4). Each step name opens that step. -->
<script setup>
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { notesByStep, noteText } from '../shared/assistant.js'

defineProps({ notes: { type: Array, required: true } })
const emit = defineEmits(['open', 'dismiss'])
</script>

<template>
  <UiAlert>
    <div class="flex flex-col gap-2">
      <p class="font-medium">Trợ lý đã điền bản nháp. Hãy đọc lại từng bước, chạy thử rồi mới triển khai.</p>
      <div v-for="group in notesByStep(notes)" :key="group.step" class="flex flex-col items-start gap-1">
        <UiButton variant="link" size="sm" class="px-0" @click="emit('open', group.step)">Bước {{ group.step }}</UiButton>
        <ul class="flex list-disc flex-col gap-1 pl-5">
          <li v-for="(note, i) in group.notes" :key="i">{{ noteText(note) }}</li>
        </ul>
      </div>
      <div>
        <UiButton variant="link" size="sm" class="px-0" @click="emit('dismiss')">Đã đọc</UiButton>
      </div>
    </div>
  </UiAlert>
</template>
