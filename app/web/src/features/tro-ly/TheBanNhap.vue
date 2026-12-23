<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Compact draft summary card inside TroLyNoi.vue (fits 384px chat panel): shows filled fields, updated highlight, missing fields, and "Mở bản nháp". -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { DeNghiDraft } from '../../../../server/tro-ly/types.ts'
import type { ChatDraft } from './hoi-thoai.ts'
import UiButton from '../../ui/UiButton.vue'
import UiIcon from '../../ui/UiIcon.vue'

const props = defineProps({
  d: { type: Object as PropType<ChatDraft | DeNghiDraft>, required: true },
  disabled: Boolean,
})
const emit = defineEmits(['mo'])

const updatedSet = computed(() => new Set(props.d.daCapNhat ?? []))
const items = computed(() => {
  if (Array.isArray(props.d.muc) && props.d.muc.length) return props.d.muc
  return Object.entries(props.d.values ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([id, v]) => ({ id, ten: id, giaTri: String(v) }))
})
</script>

<template>
  <section class="overflow-hidden rounded-input border border-ash bg-canvas" :aria-label="d.name">
    <header class="flex items-center gap-2 bg-blue-tint px-3 py-2 text-small font-semibold text-charcoal">
      <UiIcon name="sparkles" class="text-blue" />
      <span class="min-w-0 flex-1 wrap-anywhere">{{ d.name }}</span>
      <span v-if="updatedSet.size" class="shrink-0 rounded-pill bg-green-tint px-2 py-0.5 text-micro font-semibold text-green">Đã cập nhật</span>
      <span v-else class="shrink-0 rounded-pill bg-paper px-2 py-0.5 text-micro font-semibold text-steel">Bản nháp</span>
    </header>

    <dl v-if="items.length" class="flex flex-col gap-1.5 border-t border-ash px-3 py-2">
      <div v-for="item in items" :key="item.id" class="flex flex-col gap-0.5">
        <dt class="flex items-center gap-1.5 text-micro text-fog">
          <span>{{ item.ten }}</span>
          <span v-if="updatedSet.has(item.id)" class="rounded-pill bg-green-tint px-1.5 text-micro font-medium text-green">mới sửa</span>
        </dt>
        <dd class="text-small text-charcoal wrap-anywhere">{{ item.giaTri }}</dd>
      </div>
    </dl>

    <p v-if="d.loiModel" class="border-t border-ash bg-amber-tint/50 px-3 py-2 text-micro text-charcoal wrap-anywhere">
      AI chưa tự điền được các mục lúc này. Anh/chị bấm Mở bản nháp để điền tay hoặc nhắn thêm từng mục.
    </p>

    <p v-if="d.conThieu?.length" class="border-t border-ash bg-amber-tint/50 px-3 py-2 text-micro text-charcoal wrap-anywhere">
      <span class="font-semibold text-amber">Còn thiếu:</span> {{ d.conThieu.join(', ') }}
    </p>

    <div class="flex flex-col items-start gap-1 border-t border-ash px-3 py-2">
      <UiButton size="sm" variant="primary" :disabled="disabled" @click="emit('mo')">Mở bản nháp</UiButton>
      <span class="text-micro text-fog">Chưa gửi đi; nhắn thêm để sửa bản nháp này hoặc mở biểu mẫu để gửi.</span>
    </div>
  </section>
</template>
