<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Requests the signed-in user started: the title opens the request, and a button is there only when there is something to do. The filter
     and the page live in the address, so coming back finds the same list. -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { RequestListItem, RequestTimelineResponse } from '../../../../server/requests/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE, ROUTE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { t, T } from '../../core/terms.ts'
import { nounOf, startHref, useApplications } from './applications.ts'
import { waited } from './inbox.ts'
import { unfinished } from './start.ts'
import { toneOf, requestStatus } from '../../ui/status.ts'
import { money, shortDateTime } from '../../core/format.ts'
import { processTitle, type NavProcess } from '../../layout/nav.ts'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import ListProblem from '../../layout/ListProblem.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ requests: { type: Array as PropType<RequestListItem[]>, required: true }, busy: String,
  processes: { type: Array as PropType<(NavProcess & { key: string; congKhai?: string | null; document?: string | null })[]>, default: () => [] }, // what the person may send
  more: Boolean, // there may be older ones than these
  failed: { type: String, default: '' }, // why the list did not load
  loaded: { type: Boolean, default: true }, // false: the list has not arrived, so nothing may be said about it
  callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ more: [] }>()
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const apps = useApplications()
const go = (query: Record<string, string | number | undefined>) => navigate('mine', {}, { ...route.value.query, ...query })
// Offered once there is an application to tell from the rest.
const chosen = computed(() => route.value.query['quy-trinh'] ?? '')
const keyOf = (r: RequestListItem) => r.process_key ?? ''
const mine = computed(() => (chosen.value ? props.requests.filter((r) => r.process_key === chosen.value) : props.requests))
const options = computed(() => {
  const names = new Map(props.requests.map((r) => [keyOf(r), apps.value.get(keyOf(r))?.name ?? r.process ?? keyOf(r)]))
  if (!chosen.value && (names.size < 2 || ![...names.keys()].some((key) => apps.value.has(key)))) return []
  if (chosen.value && !names.has(chosen.value)) names.set(chosen.value, apps.value.get(chosen.value)?.name ?? 'Đã chọn')
  const count = (key: string) => props.requests.filter((r) => r.process_key === key).length
  return [{ value: '', label: `Mọi loại ${t('deNghi')} (${props.requests.length})` }, ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'vi')).map(([value, name]) => ({ value, label: `${name} (${count(value)})` }))]
})
const noun = computed(() => nounOf(apps.value.get(chosen.value), t('deNghi')))
const trackHref = (r: RequestListItem) => routeOf('track', { id: r.process_instance_id })
// What its paper is called, as the form promised it.
const paperKind = (r: RequestListItem) => props.processes.find((p) => p.key === r.process_key)?.document || t('vanBan')
// The application's own page of the case, when the viewer may open it.
const caseHref = (r: RequestListItem) => (apps.value.get(keyOf(r))?.open ? routeOf('appCase', { key: r.process_key, id: r.process_instance_id }, { ve: 'mine' }) : trackHref(r))

const isSupplement = (r: RequestListItem) => r.guidance?.nextAction === 'supplement'
type Tab = 'all' | 'running' | 'approved' | 'refused' | 'other' | 'done'
const LOC: Partial<Record<Tab, string>> = { running: 'dang-xu-ly', approved: 'da-duyet', refused: 'tu-choi', other: 'khac', done: 'da-xong' }
const tab = computed<Tab>({ get: () => (Object.keys(LOC) as Tab[]).find((id) => LOC[id] === route.value.query.loc) ?? 'all', set: (id) => go({ loc: LOC[id], trang: undefined }) })
// How it ended: what was withdrawn, cancelled or revoked is neither approved nor refused.
const endOf = (r: RequestListItem): Tab => (!r.done ? 'running' : ['Đã duyệt', 'Hoàn thành'].includes(r.status) ? 'approved' : r.status === 'Từ chối' ? 'refused' : 'other')
const isIn = (r: RequestListItem, id: Tab) => id === 'all' || (id === 'done' ? r.done : endOf(r) === id)
const page = computed({ get: () => Number(route.value.query.trang) || 1, set: (n) => go({ trang: n > 1 ? n : undefined }) })
const LABEL: Record<Tab, string> = { all: 'Tất cả', running: 'Đang xử lý', approved: 'Đã duyệt', refused: 'Từ chối', other: 'Đã rút, đã hủy', done: 'Đã xong' }
// "Đã rút, đã hủy" only when there is one, "Đã xong" only for an address kept from before.
const tabs = computed(() => (Object.keys(LABEL) as Tab[]).map((id) => ({ id, label: id === 'other' && mine.value.some((r) => r.status === 'Đã thu hồi') ? 'Đã rút, đã hủy, đã thu hồi' : LABEL[id], count: mine.value.filter((r) => isIn(r, id)).length }))
  .filter((x) => !['other', 'done'].includes(x.id) || x.id === tab.value || (x.id === 'other' && x.count)))
