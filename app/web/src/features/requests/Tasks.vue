<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The work of this person: what waits for them (narrowed by chips and a search, the state in the address), and what they already handled.
     Several cases that passed every check are approved together: first chosen, then named once more in a dialog. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, type PropType } from 'vue'
import type { TaskBatchResponse } from '../../../../server/requests/types.ts'
import type { Notice } from '../../../../server/registers/automation.ts'
import type { SharedList } from '../../core/shared-list.ts'
import DueList from '../registers/DueList.vue'
import type { GoiYViecResponse } from '../../../../server/tro-ly/types.ts'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.ts'
import { askAssistant } from '../tro-ly/ask.ts'
import { sapXep } from '../tro-ly/lam-giup.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { money, dateTime } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { pages } from '../../layout/nav.ts'
import { routeOf } from '../../core/router.ts'
import { RUN, REFRESH, NAVIGATE, ROUTE } from '../../core/run.ts'
import { AI_FILTERS, IMPACT_FILTERS, approveInBatches, batchable, filterQuery, filterTasks, forMe, inboxRows, processCounts, readFilter, waitingCount, type InboxFilter, type InboxFilterInput, type WorkItem } from './inbox.ts'
import { nounOf, useApplications } from './applications.ts'
import { sayDone } from './done.ts'
import { DECISIONS, decidedLine, handledRows, type HandledRow } from './handled.ts'
import { handledNow, toneOf } from '../../ui/status.ts'
import { pageOf } from '../../ui/table.ts'
import ClosedStep from './ClosedStep.vue'
import KeptAnswers from './KeptAnswers.vue'
import TaskRows from './TaskRows.vue'
import ListProblem from '../../layout/ListProblem.vue'
import { decisionLabel } from '../ekg/hop-den.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPager from '../../ui/UiPager.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiTabs from '../../ui/UiTabs.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type GoiYViecHint = { cau: string; nhan: string }

const props = defineProps({ dues: Object as PropType<SharedList<Notice[]>>, // register rows that wait for a group of this person
  tasks: { type: Array as PropType<WorkItem[]>, required: true }, handled: { type: Array as PropType<HandledRow[]>, required: true }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api },
  handledTotal: { type: Number, default: 0 }, // all of them; `handled` holds the pages read so far
  handledMore: Boolean, // there are older ones to read
  handledRest: { type: String as PropType<'' | 'reading' | 'failed'>, default: '' }, // reading all the older ones, for a search
  handledFailed: { type: String, default: '' }, failed: { type: String, default: '' }, // why the list did not load
  loaded: { type: Boolean, default: true } }) // false: the list has not arrived, so nothing may be said about it
// The assistant reads this list as "this page" while it is open.
onMounted(() => datTrang({ loai: 'hop-viec' }))
onBeforeUnmount(() => roiTrang({ loai: 'hop-viec' }))
const emit = defineEmits(['more-handled', 'all-handled'])
const run = inject(RUN)!
const refresh = inject(REFRESH)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!

const tab = computed(() => (route.value.query.xem === 'da-xu-ly' ? 'da-xu-ly' : 'cho'))
const tabs = computed(() => [
  { id: 'cho' as const, label: 'Đang chờ bạn', count: props.loaded ? waitingCount(props.tasks, props.dues?.value) : undefined, href: routeOf('tasks') },
  { id: 'da-xu-ly' as const, label: 'Đã xử lý', count: Math.max(props.handledTotal, props.handled.length), href: routeOf('tasks', {}, { xem: 'da-xu-ly' }) },
])

const filter = computed(() => readFilter(route.value.query))
const query = defineModel('query', { type: String, default: '' })
const apps = useApplications(() => [], () => props.tasks)
// What this person can do. A request they sent waits for somebody else and is found under Đề nghị của tôi: the tab, the chips and the list count the same.
const mine = computed(() => forMe(props.tasks))
const workflows = computed(() => processCounts(mine.value))
const oneProcess = computed(() => workflows.value.length === 1 && workflows.value[0]!.count === mine.value.length)
// The application the list is about: the one filtered on, else the only one with work.
const scope = computed(() => apps.value.get(filter.value.process || (oneProcess.value ? workflows.value[0]!.key : '')))
const noun = computed(() => nounOf(scope.value, t('hoSo')))
const setFilter = (change: InboxFilterInput) => navigate('tasks', {}, filterQuery({ ...filter.value, ...change }))
const reset = () => {
  query.value = ''
  navigate('tasks')
}

