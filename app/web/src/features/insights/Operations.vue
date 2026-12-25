<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Theo dõi tiến độ" (#/van-hanh): what is stuck, and with whom. One list over every process the viewer watches, the longest wait first
     (GET /api/progress); the figures above it are its filters. One process can also be seen as columns (OperationsBoard.vue). -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, reactive, ref, watch, type PropType } from 'vue'
import type { ProgressResponse, ProgressRow } from '../../../../server/insights/types.ts'
import type { ThayDoiDuongDiResponse, UsuallySlow } from '../../../../server/ekg/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { dateTime, number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import type { NhacFeedback } from '../ekg/nhac.ts'
import NhacDialog, { type NhacItem } from '../ekg/NhacDialog.vue'
import { waited, waitedFor } from '../requests/inbox.ts'
import { asShown, averageTime } from '../thay-doi/thay-doi.ts'
import { appOf, nounOf, type AppRef } from './app-lists.ts'
import OperationsBoard from './OperationsBoard.vue'
import { WHO_OPENS, hrefOf, progressPath, readView, standing, viewQuery, type ProgressFilter, type ProgressView } from './operations-view.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiPager from '../../ui/UiPager.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'

// leader: leaders and process admins also see how long each step takes, beside the columns. paths: a loaded answer to show first (the tests feed it).
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ apps: Array as PropType<AppRef[]>, callApi: { type: Function as PropType<CallApi>, default: api }, busy: String, leader: Boolean, paths: Object as PropType<ThayDoiDuongDiResponse | null> })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!

const view = computed(() => readView(route.value.query))
const found = ref<ProgressResponse | null>(null)
const failed = ref('')
// Following one process only, that process is the one looked at.
const only = computed(() => (found.value?.processes.length === 1 ? found.value.processes[0]!.key : ''))
const chosen = computed(() => view.value.process || only.value)
const columns = computed(() => route.value.query.xem === 'cot' && !!chosen.value)
const noun = computed(() => nounOf(appOf(props.apps, chosen.value)))
const nothingWatched = computed(() => !!found.value && !found.value.processes.length)

let asked = 0
const load = () => run('Đang tải…', async () => {
  const mine = ++asked
  try {
    const answer = await props.callApi<ProgressResponse>(progressPath(view.value))
    if (mine !== asked) return
    found.value = answer
    failed.value = ''
  } catch (e) {
    if (mine !== asked) return
    found.value = null
    failed.value = (e as ApiError).message || 'Không tải được dữ liệu'
  }
})
// Where a process is usually slow, for those who may open the times behind it. The list does not wait for it, and stands without it.
const usual = ref<UsuallySlow[]>([])
const loadUsual = async () => { if (props.leader) usual.value = await props.callApi<UsuallySlow[]>('/progress/thuong-cham').catch(() => []) }
onMounted(() => { load(); loadUsual() })
watch(inject(RELOAD)!, () => { load(); loadUsual() })
watch(() => progressPath(view.value), load)

const go = (change: Partial<ProgressView>, more = {}) => navigate('operations', {}, { ...viewQuery({ ...view.value, page: 1, ...change }), ...more })
const chips = computed(() => {
  const n = found.value?.counts
  return [{ id: '' as const, label: 'Đang xử lý', count: n?.open }, { id: 'qua-han' as const, label: 'Quá hạn', count: n?.overdue }, { id: 'nguoi-gui' as const, label: `Chờ ${t('nguoiGui')}`, count: n?.sender }] satisfies { id: ProgressFilter; label: string; count?: number }[]
})
const chip = computed({ get: () => view.value.only, set: (id: ProgressFilter) => go({ only: id }) })
const options = computed(() => [{ value: '', label: `Mọi ${t('quyTrinh')}` }, ...(found.value?.processes ?? []).map((p) => ({ value: p.key, label: p.name || p.key }))])
const pages = computed(() => (found.value ? Math.max(1, Math.ceil(found.value.total / found.value.size)) : 1))
const note = computed(() => { const f = found.value!, from = (f.page - 1) * f.size; return `${from + 1}–${from + f.rows.length} trong ${f.total} ${noun.value}` })

const facts = (r: ProgressRow) => [!chosen.value && r.process, (r.initiatorName || r.initiator) && `${r.initiatorName || r.initiator} gửi`].filter(Boolean).join(' · ')
// Where each process is slow now: the three longest waits, the others on request. The list below follows the same choice of process.
const SLOW = 3
const allSlow = ref(false)
const slowest = computed(() => (found.value?.slowest ?? []).filter((s) => !chosen.value || s.key === chosen.value))

