<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Read-only view of a captured value: photos, signature, location or scanned code. -->
<script setup lang="ts">
// @ts-nocheck
import { computed } from 'vue'
import FileImage from './FileImage.vue'
import { mapLink, parseLocation, photoKeys } from './capture.ts'

const props = defineProps({ kind: { type: String, required: true }, value: { type: String, default: '' }, task: { type: String, default: '' } })
const keys = computed(() => photoKeys(props.value))
const loc = computed(() => parseLocation(props.value))
const at = computed(() => {
  const d = new Date(loc.value?.at)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('vi-VN')
})
</script>

<template>
  <div v-if="kind === 'photo'" class="flex flex-wrap gap-2">
    <FileImage v-for="k in keys" :key="k" :file-key="k" :task="task" thumb />
    <span v-if="!keys.length" class="text-fog">Chưa có ảnh.</span>
  </div>
  <FileImage v-else-if="kind === 'signature' && value" :file-key="value" :task="task" alt="Bằng chứng xác nhận (nét ký tay)" />
  <p v-else-if="kind === 'location' && loc">
    {{ loc.lat.toFixed(6) }}, {{ loc.lng.toFixed(6) }}
    <span v-if="Number.isFinite(loc.acc)" class="text-fog">(sai số khoảng {{ Math.round(loc.acc) }} m)</span>
    <span v-if="at" class="text-fog"> lúc {{ at }}</span>
    · <a class="text-blue underline" :href="mapLink(loc.lat, loc.lng)" target="_blank" rel="noopener">Xem trên bản đồ</a>
  </p>
  <p v-else-if="kind === 'scan' && value" class="break-all font-mono">{{ value }}</p>
  <span v-else class="text-fog">Chưa có.</span>
</template>