// Chips for the few processes with work; of many, a list to choose from. Another list replaces the one before, so one press undoes it.
const CHIPS = 5
const LATE = '#qua'
const processes = computed(() => {
  const key = filter.value.process
  const all = !key || workflows.value.some((p) => p.key === key) ? workflows.value : [...workflows.value, { key, name: apps.value.get(key)?.name ?? key, count: 0 }]
  return filter.value.han ? all : all.map((p) => (p.key === key ? { ...p, count: lit.value } : p))
})
const late = computed(() => mine.value.filter((x) => x.overdue).length)
// The chip that is lit counts what stands below it, narrowed as it is; any other what a press on it would show.
const lit = computed(() => filterTasks(mine.value, filter.value).length)
const many = computed(() => processes.value.length > CHIPS)
const chips = computed(() => [
  { id: '', label: 'Tất cả' },
  ...(late.value || filter.value.han ? [{ id: LATE, label: 'Quá hạn', count: filter.value.han ? lit.value : late.value }] : []),
  ...(many.value || processes.value.length < 2 && !filter.value.process ? [] : processes.value.map((p) => ({ id: p.key, label: p.name, count: p.count }))),
])
const chip = computed({ get: () => (filter.value.han ? LATE : filter.value.process), set: (id) => { navigate('tasks', {}, filterQuery(id === LATE ? { han: 'qua' } : { process: id })) } })
const options = computed(() => [{ value: '', label: `Mọi ${t('quyTrinh')}` }, ...processes.value.map((p) => ({ value: p.key, label: `${p.name} (${p.count})` }))])
// What an old link or another page narrowed the list by, each with a way to let go of it.
const extras = computed(() => {
  const { buoc, ai, muc, process, han } = filter.value, name = (list: [string, string][], id: string) => list.find(([x]) => x === id)?.[1]
  // Beside the late ones no chip of a process is lit, so the process is named here.
  return ([['process', han && process && `${T('quyTrinh')}: ${processes.value.find((p) => p.key === process)?.name ?? process}`], ['buoc', buoc && `Bước: ${mine.value.find((x) => (!process || x.processKey === process) && x.taskDefinitionKey === buoc)?.name || buoc}`], ['ai', ai && `Kiểm tra: ${name(AI_FILTERS, ai)}`], ['muc', muc && `Ảnh hưởng: ${name(IMPACT_FILTERS, muc)}`]] as [keyof InboxFilter, string][]).filter(([, label]) => label)
})
const narrowed = computed(() => Object.values(filter.value).some(Boolean) || !!query.value.trim())

// The assistant's suggested order, while the person keeps it (TheLamGiup.vue); only the view changes.
const shown = computed(() => inboxRows(props.tasks, filter.value, query.value, sapXep.value?.ids))
const SIZE = 20
const at = ref(1)
watch(() => route.value.query.trang, (n) => { at.value = Number(n) || 1 }, { immediate: true })
watch(query, () => { at.value = 1 })
const list = computed(() => (selecting.value ? eligible.value : shown.value))
const page = computed(() => pageOf(list.value, at.value, SIZE))
const goPage = (n: number) => {
  if (selecting.value) { at.value = n; return }
  navigate('tasks', {}, { ...filterQuery(filter.value), trang: n > 1 ? n : undefined })
}

// Approving several. The BFF checks every one again and leaves out what may not go this way.
const eligible = computed(() => shown.value.filter(batchable))
const eligibleNoun = computed(() => (new Set(eligible.value.map((x) => x.processKey)).size === 1 ? nounOf(apps.value.get(eligible.value[0]!.processKey ?? ''), t('hoSo')) : t('hoSo')))
const selecting = ref(false)
const picked = ref<string[]>([])
const asking = ref(false)
const chosen = computed(() => eligible.value.filter((x) => picked.value.includes(x.id)))
const total = computed(() => chosen.value.reduce((sum, x) => sum + (x.amount ?? 0), 0))
function select() {
  selecting.value = true
  at.value = 1
  picked.value = eligible.value.slice(0, SIZE).map((x) => x.id)
}
function stop() {
  selecting.value = asking.value = false
  picked.value = []
  at.value = Number(route.value.query.trang) || 1
}
watch(() => [eligible.value.length, tab.value], ([n, now]) => { if (selecting.value && (!n || now !== 'cho')) stop() })
const nameOf = (x: WorkItem) => x.title || x.name
const NAMED = 5
const approve = () => run('Đang duyệt…', async () => {
  const rows = new Map(chosen.value.map((x) => [x.id, x])), left: { title: string; why: string; href?: string }[] = []
  const leave = (id: string, why: string, closed = false) => left.push({ title: nameOf(rows.get(id)!), why, href: closed ? undefined : routeOf('task', { id }) })
  try {
    const { done } = await approveInBatches([...rows.keys()], async (ids) => {
      const r = await props.callApi<TaskBatchResponse>('/tasks/batch', { method: 'POST', body: { ids, values: { decision: 'duyet' } } })
      for (const x of r.skipped) leave(x.id, x.message, x.closed)
      for (const x of r.unconfirmed ?? []) leave(x.id, 'chưa rõ đã duyệt chưa, bạn mở ra để xem')
      return r
    })
    sayDone({ text: `Đã duyệt ${done} ${eligibleNoun.value}`, detail: left.length ? `Còn ${left.length} chưa duyệt:` : '', left })
  } finally {
    stop()
    await refresh()
  }
})

