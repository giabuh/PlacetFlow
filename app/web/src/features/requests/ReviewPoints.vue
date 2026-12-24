<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What to look at before deciding (review-points.ts): one conclusion, the three gravest points with their source and proof, the others one
     press away, and in one quiet line what was checked and found in order. The budget is always told: it is what an expense is weighed against. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { Review } from './review-points.ts'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import { card } from '../../ui/classes.ts'

const props = defineProps<{ review: Review; loading?: boolean; error?: string }>()
const SHOWN = 3, BUDGET = 'chuoi-budget.usage'
const lists = computed(() => {
  const { points } = props.review, seen = points.filter((p, i) => i < SHOWN || p.id === BUDGET), others = points.filter((p) => !seen.includes(p))
  return [{ points: seen, more: '' }, { points: others, more: `Xem thêm ${others.length} điểm` }].filter((l) => l.points.length)
})
const ICON: Record<string, [string, string]> = { bad: ['circle-alert', 'text-red'], wait: ['triangle-alert', 'text-amber'], good: ['circle-check', 'text-green'], neutral: ['info', 'text-steel'] }
const TEXT: Record<string, string> = { bad: 'text-red-deep', wait: 'text-amber', good: 'text-green' }
</script>

<template>
  <section v-if="review.conclusion || review.points.length || loading || error" id="goi-y-tro-ly" aria-labelledby="goi-y-title" :class="card">
    <header class="flex flex-col gap-1 px-4.5 py-3.5">
      <h2 id="goi-y-title" class="font-display text-title font-bold">Cần xem trước khi quyết định</h2>
      <!-- "Nothing to see" is not said while the figures are still out, or could not be read. -->
      <p v-if="review.conclusion && !(review.conclusion.tone === 'good' && (loading || error))" id="ket-luan" class="flex items-start gap-2 text-body font-semibold" :class="TEXT[review.conclusion.tone] ?? 'text-charcoal'">
        <UiIcon :name="ICON[review.conclusion.tone]?.[0] ?? 'info'" class="mt-0.5" /><span class="min-w-0 wrap-anywhere">{{ review.conclusion.text }}</span>
      </p>
      <p v-if="loading" role="status" class="text-small text-steel">Đang tính ảnh hưởng của khoản này…</p>
      <p v-else-if="error" class="text-small text-steel">Chưa tính được ảnh hưởng: {{ error }}</p>
    </header>
    <component :is="l.more ? UiDisclosure : 'div'" v-for="l in lists" :id="l.more ? 'diem-khac' : undefined" :key="l.more" :summary="l.more || undefined" class="border-t border-ash" :class="l.more && 'px-4.5 py-1'">
      <ul class="divide-y divide-ash" :class="l.more && '-mx-4.5 border-t border-ash'">
        <li v-for="p in l.points" :id="p.id" :key="p.id" class="px-4.5 py-3">
          <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <UiIcon :name="ICON[p.tone]![0]" class="self-center" :class="ICON[p.tone]![1]" />
            <span class="min-w-0 flex-1 basis-60 wrap-anywhere">{{ p.text }}</span>
            <span v-if="p.source && !p.proof" class="text-small text-fog">{{ p.source }}</span>
            <NhanAiNgoai v-if="p.aiNgoai" />
          </div>
          <UiDisclosure v-if="p.proof" class="ml-6"><template #summary><span class="text-small font-normal text-steel">Căn cứ: {{ p.source }}</span></template><p class="text-small text-steel wrap-anywhere">{{ p.proof }}</p></UiDisclosure>
        </li>
      </ul>
    </component>
    <p v-if="review.checked.length" class="flex flex-wrap gap-x-4 gap-y-1 border-t border-ash px-4.5 py-2.5 text-small text-fog">
      <span v-for="c in review.checked" :id="c.id" :key="c.id">{{ c.text }} <NhanAiNgoai v-if="c.aiNgoai" /></span>
    </p>
  </section>
</template>