const NONE: Record<Tab, string> = { all: '', running: 'đang xử lý', approved: 'được duyệt', refused: 'bị từ chối', other: 'đã rút, đã hủy hoặc đã thu hồi', done: 'đã xong' }
// What waits for the sender comes first, then what waits too long for somebody else.
const rank = (r: RequestListItem) => (isSupplement(r) ? 2 : r.overdue ? 1 : 0)
const rows = computed(() => mine.value.filter((r) => isIn(r, tab.value)).sort((a, b) => rank(b) - rank(a)))
// How long somebody else has had it; the page of the request says whom to ask.
const waits = (r: RequestListItem) => (r.waitingSince && !isSupplement(r) ? waited(r.waitingSince).toLocaleLowerCase('vi') : '')
// One sentence, only when the state does not say it all: what somebody wrote, or what went wrong.
const LEAD: Record<string, string> = { 'Từ chối': 'Lý do' }
const note = (r: RequestListItem): string => r.guidance?.problem || r.guidance?.holder?.instead ? r.guidance.summary : r.comment ? `${isSupplement(r) ? 'Cần bổ sung' : LEAD[r.status] ?? 'Ý kiến'}: ${r.comment}` : ''

const half = computed(() => unfinished().flatMap((key) => { const p = props.processes.find((x) => x.key === key); return p ? [{ key, name: processTitle(p), href: startHref(p, !!apps.value.get(key)?.open) }] : [] }))

