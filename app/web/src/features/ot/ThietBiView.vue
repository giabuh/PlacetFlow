<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The device page as data in, markup out (ThietBi.vue loads and listens): each device's metrics with their latest value,
     a sparkline, threshold and state; the open metric shows its history and the request its breach opened. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { ago, shortDateTime } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import { t, T } from '../../core/terms.ts'
import { breachedFirst, incidentOf, spark, stateOf, threshold, withUnit, type OtMetric, type OtResponse } from './thiet-bi.ts'

const props = defineProps({
  data: { type: Object as PropType<OtResponse | null>, default: null },
  open: { type: String as PropType<string | null>, default: null },
  live: { type: String, default: 'connecting' },
  failed: { type: String, default: '' },
  now: { type: Number, default: () => Date.now() },
})
const emit = defineEmits<{ select: [key: string]; reload: [] }>()

const LIVE: Record<string, { tone: string; label: string }> = {
  live: { tone: 'good', label: 'Đang nhận trực tiếp' },
  connecting: { tone: 'system', label: 'Đang kết nối' },
  retrying: { tone: 'wait', label: 'Mất kết nối, đang thử lại' },
  busy: { tone: 'wait', label: 'Quá nhiều người xem, đang thử lại' },
  denied: { tone: 'bad', label: 'Không được nhận trực tiếp' },
}
const liveBadge = computed(() => LIVE[props.live] ?? LIVE.connecting)
const devices = computed(() => breachedFirst(props.data?.thietBi ?? []))
const empty = computed(() => props.data !== null && !props.data.coSoLieu)

const values = (m: OtMetric) => m.lichSu.map((p) => p.giaTri)
const small = (m: OtMetric) => spark(values(m), 120, 32, [m.toiThieu, m.toiDa])
const big = (m: OtMetric) => spark(values(m), 600, 140, [m.toiThieu, m.toiDa])
const stats = (m: OtMetric) => {
  const v = values(m)
  return v.length ? { lo: Math.min(...v), hi: Math.max(...v) } : null
}
</script>

