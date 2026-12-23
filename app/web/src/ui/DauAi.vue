<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One mark wherever the AI wrote something for the reader (spec AI làm giúp): the same violet mark everywhere, so it is
     plain how much the assistant did and that a person still decides. `nhan` names what it did. -->
<script setup lang="ts">
import UiIcon from './UiIcon.vue'

defineProps({ nhan: { type: String, default: 'AI làm giúp' } })
</script>

<template>
  <span class="inline-flex max-w-full items-center gap-1 rounded-pill border border-violet bg-paper-soft px-2 py-0.5 text-micro font-semibold text-violet"
    title="Do AI soạn từ dữ liệu bạn được xem; người quyết định vẫn là bạn"><UiIcon name="sparkles" class="size-3.5" /><span class="truncate">{{ nhan }}</span></span>
</template>
