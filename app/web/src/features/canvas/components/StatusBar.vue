<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas's bottom-centre status: how many jobs are left before deploying (errors and warnings not yet understood),
     (errors only; warnings alone show as "N lưu ý" beside the ready mark), which opens the checklist, and "Sẵn sàng triển khai" when no error is left, then the data map toggle and "✎ Ghi chú". -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { CanvasFinding } from '../model/types.ts'

const props = defineProps({ findings: { type: Array as PropType<CanvasFinding[]>, default: () => [] }, answered: Boolean, failed: Boolean, dataOn: Boolean, goal: { type: String, default: 'triển khai' } })
const emit = defineEmits(['open', 'data', 'note'])
const errors = computed(() => props.findings.filter((f) => f.severity === 'error').length)
const warnings = computed(() => props.findings.length - errors.value)
</script>

<template>
  <div class="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 whitespace-nowrap rounded-card border border-ash bg-canvas px-4 py-1.5 text-small shadow-pop" aria-live="polite">
    <button v-if="errors" id="c-todo" type="button" class="shrink-0 cursor-pointer font-medium text-red-deep hover:underline" @click="emit('open')">Còn {{ errors }} việc trước khi {{ goal }}</button>
    <span v-if="failed" class="text-fog">Chưa kiểm tra được với máy chủ.</span>
    <span v-else-if="answered && !errors" class="text-green">Sẵn sàng {{ goal }}</span>
    <button v-if="!errors && warnings" id="c-todo" type="button" class="cursor-pointer font-medium text-amber hover:underline" @click="emit('open')">{{ warnings }} lưu ý</button>
    <span class="h-4 border-l border-ash" aria-hidden="true"></span>
    <button id="c-data" type="button" class="cursor-pointer font-medium hover:underline" :class="dataOn ? 'text-blue-deep' : 'text-charcoal'" :aria-pressed="dataOn" @click="emit('data')">◎ Bản đồ dữ liệu</button>
    <button id="c-note" type="button" class="cursor-pointer font-medium text-charcoal hover:underline" @click="emit('note')">✎ Ghi chú</button>
  </div>
</template>
