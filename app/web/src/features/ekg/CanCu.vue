<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tờ căn cứ: the regulation clauses sealed with a decision record, and the printed header (heading, QR) of the one-page sheet.
     The clauses are the ones the process enforces, never "the DMN row that fired" (the app keeps no match history). -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { HopDenDetailResponse } from '../../../../server/ekg/types.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import { T, t } from '../../core/terms.ts'
import { canCuView } from './hop-den.ts'

type CanCuRecord = { body?: HopDenDetailResponse['body'] | null; qr?: string | null }

const props = defineProps({ record: { type: Object as PropType<CanCuRecord>, required: true } })
const view = computed(() => canCuView(props.record.body))
const print = () => window.print()
const EMPTY: Record<string, string> = {
  trong: `Lúc quyết định, ${t('quyTrinh')} này chưa có Điều khoản quy chế nào được xác nhận liên kết.`,
  cu: `${T('hoSo')} này được niêm phong trước khi có mục căn cứ quy chế.`,
  loi: 'Không đọc được quy chế lúc quyết định.',
}
</script>

<template>
  <!-- print:order-first relies on HopDen's flex-col parent. -->
  <div class="hidden print:order-first print:flex print:items-center print:justify-between print:gap-4">
    <div>
      <h2 class="font-display text-page font-extrabold">Tờ căn cứ quyết định</h2>
      <p v-if="record.qr" class="text-small">Quét để mở {{ t('hoSo') }} này trong hệ thống (cần đăng nhập).</p>
    </div>
    <img v-if="record.qr" :src="record.qr" :alt="`Mã QR mở ${t('hoSo')} này`" class="size-24 shrink-0 print:size-20" />
  </div>

  <UiPanel title="Căn cứ quy chế" :description="`Các Điều khoản mà ${t('quyTrinh')} này thực thi lúc quyết định, đã niêm phong cùng ${t('hoSo')}.`">
    <template #actions><UiButton class="print:hidden" @click="print">In tờ căn cứ</UiButton></template>
    <p v-if="view.state !== 'ok'" class="text-fog">{{ EMPTY[view.state] }}</p>
    <ul v-else class="flex flex-col gap-3 print:gap-1.5">
      <li v-for="c in view.clauses" :key="`${c.ma}-${c.ref}`" class="rounded-button border border-ash px-3 py-2 print:break-inside-avoid print:py-0.5 print:px-2 print:text-micro">
        <p class="font-medium">{{ c.ten }} · phiên bản {{ c.phienBan }} · {{ c.ref }}<template v-if="c.tieuDe"> · {{ c.tieuDe }}</template></p>
        <p class="mt-1 whitespace-pre-line wrap-anywhere">{{ c.noiDung }}</p>
        <ul v-if="c.mucTieu?.length" class="mt-1.5 flex flex-col gap-1 print:mt-0.5 print:gap-0">
          <li v-for="m in c.mucTieu" :key="`${m.loai}-${m.dich}`" class="flex flex-wrap items-center gap-2">
            <span>{{ m.nhan }}</span>
            <UiBadge v-if="m.buocNay" tone="current">Bước này</UiBadge>
            <UiBadge v-if="m.tinhTrang === 'xem-lai'" tone="wait">Cần xem lại</UiBadge>
          </li>
        </ul>
      </li>
    </ul>
  </UiPanel>
</template>
