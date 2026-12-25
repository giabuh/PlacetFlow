<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How long each step takes, then the paths the requests of one version really took beside its design (GET /api/thay-doi/:key/duong-di).
     Shown on Theo dõi tiến độ. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { PathEdgeBase, ThayDoiDuongDiResponse } from '../../../../server/ekg/types.ts'
import { number } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBarList from '../../ui/UiBarList.vue'
import { asShown, averageTime, pathSummary } from './thay-doi.ts'

const props = defineProps({ paths: { type: Object as PropType<ThayDoiDuongDiResponse>, required: true } })
const pathCols = [
  { key: 'tuTen', label: 'Từ', primary: true },
  { key: 'denTen', label: 'Đến' },
  { key: 'so', label: 'Số lần' },
  { key: 'thietKe', label: 'So với thiết kế' },
]
const hours = computed(() => (props.paths.thoiGian ?? []).filter((s) => s.gioTrungBinh !== null).map((s) => ({ key: s.buoc, label: `${s.ten} (${s.so} lượt)`, segments: [{ label: 'Thời gian trung bình', value: asShown(s.gioTrungBinh!), tone: 'info' }] })))
const waiting = computed(() => (props.paths.thoiGian ?? []).filter((s) => s.dangCho).sort((a, b) => b.choLauNhat! - a.choLauNhat!))
const span = (h: number) => (h < 1 ? 'dưới 1 giờ' : h < 48 ? `${number(h)} giờ` : `${Math.floor(h / 24)} ngày`)
const edgeName = (e: PathEdgeBase) => `${e.tuTen} → ${e.denTen}`
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="paths.limited" tone="wait">Lịch sử quá dài nên chỉ tính một phần.</UiAlert>
    <div v-if="hours.length" id="thoi-gian-buoc">
      <h4 class="text-small font-semibold">Thời gian trung bình ở mỗi bước</h4>
      <p class="mt-1 mb-2 text-small text-steel">Chỉ tính các lượt đã xong, không gồm {{ t('hoSo') }} đang chờ.</p>
      <UiBarList :rows="hours" :format="averageTime" />
    </div>
    <div class="-mb-2"><h4 class="text-small font-semibold">Đường đi thực tế</h4><p class="mt-1 text-small text-steel">Phiên bản {{ paths.phienBan }}: {{ pathSummary(paths) }}</p></div>
    <UiTable v-if="paths.canh.length" :columns="pathCols" :rows="paths.canh" :row-key="edgeName" :page-size="10">
      <template #cell-thietKe="{ row }"><UiBadge :tone="row.thietKe ? 'good' : 'wait'">{{ row.thietKe ? 'Theo thiết kế' : 'Ngoài thiết kế' }}</UiBadge></template>
    </UiTable>
    <div v-if="paths.chuaDi.length">
      <h4 class="text-small font-semibold">Chưa ai đi qua</h4>
      <ul class="mt-1 list-disc pl-5 text-body"><li v-for="e in paths.chuaDi" :key="edgeName(e)" class="wrap-anywhere">{{ edgeName(e) }}</li></ul>
    </div>
    <div v-if="paths.lapLai.length">
      <h4 class="text-small font-semibold">Lặp lại</h4>
      <ul class="mt-1 list-disc pl-5 text-body"><li v-for="s in paths.lapLai" :key="s.buoc" class="wrap-anywhere">{{ s.ten }}: {{ s.soHoSo }} {{ t('hoSo') }} vào bước này từ hai lần</li></ul>
    </div>
    <div v-if="waiting.length" id="dang-cho">
      <h4 class="text-small font-semibold">Đang chờ, lâu nhất trước</h4>
      <ul class="mt-1 list-disc pl-5 text-body"><li v-for="s in waiting" :key="s.buoc" class="wrap-anywhere">{{ s.ten }}: {{ s.dangCho }} {{ t('hoSo') }}, lâu nhất {{ span(s.choLauNhat!) }}</li></ul>
    </div>
  </div>
</template>