// What was handled, narrowed by the person's own decision and the same search box. The answer must hold for all of it, so the older pages are read first.
const decision = computed({ get: () => (DECISIONS.includes(route.value.query.chon ?? '') ? route.value.query.chon! : ''), set: (chon) => { navigate('tasks', {}, { xem: 'da-xu-ly', chon }) } })
const decisionChips = [{ id: '', label: 'Tất cả' }, ...DECISIONS.map((id) => ({ id, label: decisionLabel(id) }))]
const handledShown = computed(() => handledRows(props.handled, decision.value, query.value))
const handledNarrowed = computed(() => !!decision.value || !!query.value.trim())
watch(() => tab.value === 'da-xu-ly' && handledNarrowed.value && props.handledMore, (all) => { if (all) emit('all-handled') }, { immediate: true })
// What was found is drawn a part at a time: it may be years of decisions.
const upTo = ref(SIZE)
watch([decision, query], () => { upTo.value = SIZE })
const handledDrawn = computed(() => (handledNarrowed.value ? handledShown.value.slice(0, upTo.value) : handledShown.value))
const allHandled = () => { query.value = ''; decision.value = '' }

// The assistant's hint ("Có 3 hồ sơ duyệt nhanh được, xem?"), read again when the list changes; no hint on any error.
const hasReview = computed(() => mine.value.some((row) => row.mode === 'review' || (!row.mode && row.review !== false && row.taskDefinitionKey !== 'supplement')))
const goiY = ref<GoiYViecHint | null>(null)
const docGoiY = async () => {
  if (!hasReview.value) { goiY.value = null; return }
  try { const r = await props.callApi<GoiYViecResponse>('/tro-ly/goi-y-viec?trang=hop-viec') as Partial<GoiYViecHint> | null; goiY.value = r?.cau ? r as GoiYViecHint : null } catch { goiY.value = null }
}
onMounted(docGoiY)
watch([() => mine.value.length, hasReview], docGoiY)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiTabs id="viec" :model-value="tab" :items="tabs" :label="T('hopViec')" />
    <ClosedStep />
    <KeptAnswers />

    <template v-if="tab === 'cho'">
      <ListProblem v-if="dues?.failed" what="các dòng đến hạn trong sổ dữ liệu" :failed="dues.failed" :stale="dues.loaded" :busy="busy" />
      <DueList v-if="dues && !selecting" id="viec-dues" :title="`Đến hạn trong sổ dữ liệu (${dues.value.length})`" :dues="dues.value" />
      <ListProblem v-if="failed" what="việc đang chờ bạn" :failed="failed" :stale="loaded" :busy="busy" />
      <p v-if="selecting" id="duyet-nhieu-dieu-kien" class="max-w-prose text-small text-steel">Đây là những {{ eligibleNoun }} đã đạt kiểm tra và có ảnh hưởng không lớn. Những {{ eligibleNoun }} khác bạn cần mở ra xem từng cái.</p>
      <div v-else-if="mine.length || narrowed" class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <UiFilterTabs v-if="chips.length > 1" id="loc" v-model="chip" :items="chips" label="Lọc việc" class="max-w-full" />
        <UiSelect v-if="many" id="tasks-process" class="w-full sm:w-72" :aria-label="T('quyTrinh')" :model-value="filter.process" :options="options" @update:model-value="(v) => setFilter({ process: v, buoc: '' })" />
        <label class="flex min-h-10 min-w-0 flex-1 basis-60 items-center gap-2 rounded-input border border-field bg-canvas px-3 focus-frame sm:max-w-md">
          <UiIcon name="search" class="text-steel" />
          <input v-model="query" type="search" :placeholder="`Tìm ${noun}, bước…`" :aria-label="`Tìm theo ${noun}, bước, ${t('quyTrinh')} hoặc ${t('nguoiGui')}`" class="min-w-0 flex-1 bg-transparent text-body caret-blue outline-none placeholder:text-steel pointer-coarse:text-title" />
        </label>
        <UiButton v-for="[id, label] in extras" :id="`bo-loc-${id}`" :key="id" size="sm" icon="x" wrap :aria-label="`Bỏ lọc ${label}`" @click="setFilter({ [id]: '', ...(id === 'process' && { buoc: '' }) })">{{ label }}</UiButton>
        <a v-if="filter.process && scope" id="open-app" :href="routeOf('app', { key: scope.key })" class="text-small font-semibold text-blue-deep underline underline-offset-2">Mở ứng dụng {{ scope.name }}</a>
        <UiButton v-if="eligible.length > 1" id="duyet-nhieu" class="ml-auto" :disabled="!!busy" @click="select">Duyệt nhiều {{ eligibleNoun }}</UiButton>
      </div>
      <div v-if="!selecting && ((hasReview && goiY) || sapXep)" class="flex flex-wrap items-center gap-2">
        <UiButton v-if="hasReview && goiY" id="goi-y-lam-giup" size="sm" icon="sparkles" wrap :disabled="!!busy" @click="askAssistant(goiY.cau, { gui: true })">{{ goiY.nhan }}</UiButton>
        <span v-if="sapXep" class="inline-flex items-center gap-2 text-small text-violet">Đang theo thứ tự trợ lý gợi ý<UiButton id="bo-sap-xep" variant="quiet" @click="sapXep = null">Bỏ sắp xếp</UiButton></span>
      </div>

      <UiPanel v-if="(loaded || !failed) && (mine.length || narrowed || !dues?.value.length)" id="viec-list" flush>
        <div v-if="!loaded" role="status" class="flex flex-col gap-3 p-4.5"><span class="sr-only">Đang tải…</span><div v-for="n in 4" :key="n" class="h-5 rounded-input bg-paper"></div></div>
        <template v-else-if="list.length">
          <div v-if="selecting" class="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ash px-4.5 py-2.5 text-small text-steel">
            <span>{{ eligible.length }} {{ eligibleNoun }}</span>
            <UiButton v-if="chosen.length < eligible.length" id="chon-tat-ca" variant="quiet" @click="picked = eligible.map((x) => x.id)">Chọn tất cả {{ eligible.length }}</UiButton>
            <UiButton v-if="chosen.length" id="bo-chon" variant="quiet" @click="picked = []">Bỏ chọn hết</UiButton>
          </div>
          <TaskRows :rows="page.rows" :one-process="oneProcess || !!filter.process" :picked="selecting ? picked : null" @update:picked="picked = $event ?? []" />
          <UiPager v-if="page.pages > 1" class="border-t border-ash" :model-value="page.page" :pages="page.pages" :note="`${page.from}–${page.to} trong ${page.total} việc`" @update:model-value="goPage" />
        </template>
        <UiEmpty v-else-if="!narrowed" icon="circle-check" :title="handled.length ? 'Bạn đã xử lý hết việc.' : 'Không có việc nào đang chờ bạn.'" text="Khi có việc mới, việc đó sẽ hiện ở đây.">
          <template v-if="handled.length" #action><UiButton id="xem-da-xu-ly" :href="routeOf('tasks', {}, { xem: 'da-xu-ly' })">Xem việc đã xử lý</UiButton></template>
        </UiEmpty>
        <UiEmpty v-else :title="!query.trim() && filter.process && !extras.length ? `Không có ${noun} nào đang chờ bạn.` : 'Không tìm thấy việc phù hợp.'">
          <template #action><UiButton id="bo-loc" @click="reset">Xem tất cả việc</UiButton></template>
        </UiEmpty>
      </UiPanel>

      <UiActionBar v-if="selecting" :label="`Duyệt nhiều ${eligibleNoun}`">
        <template #info><span role="status">Đã chọn {{ chosen.length }}<template v-if="total"> · {{ money(total) }}</template></span></template>
        <UiButton id="thoi-duyet-nhieu" :disabled="!!busy" @click="stop">Hủy</UiButton>
        <UiButton id="duyet-da-chon" variant="primary" :disabled="!!busy || !chosen.length" @click="asking = true">Duyệt {{ chosen.length }} {{ eligibleNoun }}</UiButton>
      </UiActionBar>
      <UiDialog :open="asking" :title="`Duyệt ${chosen.length} ${eligibleNoun}?`" :confirm-label="`Duyệt ${chosen.length} ${eligibleNoun}`" cancel-label="Xem lại" :busy="!!busy" @close="asking = false" @confirm="approve">
        <ul class="flex list-disc flex-col gap-1 pl-5">
          <li v-for="x in chosen.slice(0, NAMED)" :key="x.id" class="wrap-anywhere">{{ nameOf(x) }}<template v-if="x.amount"> · {{ money(x.amount) }}</template></li>
          <li v-if="chosen.length > NAMED">và {{ chosen.length - NAMED }} {{ eligibleNoun }} khác</li>
        </ul>
        <p v-if="total" class="font-semibold">Tổng: {{ money(total) }}</p>
        <p class="text-small text-steel">Quyết định được ghi lại và không rút lại được.</p>
      </UiDialog>
    </template>

    <template v-else>
      <ListProblem v-if="handledFailed" :what="`${t('hoSo')} bạn đã xử lý`" :failed="handledFailed" :stale="!!handled.length" :busy="busy" />
      <div v-if="handled.length" class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <UiFilterTabs id="chon" v-model="decision" :items="decisionChips" label="Lọc theo quyết định của bạn" class="max-w-full" />
        <label class="flex min-h-10 min-w-0 flex-1 basis-60 items-center gap-2 rounded-input border border-field bg-canvas px-3 focus-frame sm:max-w-md">
          <UiIcon name="search" class="text-steel" />
          <input id="tim-da-xu-ly" v-model="query" type="search" :placeholder="`Tìm tên ${t('hoSo')}, ${t('nguoiGui')}…`" :aria-label="`Tìm trong những ${t('hoSo')} bạn đã xử lý, theo tên, ${t('quyTrinh')} hoặc ${t('nguoiGui')}`" class="min-w-0 flex-1 bg-transparent text-body caret-blue outline-none placeholder:text-steel pointer-coarse:text-title" />
        </label>
      </div>
      <UiPanel v-if="handled.length || !handledFailed" id="da-xu-ly" flush>
        <ul v-if="handledShown.length" class="divide-y divide-ash">
          <UiRow v-for="h in handledDrawn" :key="h.processInstanceId" :title="h.title || h.process || ''" :href="h.href ? `${h.href}?ve=tasks` : undefined"
            :meta="[h.initiatorName, h.amount && money(h.amount), decidedLine(h), dateTime(h.decidedAt), h.process !== h.title && h.process].filter(Boolean).join(' · ')">
            <template #status><UiBadge :tone="toneOf('handled', h)">{{ handledNow(h) }}</UiBadge></template>
            <p v-if="h.escalation" class="mt-0.5 text-small text-steel">Tự động chuyển cấp: {{ h.escalation }}</p>
            <p v-if="h.issueError" class="mt-0.5 text-small text-red-deep">{{ h.issueError }}</p>
          </UiRow>
        </ul>
        <UiEmpty v-else-if="handled.length && !handledMore" :title="`Không tìm thấy ${t('hoSo')} phù hợp.`"><template #action><UiButton id="xem-het-da-xu-ly" @click="allHandled">Xem tất cả</UiButton></template></UiEmpty>
        <UiEmpty v-else-if="!handled.length" :title="busy ? 'Đang tải…' : `Bạn chưa duyệt hay từ chối ${t('deNghi')} nào.`" :text="busy ? undefined : `Thẻ này giữ những ${t('hoSo')} bạn đã quyết định. Phần bổ sung bạn đã gửi nằm ở ${pages().mine.title}, dòng bạn đã kiểm tra nằm ở ${pages().registers.title}.`">
          <template v-if="!busy" #action><UiButton id="ve-de-nghi" :href="routeOf('mine')">Mở {{ pages().mine.title }}</UiButton></template>
        </UiEmpty>
        <div v-if="handledDrawn.length < handledShown.length" class="border-t border-ash px-4.5 py-3"><UiButton id="tim-them" size="sm" @click="upTo += SIZE">Xem thêm {{ Math.min(SIZE, handledShown.length - upTo) }} trong {{ handledShown.length }} {{ t('hoSo') }}</UiButton></div>
        <p v-if="handledNarrowed && handledMore" role="status" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ash px-4.5 py-3 text-small text-steel">
          <template v-if="handledRest === 'failed'">Chưa tìm được trong những {{ t('hoSo') }} cũ hơn.<UiButton id="tim-lai" size="sm" @click="emit('all-handled')">Thử lại</UiButton></template>
          <template v-else>Đang tìm trong những {{ t('hoSo') }} cũ hơn…</template>
        </p>
        <div v-else-if="handledMore" class="border-t border-ash px-4.5 py-3"><UiButton id="handled-more" size="sm" :disabled="!!busy" @click="emit('more-handled')">Xem thêm {{ t('hoSo') }} cũ hơn</UiButton></div>
      </UiPanel>
    </template>
  </div>
</template>
