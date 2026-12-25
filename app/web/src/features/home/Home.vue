<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Trang chính (#/): what needs this person, what they sent last, their applications; on a first visit what they can send. The greeting
     and "Tạo đề nghị" are in the page header (App.vue). A list that did not load says so in its own place. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { SharedList } from '../../core/shared-list.ts'
import type { ToldCase, WorkspaceSummary } from '../../../../server/workspaces/types.ts'
import type { ProcessCatalogItem, RequestListItem } from '../../../../server/requests/types.ts'
import type { Notice } from '../../../../server/registers/automation.ts'
import { daysLate } from '../../../../server/registers/inspection-list.ts'
import { today } from '../../../../server/workflow/day.ts'
import DueRow from '../registers/DueRow.vue'
import { money, shortDateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { config, t, T } from '../../core/terms.ts'
import { initials, pages, processTitle, shown, type NavContext } from '../../layout/nav.ts'
import { requestStatus, toneOf } from '../../ui/status.ts'
import { forMe, inboxOrder, reminded, senderName, waited, type WorkItem } from '../requests/inbox.ts'
import { startHref } from '../requests/applications.ts'
import { drafts, unfinished } from '../requests/start.ts'
import ListProblem from '../../layout/ListProblem.vue'
import Told from './Told.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiCount from '../../ui/UiCount.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import { card } from '../../ui/classes.ts'

type HomeProcess = Pick<ProcessCatalogItem, 'key' | 'congKhai' | 'description' | 'department'> & { name?: string | null }
const props = defineProps({
  context: { type: Object as PropType<NavContext>, required: true },
  tasks: { type: Object as PropType<SharedList<WorkItem[]>>, required: true },
  requests: { type: Object as PropType<SharedList<RequestListItem[]>>, required: true },
  processes: { type: Object as PropType<SharedList<HomeProcess[]>>, required: true },
  apps: { type: Object as PropType<SharedList<WorkspaceSummary[]>>, required: true },
  dues: { type: Object as PropType<SharedList<Notice[]>>, required: true }, // register rows that wait for a group of this person
  told: { type: Object as PropType<SharedList<ToldCase[]>>, required: true }, // results a group of this person is told of
  notice: { type: String, default: '' }, // why the person is here and not where the address said
  busy: String,
})
const known = (list: { loaded: boolean; failed: string }) => list.loaded || !!list.failed

// What needs this person: what came back to them, then what they started to fill in, then the work of others.
const ROWS = 5
const requestOf = (row: WorkItem) => props.requests.value.find((r) => r.taskId === row.id)
const waiting = computed(() => inboxOrder(forMe(props.tasks.value)).sort((a, b) => Number(b.mode === 'supplement') - Number(a.mode === 'supplement')))
const asked = (row: WorkItem): string => {
  if (row.mode === 'supplement') return `Cần bạn bổ sung: ${requestOf(row)?.comment || `mở ra để xem ${t('nguoiDuyet')} cần gì`}`
  return [row.title && row.name, row.process !== row.title && row.process, row.initiator && `${senderName(row)} gửi`, row.amount && money(row.amount).replace(' ', '\u00a0')].filter(Boolean).join(' · ')
}
// The words of Việc cần làm; how long something of their own waits is said only when it is late.
const since = (row: WorkItem) => (row.overdue ? ['Quá hạn', waited(row.createTime)].join(', ') : row.mode === 'supplement' ? '' : waited(row.createTime)).toLocaleLowerCase('vi')
const app = (key: string) => props.apps.value.find((a) => a.key === key)
const createHref = (p: { key: string; congKhai?: string | null }) => startHref(p, !!app(p.key)?.canStart)
// What came back to the sender is answered on the page of the request.
const workHref = (row: WorkItem) => { const own = row.mode === 'supplement' && requestOf(row)?.process_instance_id; return own ? routeOf('track', { id: own }, { tu: 'home' }) : routeOf('task', { id: row.id }, { tu: 'home' }) }
const half = computed(() => unfinished().map((key) => ({ key, name: processTitle(props.processes.value.find((p) => p.key === key)) || app(key)?.name })).filter((d) => d.name))
const dropping = ref<{ key: string; name?: string } | null>(null)
function drop() {
  drafts.delete(dropping.value!.key)
  dropping.value = null
}
const calling = computed(() => props.context.hangCho ?? 0)
const dues = computed(() => props.dues.value)
// What came back to them, then what is late, whichever list it is from; the register rows come most days late first.
const rows = computed(() => [
  ...waiting.value.slice(0, ROWS).map((task) => ({ id: task.id, task, due: undefined, at: task.mode === 'supplement' ? 0 : task.overdue ? 1 : 2 })),
  ...dues.value.slice(0, ROWS).map((due) => ({ id: due.book + due.item, task: undefined, due, at: daysLate(due.due, today()) > 0 ? 1 : 2 })),
].sort((a, b) => a.at - b.at))
const needs = computed(() => waiting.value.length + dues.value.length + half.value.length + calling.value > 0)

const recent = computed(() => props.requests.value.filter((r) => !waiting.value.some((x) => x.id === r.taskId)).slice(0, 3))

const CHOICES = 6
const firstVisit = computed(() => props.requests.loaded && !props.requests.value.length && props.tasks.loaded && !waiting.value.length && props.processes.value.length > 0)
const choices = computed(() => props.processes.value.slice(0, CHOICES))

const TILES = 8
const all = ref(false)
const byWaiting = computed(() => [...props.apps.value].sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name, 'vi')))
const tiles = computed(() => (all.value ? byWaiting.value : byWaiting.value.slice(0, TILES)))

