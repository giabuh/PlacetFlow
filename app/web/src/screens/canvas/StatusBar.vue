<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas's bottom-centre status: the error or warning count, which opens the finding list, whether the check found
     nothing to stop a deploy, then the data map toggle and "✎ Ghi chú". -->
<script setup>
import { computed } from 'vue'

const props = defineProps({ findings: { type: Array, default: () => [] }, answered: Boolean, failed: Boolean, dataOn: Boolean })
const emit = defineEmits(['open', 'data', 'note'])
const count = (severity) => props.findings.filter((f) => f.severity === severity).length
const errors = computed(() => count('error'))
const warnings = computed(() => count('warning'))
</script>

<template>
  <div class="flex items-center gap-3 rounded-pill border border-ash bg-canvas px-4 py-1.5 text-small shadow-pop" aria-live="polite">
    <button v-if="errors" id="c-errors" type="button" class="cursor-pointer font-medium text-red-deep hover:underline" :aria-label="`${errors} lỗi, mở danh sách`" @click="emit('open')">⚠ {{ errors }} lỗi</button>
    <template v-else>
      <button v-if="warnings" id="c-warnings" type="button" class="cursor-pointer font-medium text-amber hover:underline" :aria-label="`${warnings} cảnh báo, mở danh sách`" @click="emit('open')">⚠ {{ warnings }} cảnh báo</button>
      <span v-if="failed" class="text-fog">Chưa kiểm tra được với máy chủ.</span>
      <span v-else-if="answered" class="text-green">Sẵn sàng triển khai</span>
    </template>
    <span class="h-4 border-l border-ash" aria-hidden="true"></span>
    <button id="c-data" type="button" class="cursor-pointer font-medium hover:underline" :class="dataOn ? 'text-blue-deep' : 'text-charcoal'" :aria-pressed="dataOn" @click="emit('data')">◎ Bản đồ dữ liệu</button>
    <button id="c-note" type="button" class="cursor-pointer font-medium text-charcoal hover:underline" @click="emit('note')">✎ Ghi chú</button>
  </div>
</template>
