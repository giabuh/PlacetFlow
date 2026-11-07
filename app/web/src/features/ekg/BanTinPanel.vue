<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Cần chú ý hôm nay" at the top of the overview: the highest risk level, the summary (AI or template, labelled so),
     up to 5 items with collapsible evidence trails and route links, or a quiet line when nothing needs attention today. -->
<script setup>
import { computed, inject, ref, watch } from 'vue'
import { NAVIGATE } from '../../core/run.js'
import { dateTime } from '../../core/format.js'
import { IMPACT_LABEL, toneOf } from '../../ui/status.js'
import { pathText } from './impact.js'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiPanel from '../../ui/UiPanel.vue'

const props = defineProps({ banTin: Object })
const emit = defineEmits(['open'])
const navigate = inject(NAVIGATE, null)

const MAX_ITEMS = 5
const STRIPE = { good: 'border-l-green', wait: 'border-l-amber', bad: 'border-l-red', neutral: 'border-l-smoke' }
const levelTone = (level) => (level ? toneOf('impact', level) : 'neutral')
const levelText = (level) => (level ? IMPACT_LABEL[level] : 'Chưa đủ dữ liệu')
const clock = (at) => {
  const s = dateTime(at)
  return s === '—' ? '—' : s.slice(-5)
}

const chosen = ref(null)
const expanded = ref(false)
watch(() => props.banTin, () => {
  chosen.value = null
  expanded.value = false
})

const items = computed(() => props.banTin?.items ?? [])
const extraCount = computed(() => Math.max(0, items.value.length - MAX_ITEMS))
const shownItems = computed(() => (expanded.value ? items.value : items.value.slice(0, MAX_ITEMS)))
const syncedClock = computed(() => clock(props.banTin?.syncedAt))

// The link names the page and what to open there (a node, a unit's quota, the confirmations, a process).
function openLink(link) {
  if (!link?.route) return
  emit('open', link)
  navigate?.(link.route, {}, link.query ?? {})
}
</script>

<template>
  <div v-if="banTin?.syncedAt && !items.length" class="flex flex-col gap-2">
    <UiAlert v-if="banTin.syncError" tone="wait">Đồ thị chưa đồng bộ được, bản tin có thể đã cũ.</UiAlert>
    <p class="flex flex-wrap items-center justify-between gap-2 rounded-card border border-ash bg-canvas px-4.5 py-3 text-small text-fog">
      <span>Hôm nay chưa có điều gì cần chú ý.</span>
      <span class="text-micro" :class="banTin.syncError ? 'text-amber' : 'text-fog'">Cập nhật lúc {{ syncedClock }}</span>
    </p>
  </div>
  <UiPanel v-else-if="banTin?.syncedAt" title="Cần chú ý hôm nay" :class="`border-l-3 ${STRIPE[levelTone(banTin.level)]}`">
    <template #actions><UiBadge :tone="levelTone(banTin.level)">{{ levelText(banTin.level) }}</UiBadge></template>
    <div class="flex flex-col gap-4">
      <UiAlert v-if="banTin.syncError" tone="wait">Đồ thị chưa đồng bộ được, bản tin có thể đã cũ.</UiAlert>
      <div v-if="banTin.summary">
        <p class="wrap-anywhere">{{ banTin.summary.text }}</p>
        <small class="mt-1 block text-micro text-fog">
          {{ banTin.summary.by === 'ai' ? 'AI viết từ các mục bên dưới; mọi con số đã được đối chiếu.' : 'Câu mẫu từ mục cao nhất.' }}
          Mức chỉ để tham khảo.
        </small>
      </div>
      <ul class="flex flex-col gap-2">
        <li v-for="item in shownItems" :key="item.key">
          <div class="flex items-start gap-2 rounded-button border px-3 py-2"
            :class="chosen === item.key ? 'border-blue bg-blue-tint' : 'border-ash'">
            <button :id="`ban-tin-${item.key}`" type="button"
              class="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
              :aria-expanded="chosen === item.key"
              @click="chosen = chosen === item.key ? null : item.key">
              <UiBadge class="w-36! shrink-0 justify-center whitespace-nowrap" :tone="levelTone(item.level)">{{ levelText(item.level) }}</UiBadge>
              <span class="min-w-0 flex-1 wrap-anywhere">
                <span>{{ item.text }}</span>
                <small v-if="item.leadersOnly" class="mt-0.5 block text-micro text-fog">Chỉ Ban giám đốc thấy</small>
              </span>
            </button>
            <UiButton v-if="item.link?.route" variant="link" size="sm" @click="openLink(item.link)">Mở</UiButton>
          </div>
          <p v-if="chosen === item.key" class="mt-1 pl-3 text-micro text-steel wrap-anywhere">Căn cứ: {{ pathText(item.path) }}</p>
        </li>
      </ul>
      <div v-if="extraCount > 0">
        <UiButton size="sm" :aria-expanded="expanded" @click="expanded = !expanded">
          {{ expanded ? 'Thu gọn' : `Xem thêm ${extraCount} mục` }}
        </UiButton>
      </div>
      <p class="text-micro" :class="banTin.syncError ? 'text-amber' : 'text-fog'">Cập nhật lúc {{ syncedClock }}</p>
    </div>
  </UiPanel>
</template>
