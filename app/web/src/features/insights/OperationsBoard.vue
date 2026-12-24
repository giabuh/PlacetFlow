<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One process as columns (#/van-hanh?quy-trinh=<key>&xem=cot): its steps in order, the open cases standing on each, in the words of its
     application. A count opens the list behind it; a card opens its case when the viewer may read it. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import type { OperationsBoardResponse } from '../../../../server/insights/types.ts'
import type { ThayDoiDuongDiResponse } from '../../../../server/ekg/types.ts'
import type { ApiOptions } from '../../core/api.ts'
import { RELOAD, RUN } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { card } from '../../ui/classes.ts'
import { verdictLabel, toneOf } from '../../ui/status.ts'
import { appOf, listBehind, nounOf, OPEN, type AppRef } from './app-lists.ts'
import { waited } from '../requests/inbox.ts'
import { holderText } from '../../../../server/requests/holder.ts'
import { backHere, WHO_OPENS } from './operations-view.ts'
import DuongDi from '../thay-doi/DuongDi.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ processKey: { type: String, required: true }, apps: Array as PropType<AppRef[]>, leader: Boolean, busy: String, times: Boolean, callApi: { type: Function as PropType<CallApi>, required: true }, paths: Object as PropType<ThayDoiDuongDiResponse | null> })
const run = inject(RUN)!

const board = ref<OperationsBoardResponse | null>(null)
const failed = ref('')
const app = computed(() => appOf(props.apps, props.processKey))
const noun = computed(() => nounOf(app.value))
const followed = computed(() => board.value?.columns?.some((col) => col.cases.some((c) => !c.href)))
const openList = computed(() => listBehind(app.value, OPEN, board.value?.open ?? 0))
const load = () => run('Đang tải…', async () => {
  failed.value = ''
  try { board.value = await props.callApi<OperationsBoardResponse>(`/operations/${encodeURIComponent(props.processKey)}`) } catch (e) { board.value = null; failed.value = (e as Error).message || 'Không tải được dữ liệu' }
})
watch(inject(RELOAD)!, load)

// How long each step takes and the paths taken in the version in use: opened on demand, or by the line of the first page (times).
const paths = ref<ThayDoiDuongDiResponse | null>(props.paths ?? null)
const showPaths = () => run('Đang tải…', async () => { paths.value = await props.callApi<ThayDoiDuongDiResponse>(`/thay-doi/${encodeURIComponent(props.processKey)}/duong-di`) })
onMounted(async () => { await load(); if (props.leader && props.times && !paths.value) await showPaths() })

// Wider than the page: a shade at the right edge says that more steps stand there, until they are scrolled into sight.
const scroller = ref<HTMLElement | null>(null)
const more = ref(false)
const measure = () => { const el = scroller.value; more.value = !!el && el.scrollLeft + el.clientWidth < el.scrollWidth - 1 }
let observer: ResizeObserver | null = null
watch(scroller, (el) => {
  observer?.disconnect()
  observer = el && typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
  if (el) observer?.observe(el)
  measure()
}, { flush: 'post' })
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel v-if="paths" title="Thời gian từng bước" :description="`Tính trên các ${noun} của bản đang dùng, chỉ những lượt đã làm xong. Bên dưới là lối các ${noun} đã đi so với thiết kế.`">
      <template #actions><UiButton variant="quiet" @click="paths = null">Đóng</UiButton></template>
      <DuongDi :paths="paths" />
    </UiPanel>

    <UiAlert v-if="failed" tone="error">
      <p>Chưa tải được các bước: {{ failed }}</p>
      <template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template>
    </UiAlert>
    <div v-else-if="!board" class="flex flex-col gap-4 lg:flex-row lg:items-start" role="status" aria-label="Đang tải">
      <div v-for="n in 3" :key="n" class="flex flex-col gap-3 rounded-card border border-ash bg-paper-soft p-4 lg:w-72 lg:shrink-0">
        <div class="h-4 w-36 rounded-input bg-paper"></div>
        <div class="h-20 p-3.5" :class="card"></div>
        <div class="h-20 p-3.5" :class="card"></div>
      </div>
    </div>

    <template v-else>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-small text-steel">
        <p role="status" class="min-w-0 wrap-anywhere">
          <component :is="openList ? 'a' : 'span'" :id="openList ? 'so-dang-mo' : undefined" :href="openList ?? undefined" :class="openList && 'font-semibold text-blue-deep hover:underline'">{{ board.open }} {{ noun }} đang mở</component>
          <span v-if="board.overdue" class="font-semibold text-red-deep"> · {{ board.overdue }} quá hạn</span>
        </p>
        <UiButton v-if="leader && !paths" id="duong-di" variant="quiet" :disabled="!!busy" @click="showPaths">Thời gian từng bước</UiButton>
      </div>
      <p v-if="followed" class="-mt-2 flex items-start gap-1.5 text-small text-fog"><UiIcon name="lock" class="mt-0.75 size-3.5 shrink-0" /><span class="min-w-0">{{ WHO_OPENS() }}</span></p>
      <UiAlert v-if="board.limited">Chỉ hiện 1.000 {{ noun }} đầu tiên.</UiAlert>
      <div class="relative">
      <div ref="scroller" tabindex="0" role="region" :aria-label="`Các bước của ${board.name}`" class="flex flex-col gap-4 lg:flex-row lg:items-start lg:overflow-x-auto lg:pb-2" @scroll.passive="measure">
        <section v-for="col in board.columns" :id="`buoc-${col.id}`" :key="col.id" :aria-labelledby="`col-${col.id}`"
          class="flex min-w-0 flex-col gap-3 rounded-card border p-4 lg:min-w-60 lg:flex-1"
          :class="col.id === 'auto' ? 'border-ash border-dashed bg-paper' : 'border-ash bg-paper-soft'">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h2 :id="`col-${col.id}`" class="font-display text-body font-bold text-charcoal wrap-anywhere">{{ col.name }}</h2>
              <p v-if="col.kind === 'supplement'" class="text-micro font-medium text-amber">chờ {{ t('nguoiGui') }}</p>
              <p v-else-if="col.id === 'auto'" class="text-micro text-fog">tự động</p>
            </div>
            <a v-if="listBehind(app, col.id, col.cases.length)" :id="`so-buoc-${col.id}`" :href="listBehind(app, col.id, col.cases.length)!" :aria-label="`${col.cases.length} ${noun} ở bước ${col.name}: mở danh sách`" class="shrink-0 rounded-pill hover:underline">
              <UiBadge :tone="col.kind === 'supplement' ? 'wait' : col.id === 'auto' ? 'system' : 'current'">{{ col.cases.length }}</UiBadge>
            </a>
            <UiBadge v-else :tone="col.kind === 'supplement' ? 'wait' : col.id === 'auto' ? 'system' : 'current'">{{ col.cases.length }}</UiBadge>
          </div>
          <p v-if="!col.cases.length" class="py-4 text-center text-small text-fog">Không có {{ noun }}</p>
          <ul v-else class="m-0 flex list-none flex-col gap-2.5 p-0">
            <li v-for="c in col.cases" :key="c.id" class="flex flex-col gap-2 p-3.5 wrap-anywhere" :class="card">
              <component :is="c.href ? 'a' : 'p'" :href="c.href ? backHere(c.href) : undefined" class="text-charcoal" :class="c.href && 'font-semibold hover:text-blue hover:underline'"><UiIcon v-if="!c.href" name="lock" class="mr-1.5 inline size-3.5 text-fog" />{{ c.title || 'Không có tiêu đề' }}</component>
              <p v-if="c.holder" class="text-small text-steel">{{ holderText(c.holder) }}</p>
              <div class="flex flex-wrap items-center justify-between gap-2 text-micro text-fog">
                <span v-if="c.initiator" class="min-w-0 wrap-anywhere">{{ c.initiatorName || c.initiator }}</span>
                <span v-if="c.overdue" class="font-semibold text-red-deep">Quá hạn · {{ waited(c.since) }}</span>
                <span v-else-if="c.since">{{ waited(c.since) }}</span>
              </div>
              <div v-if="c.aiVerdict"><UiBadge :tone="toneOf('verdict', c.aiVerdict)">{{ verdictLabel(c.aiVerdict, c.aiBy) }}</UiBadge></div>
            </li>
          </ul>
        </section>
      </div>
      <div v-if="more" id="con-buoc" class="pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-smoke to-transparent" aria-hidden="true"></div>
      </div>
    </template>
  </div>
</template>
