<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What changed in a process, in its own sentences: before and after of each step that no longer reads the same,
     with the words that differ marked. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import type { SentenceChange } from '../../../../../server/canvas/sentences.ts'
import UiBadge from '../../../ui/UiBadge.vue'
import UiWordDiff from '../../../ui/UiWordDiff.vue'

defineProps({ changes: { type: Array as PropType<SentenceChange[]>, required: true } })
const badge = (c: SentenceChange) => (c.before === null ? { text: 'Mới', tone: 'good' } : c.after === null ? { text: 'Bỏ', tone: 'bad' } : { text: 'Đổi', tone: 'wait' })
</script>

<template>
  <ul class="divide-y divide-ash rounded-card border border-ash">
    <li v-for="c in changes" :key="c.id" class="flex flex-col gap-1 p-3 text-body">
      <p class="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">{{ c.name }} <UiBadge :tone="badge(c).tone">{{ badge(c).text }}</UiBadge></p>
      <p v-if="c.before" class="text-fog wrap-anywhere"><span class="font-medium">Trước:</span> <UiWordDiff v-if="c.after" side="before" :before="c.before" :after="c.after" /><template v-else>{{ c.before }}</template></p>
      <p v-if="c.after" class="wrap-anywhere"><span class="font-medium">{{ c.before ? 'Nay:' : 'Thêm:' }}</span> <UiWordDiff v-if="c.before" side="after" :before="c.before" :after="c.after" /><template v-else>{{ c.after }}</template></p>
    </li>
  </ul>
</template>
