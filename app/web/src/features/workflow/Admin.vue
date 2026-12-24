<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Process administration: every process and draft in one list, what each needs, and what can be done with it. -->
<script setup lang="ts">
import { computed, ref, inject, watch, onMounted, type PropType } from 'vue'
import type { NhapListResponse } from '../../../../server/canvas/types.ts'
import type { ThayDoiImpactResponse } from '../../../../server/ekg/types.ts'
import type { AdminProcessesResponse, DeadLetterJob, DeadLettersResponse } from '../../../../server/workflow/types.ts'
import { api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.ts'
import { date, dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { toast } from '../../ui/toast.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiRow from '../../ui/UiRow.vue'
import TacDong from '../thay-doi/TacDong.vue'
import { processTitle } from '../../layout/nav.ts'
import FixFile from './FixFile.vue'
import { actionsOf, adminRows, canvasOf, factsOf, stateOf, type AdminRow, type StudioRow } from './admin-apps.ts'
import { draftKey, dropDraft, newDraftBase } from '../canvas/model/session.ts'
import { draftsAt } from '../canvas/model/draft-slots.ts'

type CallApi = <T = unknown>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>
type LeftoverDraft = ReturnType<typeof draftsAt>[number]
type ServerDraft = NhapListResponse['items'][number]
type ImpactModal = { name: string; result: ThayDoiImpactResponse | null; error: string }
type StuckModal = { key: string; name: string; items: DeadLettersResponse | null; error: string }

const props = defineProps({ username: { type: String, required: true }, busy: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!

const deployed = ref<AdminProcessesResponse | null>(null)
const failed = ref('') // why the list did not load: never shown as an empty one
const studio = ref<StudioRow[]>([])
const studioError = ref(false)
// What is stuck stands first; the rest keeps the order of the answer.
const list = computed(() => adminRows(deployed.value ?? [], studio.value).sort((a, b) => Number(stateOf(b).tone === 'bad') - Number(stateOf(a).tone === 'bad')))
// The empty state has the button itself.
const noneYet = computed(() => !!deployed.value && !failed.value && !studioError.value && !list.value.length)
async function loadDeployed() {
  try { deployed.value = await props.callApi<AdminProcessesResponse>('/admin/processes'); failed.value = '' } catch (e) { failed.value = (e as Error)?.message || 'Lỗi không rõ' }
}
async function loadStudio() {
  studioError.value = false
  try { const found = await props.callApi<StudioRow[]>('/admin/studio'); studio.value = Array.isArray(found) ? found : [] } catch { studioError.value = true }
}
const open = (row: AdminRow, view: 'flow' | 'app') => navigate(...canvasOf(row, view))

// A leftover canvas draft is asked about here, before the canvas opens. Closing the dialog stays on the list. Several are listed by the canvas.
const leftover = ref<LeftoverDraft | null>(null)
const storage = (() => { try { return localStorage } catch { return null } })()
const create = () => {
  const drafts = draftsAt(storage, newDraftBase(props.username))
  if (drafts.length === 1) leftover.value = drafts[0]
  else navigate('canvas')
}
const resume = () => { leftover.value = null; navigate('canvas', {}, { nhap: 'tiep' }) }
const discard = () => { dropDraft(storage!, leftover.value!.key); leftover.value = null; navigate('canvas') }
const later = () => { leftover.value = null; navigate('canvas', {}, { nhap: 'moi' }) }

// Drafts an AI assistant built on the server (Task 13's routes); a failed call just leaves the block out.
const serverDrafts = ref<ServerDraft[]>([])
const loadDrafts = async () => { try { serverDrafts.value = (await props.callApi<NhapListResponse>('/admin/canvas/nhap')).items ?? [] } catch { serverDrafts.value = [] } }
const dropServerDraft = (row: ServerDraft) => run('Đang xóa…', async () => {
  try { await api(`/admin/canvas/nhap/${encodeURIComponent(row.id)}`, { method: 'DELETE' }) } finally { await loadDrafts() }
})

const load = () => Promise.all([loadDrafts(), run('Đang tải…', async () => { await Promise.all([loadDeployed(), loadStudio()]) })])

// "Tác động" of a row: the running version against the one before (GET /api/thay-doi/:key), in a dialog on this page.
// A process with one version answers 400 with the sentence to show.
const impact = ref<ImpactModal | null>(null) // { name, result, error }
const openImpact = (row: AdminRow) => run('Đang tải…', async () => {
  impact.value = { name: processTitle(row), result: null, error: '' }
  try {
    impact.value = { ...impact.value!, result: await api<ThayDoiImpactResponse>(`/thay-doi/${encodeURIComponent(row.key)}`) }
  } catch (e) {
    impact.value = { ...impact.value!, error: (e as Error)?.message || 'Chưa tính được tác động.' }
  }
})

// Why the next publication would refuse what runs now (deployed before the rule). It is put right on the canvas, or in its file when the canvas can only show it.
const refused = ref<AdminRow | null>(null)
const putRight = () => { const row = refused.value!; refused.value = null; open(row, 'flow') }
const post = (path: string, body: unknown) => api(path, { method: 'POST', body })
const readFile = (path: string) => api<Blob>(path, { raw: true })
const corrected = () => { refused.value = null; return run('Đang tải…', loadDeployed) }

// Stuck automated steps (Flowable dead-letter jobs) of one process: inspect failing step and retry it.
const stuck = ref<StuckModal | null>(null) // { key, name, items, error }
const retried = ref('')
const openStuck = (row: AdminRow) => run('Đang tải…', async () => {
  retried.value = ''
  stuck.value = { key: row.key, name: processTitle(row), items: null, error: '' }
  try {
    stuck.value = { ...stuck.value!, items: await api<DeadLettersResponse>(`/admin/processes/${encodeURIComponent(row.key)}/deadletters`) }
  } catch (e) {
    stuck.value = { ...stuck.value!, error: (e as Error)?.message || 'Chưa đọc được danh sách việc bị kẹt.' }
  }
})
const retryStuck = (job: DeadLetterJob) => run('Đang thử chạy lại…', async () => {
  retried.value = ''
  try { await api(`/admin/deadletters/${encodeURIComponent(job.id)}/retry`, { method: 'POST', body: {} }) } catch (e) { stuck.value = { ...stuck.value!, error: (e as Error).message }; return }
  retried.value = `Đã cho chạy lại “${job.title || job.elementName || 'việc tự động'}” lúc ${dateTime(Date.now())}. Nếu vẫn lỗi, việc này sẽ hiện lại ở đây.`
  if (stuck.value) {
    stuck.value = { ...stuck.value, items: await api<DeadLettersResponse>(`/admin/processes/${encodeURIComponent(stuck.value.key)}/deadletters`) }
  }
  await loadDeployed()
})

// --- the menu of a row ---
const asking = ref<{ what: 'stop' | 'drop'; row: AdminRow } | null>(null)
const askError = ref('')
function act(id: string, row: AdminRow) {
  askError.value = ''
  if (id === 'flow' || id === 'app') open(row, id)
  else if (id === 'fix') refused.value = row
  else if (id === 'impact') void openImpact(row)
  else if (id === 'resume') void intake(row, true)
  else asking.value = { what: id as 'stop' | 'drop', row }
}
const intake = (row: AdminRow, open: boolean) => run('Đang lưu…', async () => {
  const name = processTitle(row)
  try { await props.callApi(`/admin/processes/${encodeURIComponent(row.key)}/intake`, { method: 'POST', body: { open } }) } catch (e) {
    if (open) toast({ title: `Chưa mở lại được ${name}`, message: (e as Error).message, tone: 'bad' })
    else askError.value = (e as Error).message
    return
  }
  asking.value = null
  toast({ title: open ? `${name} nhận ${t('hoSo')} mới trở lại` : `Đã ngừng nhận ${t('hoSo')} mới: ${name}`, message: open ? '' : `Mở lại lúc nào cũng được trong menu “⋯”.` })
  await loadDeployed()
})
const drop = (row: AdminRow) => run('Đang xóa…', async () => {
  const { id, revision } = row.studio!
  try { await props.callApi(`/admin/studio/${id}?revision=${revision}`, { method: 'DELETE' }) } catch (e) { askError.value = (e as Error).message; await loadStudio(); return }
  // What this browser kept of it would only offer to open something that is gone.
  for (const d of draftsAt(storage, draftKey(props.username, `ung-dung+${id}`, 'canvas'))) dropDraft(storage!, d.key)
  asking.value = null
  toast({ title: `Đã xóa bản nháp ${processTitle(row)}` })
  await loadStudio()
})
const confirmAsk = () => { const { what, row } = asking.value!; return what === 'stop' ? intake(row, false) : drop(row) }

const draftColumns = [
  { key: 'ten', label: 'Tên', primary: true, class: 'w-full min-w-40 wrap-anywhere' },
  { key: 'capNhat', label: 'Cập nhật' },
  { key: 'open', label: 'Thao tác', actions: true },
]

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="T('quyTrinh')" flush>
      <template v-if="!noneYet" #actions>
        <UiButton variant="primary" icon="plus" @click="create">Tạo {{ t('quyTrinh') }}</UiButton>
      </template>
      <UiAlert v-if="failed" tone="error" class="m-4">
        <p>Chưa tải được danh sách {{ t('quyTrinh') }}: {{ failed }}</p>
        <template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template>
      </UiAlert>
      <UiAlert v-if="studioError" tone="wait" class="m-4">
        <p>Chưa tải được các bản nháp của bạn.</p>
        <template #action><UiButton size="sm" :disabled="!!busy" @click="loadStudio">Thử lại</UiButton></template>
      </UiAlert>
      <ul v-if="list.length" class="divide-y divide-ash">
        <UiRow v-for="row in list" :key="row.key" :title="processTitle(row)" :href="routeOf(...canvasOf(row, 'flow'))">
          <template #status><UiBadge :tone="stateOf(row).tone">{{ stateOf(row).text }}</UiBadge></template>
          <p v-if="row.way" class="mt-0.5 text-body text-slate wrap-anywhere">{{ row.way }}</p>
          <p v-if="factsOf(row)" class="mt-0.5 text-small text-fog wrap-anywhere">{{ factsOf(row) }}</p>
          <template #action>
            <UiButton v-if="(row.health?.deadLetters ?? 0) > 0" size="sm" :disabled="!!busy" @click="openStuck(row)">Xem việc bị kẹt<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiButton v-else-if="row.refusals" size="sm" @click="refused = row">Xem điểm cần sửa<span class="sr-only"> {{ processTitle(row) }}</span></UiButton>
            <UiMenu :label="`Thao tác khác với ${processTitle(row)}`" :items="actionsOf(row)" :disabled="!!busy" @pick="act($event, row)" />
          </template>
        </UiRow>
      </ul>
      <p v-else-if="!deployed && !failed" class="px-4.5 py-10 text-center text-fog" role="status">Đang tải…</p>
      <UiEmpty v-else-if="noneYet" :title="`Chưa có ${t('quyTrinh')} nào`" icon="workflow" :text="`Tạo ${t('quyTrinh')} đầu tiên: chọn một mẫu gần với việc của bạn, chọn ai duyệt, rồi đưa vào sử dụng.`">
        <template #action><UiButton variant="primary" icon="plus" @click="create">Tạo {{ t('quyTrinh') }}</UiButton></template>
      </UiEmpty>
    </UiPanel>
    <UiPanel v-if="serverDrafts.length" title="Bản nháp từ trợ lý AI" flush>
      <UiTable :columns="draftColumns" :rows="serverDrafts" row-key="id">
        <template #cell-capNhat="{ row }"><span :title="dateTime(row.capNhat)">{{ date(row.capNhat) }}</span></template>
        <template #cell-open="{ row }">
          <span class="flex gap-3">
            <UiButton variant="quiet" @click="navigate('canvas', {}, { 'ban-nhap': row.id })">Mở bản nháp<span class="sr-only"> {{ row.ten }}</span></UiButton>
            <UiButton variant="quiet" :disabled="!!busy" @click="dropServerDraft(row)">Xóa<span class="sr-only"> {{ row.ten }}</span></UiButton>
          </span>
        </template>
      </UiTable>
    </UiPanel>
    <UiDialog v-if="leftover" open title="Bạn đang làm dở một bản nháp" :description="`“${leftover.draft.graph!.process.name || `${T('quyTrinh')} chưa đặt tên`}” chưa được đưa vào sử dụng. Bỏ bản nháp thì không lấy lại được.`"
      confirm-label="Làm tiếp bản nháp" extra-label="Bỏ nháp, tạo mới" @close="leftover = null" @confirm="resume" @extra="discard">
      <p v-if="leftover.draft.at" class="text-small text-slate">Lưu lúc {{ dateTime(leftover.draft.at as number) }}</p>
      <UiButton id="leftover-later" variant="quiet" class="self-start" @click="later">Để lại, tạo mới</UiButton>
    </UiDialog>
    <FixFile v-if="refused?.fixIn === 'file'" :row="refused" :ask="post" :read="readFile" @close="refused = null" @sent="corrected" />
    <UiDialog v-else-if="refused" open wide :title="`Điểm cần sửa: ${processTitle(refused)}`" :description="`Bản đang dùng vẫn chạy như cũ. Bản sửa tiếp theo chỉ đưa vào sử dụng được khi các điểm sau đã sửa.`"
      confirm-label="Mở để sửa" cancel-label="Đóng" @close="refused = null" @confirm="putRight">
      <ul class="flex flex-col gap-2">
        <li v-for="why in refused.refusals" :key="why" class="rounded-card border border-ash p-3 text-small wrap-anywhere">{{ why }}</li>
      </ul>
    </UiDialog>
    <UiDialog :open="!!impact" wide info :title="impact ? `Lần thay đổi gần nhất: ${impact.name}` : ''" description="Bản đang dùng so với bản ngay trước đó." @close="impact = null">
      <UiAlert v-if="impact?.error" tone="wait">{{ impact.error }}</UiAlert>
      <TacDong v-else-if="impact?.result" :result="impact.result" canvas-link />
      <p v-else class="text-fog" role="status">Đang tính…</p>
    </UiDialog>
    <UiDialog :open="!!stuck" wide info :title="stuck ? `Việc tự động bị kẹt: ${stuck.name}` : ''" description="Các bước tự động đã hết lượt thử lại. Khi dịch vụ ổn định, bấm Thử chạy lại để tiếp tục đúng bước đang dừng." @close="stuck = null">
      <UiAlert v-if="stuck?.error" tone="wait">{{ stuck.error }}</UiAlert>
      <UiAlert v-if="retried" tone="good" role="status">{{ retried }}</UiAlert>
      <p v-if="!stuck?.error && !stuck?.items" class="text-fog" role="status">Đang tải…</p>
      <p v-else-if="stuck?.items && !stuck.items.length" class="text-fog">Không còn việc tự động nào bị kẹt.</p>
      <ul v-else class="flex flex-col gap-3">
        <li v-for="j in stuck?.items ?? []" :key="j.id" class="flex flex-wrap items-start justify-between gap-3 rounded-card border border-ash p-3 text-small">
          <div class="min-w-0 flex-1">
            <p class="font-medium text-charcoal wrap-anywhere">{{ j.title || j.processInstanceId }}</p>
            <p class="text-fog">Bước: <span class="font-medium text-charcoal">{{ j.elementName || j.elementId || 'Tự động' }}</span><span v-if="j.createTime"> · {{ dateTime(j.createTime) }}</span></p>
            <p v-if="j.error" class="mt-1 text-micro text-red-deep wrap-anywhere">{{ j.error }}</p>
          </div>
          <UiButton variant="secondary" :disabled="!!busy" @click="retryStuck(j)">Thử chạy lại</UiButton>
        </li>
      </ul>
    </UiDialog>
    <UiDialog v-if="asking" open :danger="asking.what === 'drop'" :busy="!!busy" :title="asking.what === 'stop' ? `Ngừng nhận ${t('hoSo')} mới cho “${processTitle(asking.row)}”?` : `Xóa bản nháp “${processTitle(asking.row)}”?`"
      :description="asking.what === 'stop' ? `Không ai gửi thêm được, kể cả từ liên kết đã chia sẻ. ${asking.row.running ? `${asking.row.running} ${t('hoSo')} đang xử lý vẫn đi tiếp tới khi xong. ` : ''}Bạn mở lại được bất cứ lúc nào.` : 'Các bước và trang đã làm trong bản nháp mất hẳn, không lấy lại được.'"
      :confirm-label="asking.what === 'stop' ? 'Ngừng nhận' : 'Xóa bản nháp'" @close="asking = null" @confirm="confirmAsk">
      <UiAlert v-if="askError" tone="error">{{ askError }}</UiAlert>
    </UiDialog>
  </div>
</template>
