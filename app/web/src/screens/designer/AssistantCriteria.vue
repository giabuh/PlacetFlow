<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The criteria the assistant proposed, on step 6 (spec §8.4). AI stays off: only this button turns it on. -->
<script setup>
import { t } from '../../terms.js'
import UiButton from '../../ui/UiButton.vue'
import UiPanel from '../../ui/UiPanel.vue'

defineProps({ criteria: { type: Array, required: true } })
const emit = defineEmits(['enable'])
</script>

<template>
  <UiPanel title="Trợ lý gợi ý các tiêu chí này. AI vẫn đang tắt.">
    <div class="flex flex-col items-start gap-3">
      <ul class="flex list-disc flex-col gap-1 pl-5 text-body">
        <li v-for="(line, i) in criteria" :key="i">{{ line }}</li>
      </ul>
      <p class="text-small text-fog">Tiêu chí nên đo thử trên các {{ t('hoSo') }} mẫu trước khi dùng thật.</p>
      <UiButton @click="emit('enable')">Bật AI với các tiêu chí này</UiButton>
    </div>
  </UiPanel>
</template>