// One line each to the place where a manager's day begins.
const doors = computed(() => {
  const { roles, hasInsights } = props.context
  const none = roles.includes('quan-tri-quy-trinh') && props.processes.loaded && !props.processes.value.length && props.apps.loaded && !props.apps.value.length && !hasInsights
  const users = shown('users', props.context) ? [{ id: 'users', title: pages().users.title, meta: none ? `Nên khai báo trước khi tạo ${t('quyTrinh')}: ai ở ${t('donVi')} nào, ai duyệt cho ${t('donVi')} đó.` : 'Thêm người, giao vai trò, đặt lại mật khẩu.', verb: none ? 'Khai báo' : 'Xem', href: routeOf('users'), main: false }] : []
  return [
    // A new organization: a template asks who sends and who approves.
    ...none ? users : [],
    ...none ? [{ id: 'first-process', title: `Tổ chức chưa có ${t('quyTrinh')} nào`, meta: 'Chọn một mẫu có sẵn hoặc tự tạo từng bước, rồi đưa vào sử dụng.', verb: `Tạo ${t('quyTrinh')}`, href: routeOf('canvas'), main: true }] : [],
    ...roles.includes('quan-tri-quy-trinh') && !none ? [{ id: 'new-process', title: `Tạo ${t('quyTrinh')} mới`, meta: 'Chọn một mẫu có sẵn hoặc tự tạo từng bước, rồi đưa vào sử dụng.', verb: 'Tạo', href: routeOf('canvas'), main: false }] : [],
    ...roles.includes('ban-giam-doc') ? [{ id: 'overview', title: pages().overview.title, meta: 'Số liệu của tổ chức và những việc cần bạn chú ý.', verb: 'Xem', href: routeOf('overview'), main: false }] : [],
    ...none ? [] : users,
    // Public pages tell a guest to ask the organization. The name is known: the settings were read.
    ...roles.includes('quan-tri-he-thong') && config.value.orgName && !config.value.phone ? [{ id: 'phone', title: 'Tổ chức chưa có số điện thoại', meta: 'Người ngoài kiểm tra giấy tờ của bạn không biết gọi số nào khi cần hỏi.', verb: 'Thêm số', href: routeOf('settings'), main: false }] : [],
    // The head of a unit; whoever sees every unit has other work first.
    ...props.context.lienThong && !['ban-giam-doc', 'quan-tri-quy-trinh', 'quan-tri-he-thong'].some((r) => roles.includes(r)) ? [{ id: 'data', title: pages().lienThong.title, meta: `Danh sách nhà cung cấp của ${t('phongBan')}, để ${t('nguoiDuyet')} thấy tên và được cảnh báo. Tồn kho, số lượng thì ghi trong Sổ dữ liệu.`, verb: 'Mở', href: routeOf('lienThong'), main: false }] : [],
  ]
})
// Someone new to whom nothing is open yet.
const nothing = computed(() => [props.tasks, props.requests, props.processes, props.apps].every((l) => l.loaded && !l.value.length) && !props.context.studioCount && !needs.value && !props.told.value.length && !doors.value.length)
</script>

