<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The Điều a version adds, changes or removes, each with the running processes it touches. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import type { QuyCheSoSanhResponse } from '../../../../server/ekg/types.ts'
import { t } from '../../core/terms.ts'
import UiBadge from '../../ui/UiBadge.vue'
import { affectedLine, statusLabel, statusTone } from './quy-che.ts'

defineProps({ changes: { type: Array as PropType<QuyCheSoSanhResponse['dieu']>, required: true } })
</script>

<template>
  <ul class="divide-y divide-ash overflow-hidden rounded-card border border-ash">
    <li v-for="d in changes" :key="d.ref" class="flex flex-col gap-1 p-3" :class="d.status === 'bo' && 'bg-red-tint'">
      <p class="flex flex-wrap items-center gap-2 font-medium wrap-anywhere">{{ d.tieuDe ? `${d.ref}. ${d.tieuDe}` : d.ref }} <UiBadge :tone="statusTone(d.status)">{{ statusLabel(d.status) }}</UiBadge></p>
      <p v-if="d.anhHuong.length" class="text-small text-slate wrap-anywhere">{{ affectedLine(d.anhHuong, t('hoSo')) }}</p>
    </li>
  </ul>
</template>
