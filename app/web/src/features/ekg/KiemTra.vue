<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How a decision record was checked against the ledger: folded on the screen, always on the printed sheet (HopDen.vue). -->
<script setup lang="ts">
import type { HopDenDetailResponse } from '../../../../server/ekg/types.ts'
import { dateTime } from '../../core/format.ts'
import UiIcon from '../../ui/UiIcon.vue'
import { anchor, checkLines } from './hop-den.ts'

defineProps<{ record: Pick<HopDenDetailResponse, 'check' | 'at'>; graph?: { version: number; syncedAt?: string | null; syncError?: boolean } | null }>()
</script>

<template>
  <div class="flex flex-col gap-2 text-small print:gap-0.5 print:text-micro">
    <ul class="flex flex-col gap-1 print:gap-0">
      <li v-for="l in checkLines(record.check)" :key="l.text" class="flex items-start gap-2"><UiIcon :name="l.ok ? 'check' : 'x'" class="mt-0.5" :class="l.ok ? 'text-green' : 'text-red-deep'" /><span>{{ l.text }}<span class="sr-only">: {{ l.ok ? 'đạt' : 'không đạt' }}</span></span></li>
    </ul>
    <p class="text-fog">Ghi vào sổ lúc {{ dateTime(record.at) }}. Mã ghi nhớ: <span class="font-mono break-all">{{ anchor(record.check) }}</span></p>
    <p v-if="graph" class="text-fog">Dữ liệu tổ chức lúc đó: bản {{ graph.version }}<template v-if="graph.syncedAt">, cập nhật lúc {{ dateTime(graph.syncedAt) }}</template>.<span v-if="graph.syncError" class="text-amber"> Lần cập nhật gần nhất bị lỗi.</span></p>
  </div>
</template>