const { blocked, open } = useOpenFile()
const opening = ref('')
const paper = ref<{ id: string; problem: string } | null>(null)
// A paper issued again replaces the first: the request itself names the one that counts.
async function openPaper(id: string) {
  opening.value = id
  paper.value = null
  try {
    await open(id, 'van-ban.pdf', async () => props.callApi<Blob>(`/documents/${(await props.callApi<RequestTimelineResponse>(`/requests/${encodeURIComponent(id)}/timeline`)).documentId}/pdf`))
  } catch (e) {
    paper.value = { id, problem: (e as Error)?.message || 'Lỗi không rõ' }
  } finally { opening.value = '' }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <ListProblem v-if="failed" :what="`${t('deNghi')} của bạn`" :failed="failed" :stale="loaded" :busy="busy" />
    <UiAlert v-for="d in half" :key="d.key">
      Bạn đang điền dở: <span class="font-semibold">{{ d.name }}</span>
      <template #action><UiButton :id="`draft-${d.key}`" size="sm" :href="d.href">Tiếp tục<span class="sr-only"> {{ d.name }}</span></UiButton></template>
    </UiAlert>
    <UiPanel v-if="!loaded && !failed" flush>
      <div role="status"><span class="sr-only">Đang tải…</span>
        <div v-for="n in 4" :key="n" class="flex flex-col gap-2 border-b border-ash px-4.5 py-4 last:border-0"><div class="h-5 w-1/2 rounded-input bg-paper"></div><div class="h-4 w-1/3 rounded-input bg-paper"></div></div>
      </div>
    </UiPanel>
    <UiPanel v-else-if="loaded && !requests.length">
      <UiEmpty icon="file-text" :title="`Bạn chưa gửi ${noun} nào.`" :text="`Trang này chỉ có ${noun} bạn gửi. Việc người khác gửi tới bạn ở ${T('hopViec')}.`">
        <template #action><UiButton v-if="processes.length" id="create-first" variant="primary" icon="plus" :href="routeOf('catalog')">Tạo {{ t('deNghi') }}</UiButton><UiButton id="to-tasks" :href="routeOf('tasks')">Mở {{ T('hopViec') }}</UiButton></template>
      </UiEmpty>
    </UiPanel>
    <UiPanel v-else-if="loaded" flush>
      <UiTable v-model:page="page" :columns="[]" :rows="rows" row-key="process_instance_id" :search="(r) => [r.title, r.process, r.status, requestStatus(r), r.amount && money(r.amount)]" search-label="Tìm theo tên, trạng thái…"
        :empty="tab === 'all' ? `Bạn chưa gửi ${noun} nào.` : `Không có ${noun} nào ${NONE[tab]}.`">
        <template #toolbar>
          <UiSelect v-if="options.length" id="mine-app" class="w-full sm:w-64" aria-label="Lọc theo ứng dụng" :model-value="chosen" :options="options" @update:model-value="(v: string) => go({ 'quy-trinh': v, trang: undefined })" />
          <UiFilterTabs id="mine" v-model="tab" :label="`Lọc ${t('deNghi')}`" :items="tabs" />
        </template>
        <template #list="{ rows: shown }">
          <ul class="divide-y divide-ash">
            <UiRow v-for="r in shown" :key="r.process_instance_id">
              <template #title><a :id="`case-${r.process_instance_id}`" :href="caseHref(r)" class="min-w-0 py-0.5 font-semibold text-charcoal wrap-anywhere hover:text-blue hover:underline">{{ r.title || r.process }}</a></template>
              <template #status><UiBadge :tone="toneOf('request', r)">{{ requestStatus(r) }}</UiBadge></template>
              <template #meta><template v-if="r.process && r.process !== r.title">{{ r.process }} · </template><template v-if="r.amount">{{ money(r.amount) }} · </template>gửi <time class="tabular-nums" :datetime="r.created_at">{{ shortDateTime(r.created_at) }}</time><template v-if="waits(r)"> · <span :id="`waits-${r.process_instance_id}`" :class="r.overdue && 'font-semibold text-amber'">{{ waits(r) }}{{ r.overdue ? ', chậm hơn thường lệ' : '' }}</span></template></template>
              <p v-if="note(r)" class="mt-1 line-clamp-2 max-w-prose text-body text-charcoal wrap-anywhere">{{ note(r) }}</p>
              <p v-if="r.escalation && !r.guidance?.holder?.instead" class="mt-1 text-small text-amber">Tự động chuyển cấp: {{ r.escalation }}</p>
              <UiAlert v-if="paper?.id === r.process_instance_id" tone="error" class="mt-2">Chưa mở được {{ t('vanBan') }}: {{ paper.problem }}</UiAlert>
              <BlockedTab v-if="blocked?.id === r.process_instance_id" :url="blocked.url" />
              <template v-if="isSupplement(r) || r.guidance?.nextAction === 'documents'" #action>
                <UiButton v-if="isSupplement(r)" :id="`supplement-${r.process_instance_id}`" variant="primary" size="sm" :href="trackHref(r)">Bổ sung<span class="sr-only"> {{ r.title }}</span></UiButton>
                <UiButton v-else :id="`paper-${r.process_instance_id}`" size="sm" :disabled="!!opening" :loading="opening === r.process_instance_id" @click="openPaper(r.process_instance_id)">Xem {{ paperKind(r) }}<span class="sr-only"> {{ r.title }}</span></UiButton>
              </template>
            </UiRow>
          </ul>
        </template>
      </UiTable>
      <div v-if="more" class="flex flex-wrap items-center justify-between gap-3 border-t border-ash px-4.5 py-3">
        <p class="text-small text-steel">Đang hiện {{ requests.length }} {{ t('deNghi') }} gần nhất.</p>
        <UiButton id="mine-more" size="sm" :disabled="!!busy" @click="emit('more')">Xem cũ hơn</UiButton>
      </div>
    </UiPanel>
  </div>
</template>
