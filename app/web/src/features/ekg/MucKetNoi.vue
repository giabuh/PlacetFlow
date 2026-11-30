<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The three ways a department's data comes in, with how many sources use each: a file it uploads (mức 1), its own
     software read by a link or connector IT sets up once (mức 2), and software that also takes writes (mức 3, through
     the department's own software: PlacetFlow never writes into it by itself). -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { t, T } from '../../core/terms.ts'

// ghi: null while the tickets are not loaded (a viewer without the map), so the card says nothing rather than none.
const props = defineProps({ tep: Number, tuDoc: Number, ghi: { type: Number as PropType<number | null>, default: null } })
const levels = computed(() => [
  { key: 'tep', name: 'Tải tệp', who: `${T('phongBan')} làm trên Excel`, how: 'Trưởng phòng hoặc người được giao tải tệp CSV; mỗi lần tải là một bản, có so sánh với bản trước.', count: props.tep,
    icon: 'M12 15V4m0 0-4 4m4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4' },
  { key: 'doc', name: 'Tự đọc', who: `${T('phongBan')} có phần mềm riêng`, how: 'IT kết nối một lần (link CSV hoặc cơ sở dữ liệu); PlacetFlow tự đọc lại theo lịch, không chép tay.', count: props.tuDoc,
    icon: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z' },
  { key: 'ghi', name: 'Tự đọc và ghi', who: 'Phần mềm có API ghi', how: `Kết quả đã duyệt được gửi sang phần mềm của ${t('phongBan')}; phần mềm đó tự ghi, ${t('phongBan')} vẫn giữ quyền.`, count: props.ghi,
    icon: 'M7 7h11l-3-3m3 13H6l3 3' },
])
</script>

<template>
  <section aria-labelledby="muc-ket-noi" class="flex flex-col gap-3">
    <div>
      <h2 id="muc-ket-noi" class="text-heading font-semibold text-ink">Ba mức kết nối</h2>
      <p class="text-body text-steel">PlacetFlow chạy được khi chưa có nguồn nào. {{ T('phongBan') }} nào đưa dữ liệu vào thì {{ t('nguoiDuyet') }} có thêm căn cứ, và {{ t('phongBan') }} đó vẫn là chủ dữ liệu.</p>
    </div>
    <ol class="grid gap-3 md:grid-cols-3">
      <li v-for="(l, i) in levels" :key="l.key" class="flex flex-col gap-2 rounded-card border p-4"
        :class="l.count ? 'border-blue bg-blue-tint' : 'border-dashed border-smoke bg-paper-soft'">
        <div class="flex items-center gap-3">
          <span class="grid size-10 shrink-0 place-items-center rounded-pill" :class="l.count ? 'bg-blue text-canvas' : 'bg-canvas text-fog'" aria-hidden="true">
            <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path :d="l.icon" /></svg>
          </span>
          <div class="min-w-0">
            <p class="text-micro font-semibold text-steel">Mức {{ i + 1 }}</p>
            <p class="font-semibold text-ink">{{ l.name }}</p>
          </div>
          <span v-if="l.count !== null" class="ml-auto text-small font-semibold" :class="l.count ? 'text-blue' : 'text-fog'">{{ l.count || 'Chưa có' }}{{ l.count ? ' nguồn' : '' }}</span>
        </div>
        <p class="text-small font-medium text-charcoal">{{ l.who }}</p>
        <p class="text-small text-steel">{{ l.how }}</p>
      </li>
    </ol>
  </section>
</template>