<template>
  <div class="grid gap-4">
    <p role="status" class="flex flex-wrap items-center gap-2 text-small text-steel">
      <UiBadge :tone="liveBadge.tone">{{ liveBadge.label }}</UiBadge>
      <span>Số đo tự cập nhật ngay khi thiết bị gửi lần mới.</span>
    </p>

    <UiAlert v-if="failed" tone="error">
      <p>Chưa đọc được số đo mới: {{ failed }}</p>
      <template #action><UiButton size="sm" @click="emit('reload')">Thử lại</UiButton></template>
    </UiAlert>

    <UiPanel v-if="empty"><UiEmpty icon="activity" title="Chưa có thiết bị nào gửi số đo" text="Khi một thiết bị bắt đầu gửi, số đo hiện ở đây, không cần tải lại trang." /></UiPanel>

    <div v-else class="grid gap-4 lg:grid-cols-2">
      <UiPanel v-for="d in devices" :key="d.id" :title="d.ten" :description="[d.viTri, d.donVi].filter(Boolean).join(' · ')">
        <p v-if="!d.chiSo.length" class="text-body text-steel">Thiết bị này chưa gửi số liệu.</p>
        <ul v-else class="-mx-4.5 divide-y divide-ash border-t border-ash">
          <li v-for="m in d.chiSo" :key="m.chiSo">
            <button type="button" class="grid w-full cursor-pointer gap-1 px-4.5 py-3 text-left hover:bg-row-hover"
              :aria-expanded="open === `${d.id}/${m.chiSo}`" :aria-controls="`ot-${d.id}-${m.chiSo}`" @click="emit('select', `${d.id}/${m.chiSo}`)">
              <span class="flex items-start justify-between gap-3">
                <span class="min-w-0">
                  <span class="block font-semibold text-charcoal">{{ m.ten }}</span>
                  <span class="block text-small text-steel">Ngưỡng {{ threshold(m) }} · {{ ago(m.luc, now) }}</span>
                </span>
                <span class="shrink-0 text-right font-display text-heading font-bold" :class="m.vuot ? 'text-red-deep' : 'text-charcoal'">{{ withUnit(m.giaTri, m.donVi) }}</span>
              </span>
              <span class="flex items-center gap-3">
                <svg viewBox="0 0 120 32" preserveAspectRatio="none" class="h-8 min-w-0 flex-1" aria-hidden="true">
                  <line v-for="(y, i) in small(m).ys" :key="i" x1="0" x2="120" :y1="y" :y2="y" class="stroke-red" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
                  <path :d="small(m).d" fill="none" class="stroke-blue" stroke-width="1.5" vector-effect="non-scaling-stroke" />
                </svg>
              <UiBadge :tone="stateOf(m, now).tone">{{ stateOf(m, now).label }}</UiBadge>
              </span>
            </button>
            <div v-if="open === `${d.id}/${m.chiSo}`" :id="`ot-${d.id}-${m.chiSo}`" class="grid gap-3 bg-paper-soft px-4.5 py-4">
              <h4 class="font-display text-title font-bold text-charcoal">Lịch sử {{ m.ten.toLowerCase() }} ({{ m.lichSu.length }} lần đo gần nhất)</h4>
              <svg viewBox="0 0 600 140" preserveAspectRatio="none" class="h-36 w-full rounded-md border border-ash bg-canvas" role="img"
                :aria-label="stats(m) ? `${m.ten}: thấp nhất ${withUnit(stats(m)!.lo, m.donVi)}, cao nhất ${withUnit(stats(m)!.hi, m.donVi)}, mức cho phép ${threshold(m)}` : m.ten">
                <line v-for="(y, i) in big(m).ys" :key="i" x1="0" x2="600" :y1="y" :y2="y" class="stroke-red" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
                <path :d="big(m).d" fill="none" class="stroke-blue" stroke-width="2" vector-effect="non-scaling-stroke" />
              </svg>
              <dl v-if="stats(m)" class="grid grid-cols-2 gap-2 text-small sm:grid-cols-4">
                <div><dt class="text-steel">Thấp nhất</dt><dd class="font-semibold text-charcoal">{{ withUnit(stats(m)!.lo, m.donVi) }}</dd></div>
                <div><dt class="text-steel">Cao nhất</dt><dd class="font-semibold text-charcoal">{{ withUnit(stats(m)!.hi, m.donVi) }}</dd></div>
                <div><dt class="text-steel">Ngưỡng</dt><dd class="font-semibold text-charcoal">{{ threshold(m) }} <span class="text-steel">(nét đứt đỏ)</span></dd></div>
                <div><dt class="text-steel">Lần đo cuối</dt><dd class="font-semibold text-charcoal">{{ shortDateTime(m.luc) }}</dd></div>
              </dl>
              <div class="grid gap-1 text-body">
                <p class="font-semibold text-charcoal">{{ T('deNghi') }} khi vượt mức cho phép</p>
                <p v-if="!incidentOf(m.suCo)" class="text-steel">Chưa có lần vượt mức nào mở {{ t('deNghi') }}.</p>
                <p v-else class="flex flex-wrap items-center gap-2">
                  <UiBadge :tone="incidentOf(m.suCo)!.tone">{{ incidentOf(m.suCo)!.label }}</UiBadge>
                  <a v-if="incidentOf(m.suCo)!.href" :href="incidentOf(m.suCo)!.href!" class="min-w-0 font-medium text-blue wrap-anywhere hover:underline">{{ incidentOf(m.suCo)!.title }}</a>
                  <span v-else-if="incidentOf(m.suCo)!.title" class="min-w-0 font-medium wrap-anywhere">{{ incidentOf(m.suCo)!.title }}</span>
                  <span v-else-if="incidentOf(m.suCo)!.detail" class="text-steel wrap-anywhere">{{ incidentOf(m.suCo)!.detail }}</span>
                  <span class="text-small text-steel">mở lúc {{ shortDateTime(m.suCo!.taoLuc) }}</span>
                </p>
              </div>
            </div>
          </li>
        </ul>
      </UiPanel>
    </div>
  </div>
</template>