// Of finished runs only. Under a minute nothing is slow, and two steps that read the same are not one slower than the other.
const usually = computed(() => usual.value.find((s) => (!chosen.value || s.key === chosen.value) && asShown(s.hours) > 0 && (s.next === null || asShown(s.next) < asShown(s.hours))))

const EMPTY: Record<ProgressFilter, () => string> = { '': () => `Không có ${noun.value} nào đang xử lý.`, 'qua-han': () => `Không có ${noun.value} nào quá hạn.`, 'nguoi-gui': () => `Không có ${noun.value} nào chờ ${t('nguoiGui')}.` }

// A reminder goes to whoever holds the step, for all its late cases at once: the row that was pressed says what was done, the others of the step only that it was.
const reminding = ref<(NhacItem & { row: string }) | null>(null)
const reminded = reactive<Record<string, NhacFeedback & { row: string }>>({})
const remind = (r: ProgressRow) => { reminding.value = { key: r.remind!, row: r.id, step: r.step!, process: r.process } }
async function onReminded(said: NhacFeedback) {
  const { key, row } = reminding.value!
  reminded[key] = { ...said, row }
  reminding.value = null
  // The button that opened the dialog is gone.
  await nextTick()
  globalThis.document?.getElementById?.(`da-nhac-${row}`)?.focus()
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="failed" tone="error">
      <p>Chưa tải được tiến độ: {{ failed }}</p>
      <template #action><UiButton v-if="view.process" size="sm" @click="navigate('operations')">Xem mọi {{ t('quyTrinh') }}</UiButton><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template>
    </UiAlert>

    <UiPanel v-else-if="nothingWatched" flush>
      <UiEmpty :title="`Bạn chưa theo dõi ${t('quyTrinh')} nào.`" :text="`Trang này cho ${t('nguoiDuyet')} và người quản lý thấy ${t('hoSo')} đang ở bước nào, ai đang giữ.`">
        <template #action><UiButton :href="routeOf('tasks')">Mở việc đang chờ bạn</UiButton></template>
      </UiEmpty>
    </UiPanel>

    <template v-else>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <UiFilterTabs v-if="!columns" id="loc" v-model="chip" :items="chips" label="Lọc theo tình trạng" class="max-w-full" />
        <UiButton v-if="view.step && !columns" id="bo-buoc" size="sm" icon="x" wrap :aria-label="`Bỏ lọc bước ${found?.step ?? view.step}`" @click="go({ step: '' })">Bước: {{ found?.step ?? view.step }}</UiButton>
        <div class="ml-auto flex flex-wrap items-center gap-3 max-sm:w-full">
          <UiSelect v-if="(found?.processes.length ?? 0) > 1" id="operations-process" class="w-full sm:w-72" :aria-label="T('quyTrinh')" :model-value="view.process" :options="options" @update:model-value="(v) => go({ process: v, step: '' }, columns && v ? { xem: 'cot' } : {})" />
          <UiButton v-if="columns" id="xem-danh-sach" icon="list" @click="go({})">Xem dạng danh sách</UiButton>
          <UiButton v-else-if="chosen" id="xem-cot" icon="columns-3" @click="go({ process: chosen }, { xem: 'cot' })">Xem dạng cột</UiButton>
        </div>
      </div>

      <UiPanel v-if="!columns && !view.step && slowest.length" id="cham-nhat" title="Chậm nhất hiện giờ" :description="`Bước đang để ${t('hoSo')} chờ quá 3 ngày, lâu nhất trong mỗi ${t('quyTrinh')}.`" flush>
        <ul class="divide-y divide-ash">
          <UiRow v-for="s in allSlow ? slowest : slowest.slice(0, SLOW)" :id="`cham-${s.key}`" :key="s.key" :title="s.process" :href="routeOf('operations', {}, viewQuery({ process: s.key, step: s.step }))">
            <p class="mt-0.5 text-body text-charcoal wrap-anywhere">{{ s.name }}: {{ number(s.waiting) }} đang chờ, lâu nhất {{ waitedFor(s.since) }}</p>
          </UiRow>
        </ul>
        <div v-if="slowest.length > SLOW" class="border-t border-ash px-4.5 py-1"><UiButton id="cham-nhat-them" variant="quiet" :aria-expanded="allSlow" @click="allSlow = !allSlow">{{ allSlow ? 'Thu gọn' : `Xem thêm ${slowest.length - SLOW} ${t('quyTrinh')}` }}</UiButton></div>
      </UiPanel>

      <OperationsBoard v-if="columns" :key="chosen" :times="route.query.mo === 'thoi-gian'" :process-key="chosen" :apps="apps" :leader="leader" :busy="busy" :call-api="callApi" :paths="paths" />
      <UiPanel v-else id="tien-do" flush>
        <div v-if="!found" role="status" class="flex flex-col gap-3 p-4.5"><span class="sr-only">Đang tải…</span><div v-for="n in 4" :key="n" class="h-5 rounded-input bg-paper"></div></div>
        <template v-else-if="found.rows.length">
          <p v-if="found.limited" class="border-b border-ash px-4.5 py-2.5 text-small text-steel">Một {{ t('quyTrinh') }} có quá 1.000 {{ t('hoSo') }} đang xử lý, danh sách này chưa đủ.</p>
          <p v-if="found.rows.some((r) => !hrefOf(r))" class="border-b border-ash px-4.5 py-2.5 text-small text-steel">{{ WHO_OPENS() }}</p>
          <ul class="divide-y divide-ash">
            <UiRow v-for="r in found.rows" :id="`tien-do-${r.id}`" :key="r.id" :title="r.title || r.process" :href="hrefOf(r)" :locked="!hrefOf(r)" :meta="facts(r)">
              <p class="mt-0.5 text-small text-steel wrap-anywhere">{{ standing(r) }}</p>
              <p v-if="r.remind && reminded[r.remind]?.row === r.id" :id="`da-nhac-${r.id}`" role="status" tabindex="-1" class="mt-1 text-small font-semibold wrap-anywhere focus:outline-none" :class="reminded[r.remind]!.tone === 'ok' ? 'text-green' : 'text-steel'">{{ reminded[r.remind]!.text }}</p>
              <template #action>
                <span v-if="r.remind && reminded[r.remind] && reminded[r.remind]!.row !== r.id" class="text-small text-steel">Đã nhắc</span>
                <UiButton v-else-if="r.remind && !reminded[r.remind]" :id="`nhac-${r.id}`" size="sm" :disabled="!!busy" @click="remind(r)">Nhắc<span class="sr-only"> người đang giữ “{{ r.title || r.process }}”</span></UiButton>
                <UiButton v-else-if="r.taskId" size="sm" :href="hrefOf(r)">Xử lý<span class="sr-only"> “{{ r.title || r.process }}”</span></UiButton>
                <time v-if="r.since" :datetime="r.since" :title="`Đến bước này lúc ${dateTime(r.since)}`" class="text-small tabular-nums sm:w-24 sm:text-right" :class="r.overdue ? 'font-semibold text-red-deep' : 'text-fog'"><span v-if="r.overdue" class="sm:block">Quá hạn<span class="sm:hidden"> · </span></span>{{ waited(r.since) }}</time>
              </template>
            </UiRow>
          </ul>
          <UiPager v-if="pages > 1" class="border-t border-ash" :model-value="found.page" :pages="pages" :note="note" :disabled="!!busy" @update:model-value="(n) => go({ page: n })" />
        </template>
        <UiEmpty v-else :icon="view.only ? undefined : 'circle-check'" :title="EMPTY[view.only]()">
          <template v-if="view.only || view.step || view.process" #action><UiButton id="bo-loc" @click="navigate('operations')">Xem tất cả</UiButton></template>
        </UiEmpty>
      </UiPanel>

      <p v-if="!columns && !view.step && usually" id="thuong-cham" class="text-body text-charcoal wrap-anywhere">
        Tính riêng các lượt đã xong, bước thường lâu nhất là <b class="font-semibold">{{ usually.name }}</b><template v-if="!chosen"> của {{ usually.process }}</template>: trung bình {{ averageTime(usually.hours) }}, {{ number(usually.done) }} lượt. {{ T('hoSo') }} đang chờ không nằm trong số này.
        <a :href="routeOf('operations', {}, { ...viewQuery({ process: usually.key }), xem: 'cot', mo: 'thoi-gian' })" class="font-semibold text-blue-deep underline underline-offset-2">Xem thời gian từng bước</a>
      </p>
    </template>

    <NhacDialog :item="reminding" :call-api="callApi" @close="reminding = null" @done="onReminded" />
  </div>
</template>
