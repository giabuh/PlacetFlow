<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the assistant is reading, as one line that opens on every step so far. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { dangLam, type SuyLuanStep } from './suy-luan.ts'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'

defineProps({ buoc: { type: Array as PropType<SuyLuanStep[]>, required: true }, xong: Boolean })
const ICON: Record<string, string> = { xong: 'check', loi: 'circle-alert' }
const NOI: Record<string, string> = { xong: 'xong', loi: 'chưa làm được' }
</script>

<template>
  <UiDisclosure>
    <template #summary>
      <span class="flex items-center gap-2 text-small font-medium text-steel">
        {{ xong ? `Đã làm ${buoc.length} bước` : dangLam(buoc) }}
        <UiIcon v-if="!xong" name="loader-circle" class="animate-spin text-blue" />
      </span>
    </template>
    <ol class="flex flex-col gap-1.5 text-small text-steel">
      <li v-for="s in buoc" :key="s.ma" class="flex items-start gap-2">
        <UiIcon :name="ICON[s.trangThai ?? ''] ?? 'clock'" class="mt-0.5" :class="s.trangThai === 'loi' && 'text-amber'" />
        <span class="min-w-0 wrap-anywhere">{{ s.nhan }}<template v-if="s.chiTiet">: {{ s.chiTiet }}</template><span class="sr-only">, {{ NOI[s.trangThai ?? ''] ?? 'đang làm' }}</span></span>
      </li>
    </ol>
  </UiDisclosure>
</template>
