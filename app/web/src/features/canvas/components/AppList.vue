<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The administrator's own applications on the start screen. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import type { AppSummary } from '../model/app-release.ts'

defineProps({ apps: { type: Array as PropType<AppSummary[]>, required: true }, error: { type: String, default: '' } })
const emit = defineEmits(['open', 'retry'])
const state = (a: AppSummary) => (a.active === null ? 'Chưa xuất bản' : a.active === a.revision ? `Đang dùng bản ${a.active}` : `Đang dùng bản ${a.active} · có bản nháp mới hơn`)
</script>

<template>
  <section v-if="apps.length || error" class="flex flex-col gap-3 rounded-card border border-smoke bg-canvas p-4" aria-labelledby="start-mine">
    <h3 id="start-mine" class="text-title font-semibold">Ứng dụng của bạn</h3>
    <UiAlert v-if="error" tone="error"><p>Chưa tải được danh sách ứng dụng: {{ error }}</p><UiButton class="mt-2" size="sm" @click="emit('retry')">Tải lại</UiButton></UiAlert>
    <ul v-else class="max-h-60 divide-y divide-ash overflow-y-auto">
      <li v-for="a in apps" :key="a.id">
        <button :id="`start-mine-${a.id}`" type="button" class="flex w-full cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-button px-2 py-2 text-left hover:bg-paper" @click="emit('open', a.id)">
          <span class="min-w-0 text-body font-medium wrap-anywhere">{{ a.name || 'Ứng dụng chưa đặt tên' }}</span>
          <span class="text-small text-slate">{{ state(a) }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>
