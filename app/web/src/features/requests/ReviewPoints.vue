<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What to look at before deciding (review-points.ts): one conclusion, the three gravest points with their proof, the others one
     press away, and in one quiet line what was checked, found in order and read when. What is missing and the budget are always told: nobody should have to
     open something to learn of them. Around the content of a request it stands twice: `part="first"` with what is grave, `part="later"` under it. -->
<script setup lang="ts">
import { computed } from 'vue'
import { DATA, isFirst, type Point, type Review } from './review-points.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import { card } from '../../ui/classes.ts'

const props = defineProps<{ review: Review; loading?: boolean; error?: string; part?: 'first' | 'later' }>()
const SHOWN = 3, ALWAYS = ['con-thieu', 'chua-giai-thich', 'chuoi-budget.usage', 'chuoi-budget.crowded']
const later = computed(() => props.part === 'later')
const short = (points: Point[]) => points.filter((p, i) => i < SHOWN || ALWAYS.includes(p.id))
// Around the content the first few of what is grave stand before it and everything else under it, so one link leads to all the rest.
const above = computed(() => short(props.review.points.filter(isFirst)))
const below = computed(() => props.review.points.filter((p) => !above.value.includes(p)))
const ahead = computed(() => (props.part === 'first' ? below.value.length : 0))
const go = () => { const to = document.getElementById('diem-sau'); to?.scrollIntoView({ block: 'center' }); to?.focus({ preventScroll: true }) }
const checked = computed(() => (props.part === 'first' && below.value.length ? [] : props.review.checked))
const lists = computed(() => {
  const points = props.review.points, seen = props.part ? later.value ? below.value : above.value : short(points), others = props.part ? [] : points.filter((p) => !seen.includes(p))
  return [{ points: seen, more: '' }, { points: others, more: `Xem thêm ${others.length} điểm` }].filter((l) => l.points.length)
})
const ICON: Record<string, [string, string]> = { bad: ['circle-alert', 'text-red'], wait: ['triangle-alert', 'text-amber'], good: ['circle-check', 'text-green'], neutral: ['info', 'text-steel'] }
const TEXT: Record<string, string> = { bad: 'text-red-deep', wait: 'text-amber', good: 'text-green' }
</script>

<template>
  <section v-if="later ? below.length : review.conclusion || review.points.length || loading || error" :id="later ? 'diem-sau' : 'goi-y-tro-ly'" :tabindex="later ? -1 : undefined" :aria-labelledby="later ? 'diem-sau-title' : 'goi-y-title'" :class="card">
    <h2 v-if="later" id="diem-sau-title" class="px-4.5 py-3.5 font-display text-title font-bold">Điểm khác nên biết</h2>
    <header v-else class="flex flex-col gap-1 px-4.5 py-3.5">
      <h2 id="goi-y-title" class="font-display text-title font-bold">Cần xem trước khi quyết định</h2>
      <!-- "Nothing to see" is not said while the figures are still out, or could not be read. -->
      <p v-if="review.conclusion && !(review.conclusion.tone === 'good' && (loading || error))" id="ket-luan" class="flex items-start gap-2 text-body font-semibold" :class="TEXT[review.conclusion.tone] ?? 'text-charcoal'">
        <UiIcon :name="ICON[review.conclusion.tone]?.[0] ?? 'info'" class="mt-0.5" /><span class="min-w-0 wrap-anywhere">{{ review.conclusion.text }}</span>
      </p>
      <p v-if="loading" role="status" class="text-small text-steel">Đang tính ảnh hưởng của khoản này…</p>
      <p v-else-if="error" class="text-small text-steel">Chưa tính được ảnh hưởng: {{ error }}</p>
    </header>
    <component :is="l.more ? UiDisclosure : 'div'" v-for="l in lists" :id="l.more ? later ? 'diem-khac-sau' : 'diem-khac' : undefined" :key="l.more" :summary="l.more || undefined" class="border-t border-ash" :class="l.more && 'px-4.5 py-1'">
      <ul class="divide-y divide-ash" :class="l.more && '-mx-4.5 border-t border-ash'">
        <li v-for="p in l.points" :id="p.id" :key="p.id" class="px-4.5 py-3">
          <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <UiIcon :name="ICON[p.tone]![0]" class="self-center" :class="ICON[p.tone]![1]" />
            <span class="min-w-0 flex-1 basis-60 wrap-anywhere">{{ p.text }}</span>
            <span v-if="p.source && !p.proof && p.source !== DATA" class="text-small text-fog">{{ p.source }}</span>
            <NhanAiNgoai v-if="p.aiNgoai" />
          </div>
          <UiDisclosure v-if="p.proof" class="ml-6"><template #summary><span class="text-small font-normal text-steel">Lấy từ đâu</span></template><p class="text-small text-steel wrap-anywhere">{{ p.proof }}</p></UiDisclosure>
        </li>
      </ul>
    </component>
    <div v-if="ahead" class="border-t border-ash px-4.5 py-1.5"><UiButton id="toi-diem-sau" variant="quiet" size="sm" icon="arrow-down" @click="go">Xem thêm {{ ahead }} điểm ở dưới nội dung</UiButton></div>
    <p v-if="checked.length" class="flex flex-wrap gap-x-4 gap-y-1 border-t border-ash px-4.5 py-2.5 text-small text-fog">
      <span v-for="c in checked" :id="c.id" :key="c.id">{{ c.text }} <NhanAiNgoai v-if="c.aiNgoai" /></span>
    </p>
  </section>
</template>