<template>
  <div class="flex flex-col gap-6">
    <UiAlert v-if="notice" id="home-notice" tone="info">{{ notice }}</UiAlert>

    <UiPanel v-if="nothing">
      <UiEmpty icon="inbox" title="Chưa có gì mở cho bạn" :text="`Khi quản trị viên cho nhóm của bạn dùng một ${t('quyTrinh')}, bạn sẽ gửi và theo dõi ${t('deNghi')} ở đây.`" />
    </UiPanel>

    <template v-else>
      <section aria-labelledby="needs-title" class="flex flex-col gap-3">
        <h2 id="needs-title" class="font-display text-heading font-bold">Cần bạn làm</h2>
        <ListProblem v-if="tasks.failed" what="việc đang chờ bạn" :failed="tasks.failed" :stale="tasks.loaded" :busy="busy" />
        <ListProblem v-if="props.dues.failed" what="các dòng đến hạn trong sổ dữ liệu" :failed="props.dues.failed" :stale="props.dues.loaded" :busy="busy" />
        <div v-if="!known(tasks)" role="status" aria-label="Đang tải việc" :class="card" class="flex flex-col gap-3 p-4.5"><div v-for="n in 2" :key="n" class="h-5 rounded-input bg-paper"></div></div>
        <!-- One list for everything that waits for this person. -->
        <ul v-else-if="needs" id="needs" :class="card" class="divide-y divide-ash overflow-hidden">
          <template v-for="{ id, task: row, due } in rows" :key="id">
            <UiRow v-if="row" short :title="row.title || row.name" :href="workHref(row)">
              <template #meta>{{ asked(row) }}<template v-if="since(row)"> · <span :class="row.overdue && 'font-semibold text-red-deep'">{{ since(row) }}</span></template></template>
              <template #action><UiButton :id="`need-${row.id}`" size="sm" :href="workHref(row)">{{ row.mode === 'supplement' ? 'Bổ sung' : 'Xử lý' }}<span class="sr-only"> {{ row.title || row.name }}</span></UiButton></template>
              <p v-if="row.reminder" :id="`need-${row.id}-nhac`" class="mt-1 flex items-start gap-1.5 text-small text-amber"><UiIcon name="triangle-alert" class="mt-0.5" /><span class="min-w-0 wrap-anywhere">{{ reminded(row.reminder) }}</span></p>
            </UiRow>
            <DueRow v-else :notice="due!" />
          </template>
          <li v-if="waiting.length > ROWS || dues.length > ROWS" class="px-4.5 py-2"><UiButton id="needs-all" variant="quiet" :href="routeOf('tasks')">Xem tất cả {{ waiting.length + dues.length }} việc</UiButton></li>
          <UiRow v-for="d in half" :key="d.key" :title="d.name" meta="Bạn đang điền dở, chưa gửi." :href="createHref(d)">
            <template #action>
              <UiButton variant="quiet-danger" @click="dropping = d">Bỏ<span class="sr-only"> phần đang điền của {{ d.name }}</span></UiButton>
              <UiButton :id="`draft-${d.key}`" size="sm" :href="createHref(d)">Tiếp tục<span class="sr-only"> {{ d.name }}</span></UiButton>
            </template>
          </UiRow>
          <UiRow v-if="calling" :title="`${calling} người đang chờ ở ${t('quay')}`" meta="Gọi người tiếp theo khi bạn sẵn sàng." :href="routeOf('hangCho')">
            <template #action><UiButton size="sm" :href="routeOf('hangCho')">Gọi số</UiButton></template>
          </UiRow>
        </ul>
        <p v-else-if="!tasks.failed && !props.dues.failed" id="needs-none" class="flex items-center gap-2 text-steel"><UiIcon name="circle-check" class="text-green" />Không có việc nào đang chờ bạn.</p>
      </section>

      <Told :list="props.told" :busy="busy" />

      <section v-if="doors.length" aria-label="Quản lý">
        <ul :class="card" class="divide-y divide-ash overflow-hidden">
          <UiRow v-for="d in doors" :key="d.id" :title="d.title" :meta="d.meta" :href="d.href">
            <template #action><UiButton :id="`door-${d.id}`" size="sm" :variant="d.main ? 'primary' : 'secondary'" :href="d.href">{{ d.verb }}<span v-if="!d.main" class="sr-only"> {{ d.title }}</span></UiButton></template>
          </UiRow>
        </ul>
      </section>

      <section v-if="firstVisit" aria-labelledby="choices-title" class="flex flex-col gap-3">
        <h2 id="choices-title" class="font-display text-heading font-bold">Bạn muốn gửi gì?</h2>
        <ul id="choices" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="p in choices" :key="p.key" class="min-w-0">
            <a :href="createHref(p)" :class="card" class="flex h-full items-start gap-3 p-4 hover:border-blue hover:bg-blue-tint">
              <span class="min-w-0 flex-1 wrap-anywhere">
                <span class="block font-semibold text-charcoal">{{ processTitle(p) }}</span>
                <span v-if="p.description || p.department" class="mt-0.5 line-clamp-2 text-small text-fog">{{ p.description || p.department }}</span>
              </span>
              <UiIcon name="arrow-right" class="mt-0.5 text-blue" />
            </a>
          </li>
        </ul>
        <UiButton v-if="processes.value.length > CHOICES" variant="quiet" class="self-start" :href="routeOf('catalog')">Xem tất cả {{ processes.value.length }} lựa chọn</UiButton>
      </section>
      <ListProblem v-if="processes.failed && !processes.loaded" what="những gì bạn gửi được" :failed="processes.failed" :busy="busy" />

      <section v-if="requests.failed || recent.length" aria-labelledby="recent-title" class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="recent-title" class="min-w-0 font-display text-heading font-bold wrap-anywhere">{{ T('deNghi') }} gần đây</h2>
          <UiButton v-if="recent.length" id="recent-all" variant="quiet" :href="routeOf('mine')">Xem tất cả</UiButton>
        </div>
        <ListProblem v-if="requests.failed" :what="`${t('deNghi')} của bạn`" :failed="requests.failed" :stale="requests.loaded" :busy="busy" />
        <ul v-if="recent.length" id="recent" :class="card" class="divide-y divide-ash overflow-hidden">
          <UiRow short v-for="r in recent" :key="r.process_instance_id" :title="r.title || r.process || ''" :meta="[r.process !== r.title && r.process, `gửi ${shortDateTime(r.created_at)}`].filter(Boolean).join(' · ')" :href="routeOf('track', { id: r.process_instance_id }, { tu: 'home' })">
            <template #status><UiBadge :tone="toneOf('request', r)">{{ requestStatus(r) }}</UiBadge></template>
          </UiRow>
        </ul>
      </section>

      <section v-if="apps.failed || apps.value.length" aria-labelledby="apps-title" class="flex flex-col gap-3">
        <h2 id="apps-title" class="font-display text-heading font-bold">Ứng dụng</h2>
        <ListProblem v-if="apps.failed" what="ứng dụng của bạn" :failed="apps.failed" :stale="apps.loaded" :busy="busy" />
        <ul v-if="tiles.length" id="apps" class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          <li v-for="a in tiles" :key="a.key" class="min-w-0">
            <a :id="`app-${a.key}`" :href="routeOf('app', { key: a.key })" :class="card" class="flex h-full items-center gap-2.5 p-3 hover:border-blue hover:bg-blue-tint">
              <span :data-accent="a.palette" class="grid size-8 shrink-0 place-items-center rounded-input border text-micro font-bold" aria-hidden="true">{{ initials(a.name) }}</span>
              <span class="line-clamp-2 min-w-0 flex-1 text-small font-semibold text-charcoal wrap-anywhere">{{ a.name }}</span>
              <UiCount v-if="a.waiting" :value="a.waiting" tone="strong" label="việc đang chờ" />
            </a>
          </li>
        </ul>
        <UiButton v-if="byWaiting.length > TILES" id="apps-all" variant="quiet" class="self-start" :aria-expanded="all" @click="all = !all">{{ all ? 'Thu gọn' : `Xem tất cả ${byWaiting.length} ứng dụng` }}</UiButton>
      </section>
    </template>

    <UiDialog :open="!!dropping" danger title="Bỏ phần đang điền?" :description="dropping ? `Những gì bạn đã điền trong “${dropping.name}” sẽ bị xóa.` : ''" confirm-label="Bỏ" cancel-label="Giữ lại" @close="dropping = null" @confirm="drop" />
  </div>
</template>
