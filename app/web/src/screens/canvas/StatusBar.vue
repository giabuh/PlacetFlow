<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas's bottom-centre status: the error count, which opens the finding list, or that the check found nothing to stop a deploy. -->
<script setup>
import { computed } from 'vue'

const props = defineProps({ findings: { type: Array, default: () => [] }, answered: Boolean, failed: Boolean })
const emit = defineEmits(['open'])
const errors = computed(() => props.findings.filter((f) => f.severity === 'error').length)
</script>

<template>
  <div class="flex items-center gap-3 rounded-pill border border-ash bg-canvas px-4 py-1.5 text-small shadow-pop" aria-live="polite">
    <button v-if="errors" id="c-errors" type="button" class="cursor-pointer font-medium text-red-deep hover:underline" :aria-label="`${errors} lỗi, mở danh sách`" @click="emit('open')">⚠ {{ errors }} lỗi</button>
    <span v-else-if="failed" class="text-fog">Chưa kiểm tra được với máy chủ.</span>
    <span v-else-if="answered" class="text-green">Sẵn sàng triển khai</span>
  </div>
</template>
