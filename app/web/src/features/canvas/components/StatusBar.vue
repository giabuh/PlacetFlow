<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The last row of the editor: how many things are left to do (errors only; warnings alone show as "N lưu ý" beside the ready mark),
     which opens the checklist, and, beside the drawing, the data map and "Ghi chú". -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { CanvasFinding } from '../model/types.ts'
import UiButton from '../../../ui/UiButton.vue'

const props = defineProps({ findings: { type: Array as PropType<CanvasFinding[]>, default: () => [] }, answered: Boolean, failed: Boolean, dataOn: Boolean, drawing: Boolean,
  unchanged: Boolean }) // the same as what is in use: nothing here is ready or waiting
const emit = defineEmits(['open', 'data', 'note'])
const errors = computed(() => props.findings.filter((f) => f.severity === 'error').length)
const warnings = computed(() => props.findings.length - errors.value)
</script>

<template>
  <div class="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-t border-ash bg-canvas px-4 py-1 text-small" aria-live="polite">
    <button v-if="errors" id="c-todo" type="button" class="shrink-0 cursor-pointer font-semibold text-amber hover:underline" @click="emit('open')">Còn {{ errors }} việc trước khi đưa vào sử dụng</button>
    <span v-if="failed" class="text-fog">Chưa kiểm tra được với máy chủ.</span>
    <span v-else-if="unchanged && !errors" class="text-fog">Giống bản đang dùng</span>
    <span v-else-if="answered && !errors" class="text-green">Sẵn sàng đưa vào sử dụng</span>
    <button v-if="!errors && warnings" id="c-todo" type="button" class="cursor-pointer font-medium text-amber hover:underline" @click="emit('open')">{{ warnings }} lưu ý</button>
    <template v-if="drawing">
    <UiButton id="c-data" variant="quiet" size="sm" icon="crosshair" :aria-pressed="dataOn" @click="emit('data')">Bản đồ dữ liệu</UiButton>
    <UiButton id="c-note" variant="quiet" size="sm" icon="pencil" @click="emit('note')">Ghi chú</UiButton>
    </template>
  </div>
</template>
