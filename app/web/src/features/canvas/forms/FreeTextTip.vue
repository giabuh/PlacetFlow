<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Why some data is missing from the condition pickers: free text cannot be compared reliably. Shown only when something is hidden. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { T, t } from '../../../core/terms.ts'
import { comparable } from '../model/sentences.ts'
import type { AvailableVar } from '../model/types.ts'
import UiButton from '../../../ui/UiButton.vue'

const props = defineProps({ id: { type: String, required: true }, vars: { type: Array as PropType<AvailableVar[]>, required: true } })
const hidden = computed(() => [...new Set(props.vars.filter((v) => !comparable(v)).map((v) => v.label))])
const open = ref(false)
const list = computed(() => hidden.value.slice(0, 3).map((l) => `“${l}”`).join(', ') + (hidden.value.length > 3 ? '…' : ''))
</script>

<template>
  <div v-if="hidden.length" :id="id" class="flex flex-col gap-1">
    <UiButton :id="`${id}-toggle`" icon="info" variant="quiet" size="sm" class="self-start" :aria-expanded="open" :aria-controls="`${id}-body`" @click="open = !open">Không thấy dữ liệu bạn cần?</UiButton>
    <p v-if="open" :id="`${id}-body`" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-small text-amber">
      <strong>Không thấy {{ list }}?</strong> Mục chữ tự do không dùng để so sánh được, vì gõ sai một ký tự là quy tắc không bao giờ khớp. Muốn so sánh, đổi mục đó thành <em>Chọn một</em> trong trình tạo biểu mẫu (khối {{ T('nguoiGui') }} nộp {{ t('hoSo') }}). Muốn hiểu nội dung chữ, dùng khối <em>Nhận xét trước khi duyệt</em>.
    </p>
  </div>
</template>
