<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Three-column customer consult workspace mounted inside TaskDetail for AI customer-channel tasks. -->
<script setup lang="ts">
import { ref, computed, watch, inject, nextTick, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { TaskDetailResponse } from '../../../../server/requests/types.ts'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { NAVIGATE, REFRESH, RELOAD } from '../../core/run.ts'
import { initials } from '../../layout/nav.ts'
import { card, input, textarea } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import TroLyHoTro from './TroLyHoTro.vue'
import {
  nextRovingIndex,
  nhanTrangThaiViec,
  phutTruoc,
  quyetDinhTuNut,
  type CauHinhResponse,
  type ChamSocBuocRow,
  type ChiTietHoiThoai,
  type HoiThoaiListRow,
  type QuyetDinhNut,
  type SanPhamTriThuc,
  type TuongTacFbRow,
  type ViecTuVanResponse,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type ConsultTaskView = Pick<
  TaskDetailResponse,
  'id' | 'processInstanceId' | 'taskDefinitionKey' | 'name' | 'processKey' | 'ownRequest' | 'details' | 'mode'
> & {
  process?: string | null
  assignee?: string | null
  variables?: Record<string, unknown>
}

const props = defineProps({
  task: { type: Object as PropType<ConsultTaskView>, required: true },
  currentUser: { type: String, default: '' },
  busy: String,
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const emit = defineEmits<{
  back: []
  done: []
  'open-task': [taskId: string]
}>()

const navigate = inject(NAVIGATE, null)
const refresh = inject(REFRESH, null)
const reload = inject(RELOAD, null)

type ListTab = 'mine' | 'wait'
type RightTab = 'ho-tro' | 'khach' | 'cham-soc'

const listTab = ref<ListTab>('mine')
const rightTab = ref<RightTab>('ho-tro')
const listData = ref<ViecTuVanResponse>({ dangGiu: [], choNhan: [] })
const detail = ref<ChiTietHoiThoai | null>(null)
const ekgItems = ref<SanPhamTriThuc[]>([])
const loading = ref(false)
const loadError = ref('')
const listError = ref('')
const chatLogRef = ref<HTMLElement | null>(null)

// Optimistic local holder override until reload finishes (null = read from server response).
const localHolder = ref<string | null>(null)
const draft = ref('')
const sending = ref(false)
const sendError = ref('')
const claiming = ref(false)
const unclaiming = ref(false)
const deciding = ref<QuyetDinhNut | ''>('')
const decisionComment = ref('')
const actionError = ref('')

const editingSdt = ref(false)
const sdtDraft = ref('')
const savingSdt = ref(false)
const stoppingNurtureSid = ref<string | null>(null)

let pollTimer: ReturnType<typeof setInterval> | null = null
let loadSeq = 0

function detailVal(id: string): string {
  const hit = props.task.details?.find((d) => d.id === id)?.value
  if (hit != null && String(hit).trim() && hit !== '—') return String(hit).trim()
  const raw = props.task.variables?.[id]
  return raw != null && String(raw).trim() ? String(raw).trim() : ''
}

const currentListRow = computed<HoiThoaiListRow | null>(() => {
  const id = props.task.id
  return listData.value.dangGiu.find((r) => r.taskId === id)
    ?? listData.value.choNhan.find((r) => r.taskId === id)
    ?? null
})

const toi = computed(() => {
  const tokenUser = (kc as { tokenParsed?: { preferred_username?: string } } | null)?.tokenParsed?.preferred_username
  return (props.currentUser || detail.value?.toi || listData.value.toi || tokenUser || '').trim()
})

const senderId = computed(() => detailVal('senderId') || currentListRow.value?.senderId || '')
const hoTen = computed(() => detail.value?.row?.hoTen || detailVal('hoTenKhach') || currentListRow.value?.hoTen || 'Khách Messenger')
const sanPham = computed(() => detail.value?.row?.sanPham || detailVal('sanPham') || currentListRow.value?.sanPham || '')
const chiNhanh = computed(() => {
  const val = detail.value?.row?.chiNhanh || detailVal('chiNhanh') || currentListRow.value?.chiNhanh || ''
  return val === 'Chưa rõ' ? '' : val
})
const sdt = computed(() => detail.value?.khach?.sdt || detail.value?.row?.sdt || detailVal('sdt') || currentListRow.value?.sdt || '')
const nhuCau = computed(() => detail.value?.khach?.nhu_cau || detailVal('nhuCau') || '')
const nguonKenh = computed(() => {
  const src = detailVal('nguonKenh')
  if (src === 'sandbox-chat') return 'Sandbox'
  return 'Messenger'
})
const lyDo = computed(() => detail.value?.row?.lyDo || detailVal('lyDoCanNguoi') || currentListRow.value?.lyDo || '')
const tinCuoi = computed(() => {
  const msgs = detail.value?.messages ?? []
  const lastIn = [...msgs].reverse().find((m) => m.chieu === 'vao')
  return lastIn?.noi_dung || detail.value?.row?.tinCuoi || currentListRow.value?.tinCuoi || ''
})

const assignee = computed(() => {
  if (localHolder.value !== null) return localHolder.value
  const dRow = detail.value?.row
  if (dRow && (!dRow.taskId || dRow.taskId === props.task.id)) return (dRow.nguoiGiu ?? '').trim()
  if (currentListRow.value) return (currentListRow.value.nguoiGiu ?? '').trim()
  return (props.task.assignee ?? '').trim()
})

const toiGiu = computed(() => Boolean(assignee.value && toi.value && assignee.value === toi.value))
const nguoiKhacGiu = computed(() => Boolean(assignee.value && (!toi.value || assignee.value !== toi.value)))
const isManager = computed(() => Boolean(detail.value?.laQuanLy || listData.value.laQuanLy))
const canStopNurture = computed(() => !nguoiKhacGiu.value || isManager.value)
const isStoppingNurture = computed(() =>
  Boolean(senderId.value && stoppingNurtureSid.value === senderId.value),
)
const totalCount = computed(() => listData.value.dangGiu.length + listData.value.choNhan.length)
const shownRows = computed(() => (listTab.value === 'mine' ? listData.value.dangGiu : listData.value.choNhan))
const messages = computed(() => detail.value?.messages ?? [])
const lich = computed(() => detail.value?.lich ?? [])
const hasActiveNurture = computed(() =>
  lich.value.some((s) => s.trang_thai === 'cho' || s.trang_thai === 'tam-dung'),
)

const matchedEkg = computed<SanPhamTriThuc | null>(() => {
  const needle = sanPham.value.trim().toLowerCase()
  if (!needle || !ekgItems.value.length) return null
  return ekgItems.value.find((it) => it.ten.toLowerCase().includes(needle) || needle.includes(it.ten.toLowerCase())) ?? null
})

const FLOW_STEPS: ReadonlyArray<{ num: number; label: string; state: 'done' | 'cur' | 'todo' }> = [
  { num: 1, label: 'Lập', state: 'done' },
  { num: 2, label: 'Chia khách', state: 'done' },
  { num: 3, label: 'Tư vấn', state: 'cur' },
  { num: 4, label: 'Chốt', state: 'todo' },
]

const LOAI_CHAM_SOC: Record<string, string> = {
  messenger: 'Messenger',
  'uu-dai': 'Tin ưu đãi',
  'goi-dien': 'Gọi điện',
}
const TRANG_THAI_CHAM_SOC: Record<string, { label: string; dot: string; tone: 'good' | 'current' | 'wait' | 'neutral' | 'bad' }> = {
  'da-gui': { label: 'Đã gửi', dot: 'bg-green', tone: 'good' },
  cho: { label: 'Đang chờ', dot: 'bg-blue', tone: 'current' },
  'tam-dung': { label: 'Tạm dừng', dot: 'bg-amber', tone: 'wait' },
  'bo-qua': { label: 'Đã dừng', dot: 'bg-smoke', tone: 'neutral' },
  loi: { label: 'Lỗi', dot: 'bg-red', tone: 'bad' },
  viec: { label: 'Đã chuyển việc', dot: 'bg-amber', tone: 'wait' },
}

function isBlockedMessage(m: TuongTacFbRow): boolean {
  return m.chieu === 'ra' && (!m.kiem_soat_ok || Boolean(m.canh_bao?.length))
}

function isStaffMessage(m: TuongTacFbRow): boolean {
  return m.chieu === 'ra' && !isBlockedMessage(m) && /Tư vấn viên|Nhân viên/i.test(m.sender_name || '')
}

function hasEkgEvidence(m: TuongTacFbRow): boolean {
  return m.chieu === 'ra'
    && !isBlockedMessage(m)
    && !isStaffMessage(m)
    && Boolean(m.kiem_soat_ok)
    && /\d[\d.,]*\s*(?:đ|vnđ|tr|triệu|%)/i.test(m.noi_dung || '')
}

function autoReplyLabel(m: TuongTacFbRow): string {
  return /Chăm sóc tự động/i.test(m.sender_name || '') ? 'Chăm sóc tự động' : 'Trả lời tự động'
}

async function loadWorkspace(silent = false) {
  const seq = ++loadSeq
  if (!silent) {
    loading.value = true
    loadError.value = ''
    listError.value = ''
  }
  try {
    const initialSid = detailVal('senderId')
    const [listSettled, detailSettled] = await Promise.allSettled([
      props.callApi<ViecTuVanResponse>('/truyen-thong/viec-tu-van'),
      initialSid
        ? props.callApi<ChiTietHoiThoai>(`/truyen-thong/hoi-thoai/${encodeURIComponent(initialSid)}`)
        : Promise.resolve(null),
    ])
    if (seq !== loadSeq) return
    if (listSettled.status === 'fulfilled') {
      const listRes = listSettled.value
      if (listRes && Array.isArray(listRes.dangGiu) && Array.isArray(listRes.choNhan)) {
        listData.value = listRes
        listError.value = ''
        if (!silent) {
          const inMine = listRes.dangGiu.some((r) => r.taskId === props.task.id)
          const inWait = listRes.choNhan.some((r) => r.taskId === props.task.id)
          if (inWait && !inMine) listTab.value = 'wait'
          else if (inMine) listTab.value = 'mine'
        }
      }
    } else if (!silent) {
      listError.value = (listSettled.reason as Error)?.message || 'Chưa tải được danh sách việc tư vấn.'
    }
    if (detailSettled.status === 'rejected') {
      if (!silent) {
        loadError.value = (detailSettled.reason as Error)?.message || 'Chưa tải được dữ liệu cuộc trò chuyện.'
      }
    } else if (detailSettled.value && detailSettled.value.row) {
      detail.value = detailSettled.value
      localHolder.value = null
      loadError.value = ''
    } else if (!initialSid) {
      if (listSettled.status === 'rejected') {
        if (!silent) {
          loadError.value = (listSettled.reason as Error)?.message || 'Chưa tải được dữ liệu cuộc trò chuyện.'
        }
      } else {
        const foundRow = listData.value.dangGiu.find((r) => r.taskId === props.task.id)
          ?? listData.value.choNhan.find((r) => r.taskId === props.task.id)
        if (foundRow?.senderId) {
          const fetched = await props.callApi<ChiTietHoiThoai>(
            `/truyen-thong/hoi-thoai/${encodeURIComponent(foundRow.senderId)}`,
          )
          if (seq === loadSeq && fetched?.row) {
            detail.value = fetched
            localHolder.value = null
            loadError.value = ''
          }
        }
      }
    }
  } catch (e) {
    if (seq === loadSeq && !silent) {
      loadError.value = (e as Error)?.message || 'Chưa tải được dữ liệu cuộc trò chuyện.'
    }
  } finally {
    if (seq === loadSeq && !silent) loading.value = false
  }
}

async function loadEkgCatalog() {
  try {
    const res = await props.callApi<CauHinhResponse>('/truyen-thong/cau-hinh')
    if (Array.isArray(res?.nguon?.items)) ekgItems.value = res.nguon.items
  } catch { /* EKG preview card is best-effort */ }
}

function openTaskRow(row: HoiThoaiListRow) {
  if (!row.taskId || row.taskId === props.task.id) return
  emit('open-task', row.taskId)
  navigate?.('task', { id: row.taskId })
}

async function claimTask() {
  if (claiming.value || props.busy) return
  claiming.value = true
  actionError.value = ''
  try {
    const res = await props.callApi<{ ok?: boolean; nguoiGiu?: string }>(
      `/truyen-thong/viec/${encodeURIComponent(props.task.id)}/nhan`,
      { method: 'POST', body: {} },
    )
    localHolder.value = (res?.nguoiGiu || toi.value || '').trim()
    listTab.value = 'mine'
    toast({ title: 'Bạn đã nhận khách này' })
    await loadWorkspace(true)
  } catch (e) {
    const err = e as Error & { status?: number }
    const msg = err?.message || 'Khách này vừa có người khác nhận'
    actionError.value = msg
    toast({ title: msg, tone: 'bad' })
    await loadWorkspace(true)
  } finally {
    claiming.value = false
  }
}

async function unclaimTask() {
  if (unclaiming.value || props.busy || !toiGiu.value) return
  unclaiming.value = true
  actionError.value = ''
  try {
    await props.callApi(`/truyen-thong/viec/${encodeURIComponent(props.task.id)}/bo-nhan`, {
      method: 'POST',
      body: {},
    })
    localHolder.value = ''
    editingSdt.value = false
    listTab.value = 'wait'
    toast({ title: 'Đã trả việc về nhóm chờ nhận' })
    await loadWorkspace(true)
  } catch (e) {
    actionError.value = (e as Error)?.message || 'Chưa bỏ nhận được việc này.'
  } finally {
    unclaiming.value = false
  }
}

async function sendMessage() {
  const text = draft.value.trim()
  if (!text || !toiGiu.value || sending.value || props.busy) return
  sending.value = true
  sendError.value = ''
  try {
    await props.callApi(`/truyen-thong/viec/${encodeURIComponent(props.task.id)}/gui`, {
      method: 'POST',
      body: { noiDung: text },
    })
    draft.value = ''
    await loadWorkspace(true)
  } catch (e) {
    sendError.value = (e as Error)?.message || 'Chưa gửi được tin nhắn cho khách.'
  } finally {
    sending.value = false
  }
}

function applySuggestion(text: string) {
  draft.value = text
  globalThis.document?.getElementById?.('vtv-composer')?.focus?.()
}

function startEditSdt() {
  if (!toiGiu.value) return
  sdtDraft.value = sdt.value
  editingSdt.value = true
  void nextTick(() => {
    globalThis.document?.getElementById?.('vtv-sdt-input')?.focus?.()
  })
}

const LIST_TABS: readonly ListTab[] = ['mine', 'wait']
function onListTabKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, LIST_TABS.indexOf(listTab.value), LIST_TABS.length)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = LIST_TABS[nextIdx]
  listTab.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`vtv-seg-${next}`)?.focus?.()
  })
}

const RIGHT_TABS: readonly RightTab[] = ['ho-tro', 'khach', 'cham-soc']
function onRightTabKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, RIGHT_TABS.indexOf(rightTab.value), RIGHT_TABS.length)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = RIGHT_TABS[nextIdx]
  rightTab.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`vtv-tab-${next}`)?.focus?.()
  })
}

function scrollChatToBottom() {
  void nextTick(() => {
    const el = chatLogRef.value
    if (el && 'scrollTop' in el && 'scrollHeight' in el) {
      el.scrollTop = el.scrollHeight
    }
  })
}

async function saveSdt() {
  const khachId = detail.value?.khach?.id
  if (!toiGiu.value || !khachId || savingSdt.value) return
  savingSdt.value = true
  actionError.value = ''
  try {
    await props.callApi(`/truyen-thong/khach/${encodeURIComponent(khachId)}`, {
      method: 'PATCH',
      body: { sdt: sdtDraft.value.trim() },
    })
    editingSdt.value = false
    toast({ title: 'Đã cập nhật SĐT khách' })
    await loadWorkspace(true)
  } catch (e) {
    actionError.value = (e as Error)?.message || 'Chưa lưu được SĐT.'
  } finally {
    savingSdt.value = false
  }
}

async function stopNurture() {
  const sid = senderId.value
  if (!sid || !canStopNurture.value || isStoppingNurture.value || props.busy) return
  stoppingNurtureSid.value = sid
  actionError.value = ''
  try {
    const res = await props.callApi<{ ok?: boolean; lich?: ChamSocBuocRow[] }>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/cham-soc/dung`,
      { method: 'POST', body: {} },
    )
    if (senderId.value === sid && Array.isArray(res?.lich) && detail.value) {
      detail.value = { ...detail.value, lich: res.lich }
    }
    toast({ title: 'Đã dừng lịch chăm sóc tự động' })
    if (senderId.value === sid) await loadWorkspace(true)
  } catch (e) {
    const msg = (e as Error)?.message || 'Chưa dừng được lịch chăm sóc.'
    if (senderId.value === sid) actionError.value = msg
    toast({ title: msg, tone: 'bad' })
  } finally {
    if (stoppingNurtureSid.value === sid) stoppingNurtureSid.value = null
  }
}

async function submitDecision(nut: QuyetDinhNut) {
  if (!toiGiu.value || deciding.value || props.busy || props.task.ownRequest) return
  deciding.value = nut
  actionError.value = ''
  const { decision, chamSoc } = quyetDinhTuNut(nut)
  const comment = decisionComment.value.trim()
  try {
    await props.callApi(`/tasks/${encodeURIComponent(props.task.id)}`, {
      method: 'POST',
      body: {
        values: { decision, comment },
        chamSoc,
      },
    })
    try {
      await props.callApi(`/truyen-thong/viec/${encodeURIComponent(props.task.id)}/da-quyet`, {
        method: 'POST',
        body: { chamSoc },
      })
    } catch (hookErr) {
      toast({
        title: 'Đã lưu quyết định',
        message: (hookErr as Error)?.message || 'Chưa cập nhật xong lịch chăm sóc tự động.',
        tone: 'bad',
      })
    }
    const doneTitle = nut === 'chot'
      ? 'Đã chốt khách'
      : nut === 'hen-lai'
        ? 'Đã hẹn chăm sóc lại tự động'
        : 'Đã đóng việc tư vấn'
    toast({ title: doneTitle })
    await refresh?.()
    emit('done')
  } catch (e) {
    actionError.value = (e as Error)?.message || 'Chưa lưu được quyết định.'
  } finally {
    deciding.value = ''
  }
}

watch(() => props.task.id, () => {
  localHolder.value = null
  draft.value = ''
  decisionComment.value = ''
  sendError.value = ''
  actionError.value = ''
  editingSdt.value = false
  rightTab.value = 'ho-tro'
  detail.value = null
  void loadWorkspace(false)
}, { immediate: true })

watch(() => [props.task.id, senderId.value, messages.value.length, messages.value.at(-1)?.id], () => {
  scrollChatToBottom()
})

if (reload) {
  watch(reload, () => { void loadWorkspace(true) })
}

onMounted(() => {
  void loadEkgCatalog()
  pollTimer = setInterval(() => { void loadWorkspace(true) }, 15_000)
  ;(pollTimer as unknown as { unref?: () => void }).unref?.()
})

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<template>
  <div id="vtv-workspace" class="flex flex-col gap-3">
    <UiAlert v-if="loadError" tone="error">{{ loadError }}</UiAlert>

    <div class="grid items-start gap-3.5 lg:grid-cols-12 lg:items-stretch">
      <!-- Left column (3/12): My consult tasks (Đang giữ / Chờ nhận) -->
      <section class="flex max-h-side flex-col overflow-hidden lg:col-span-3" :class="card" aria-label="Danh sách việc tư vấn">
        <div class="flex shrink-0 flex-col gap-2 border-b border-ash px-3.5 py-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-small font-semibold text-charcoal">Việc tư vấn của tôi</h2>
            <span class="rounded-pill border border-ash bg-paper px-2 py-0.5 text-micro font-semibold tabular-nums text-steel">
              {{ totalCount }}
            </span>
          </div>
          <div role="tablist" aria-label="Lọc việc tư vấn"
            class="grid grid-cols-2 gap-0.5 rounded-button border border-ash bg-paper p-0.5">
            <button id="vtv-seg-mine" type="button" role="tab"
              :aria-selected="listTab === 'mine'"
              aria-controls="vtv-list-panel"
              :tabindex="listTab === 'mine' ? 0 : -1"
              class="cursor-pointer rounded-input px-2 py-1 text-center text-micro font-semibold transition"
              :class="listTab === 'mine' ? 'bg-canvas text-charcoal shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="listTab = 'mine'"
              @keydown="onListTabKeydown">
              Đang giữ {{ listData.dangGiu.length }}
            </button>
            <button id="vtv-seg-wait" type="button" role="tab"
              :aria-selected="listTab === 'wait'"
              aria-controls="vtv-list-panel"
              :tabindex="listTab === 'wait' ? 0 : -1"
              class="cursor-pointer rounded-input px-2 py-1 text-center text-micro font-semibold transition"
              :class="listTab === 'wait' ? 'bg-canvas text-charcoal shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="listTab = 'wait'"
              @keydown="onListTabKeydown">
              Chờ nhận {{ listData.choNhan.length }}
            </button>
          </div>
        </div>

        <div id="vtv-list-panel" role="tabpanel"
          :aria-labelledby="listTab === 'mine' ? 'vtv-seg-mine' : 'vtv-seg-wait'"
          class="min-h-0 flex-1 overflow-y-auto">
          <p v-if="loading && !shownRows.length" class="px-4 py-8 text-center text-small text-fog">
            Đang tải danh sách việc…
          </p>
          <div v-else-if="listError" class="p-3">
            <UiAlert tone="error">{{ listError }}</UiAlert>
          </div>
          <p v-else-if="!shownRows.length" class="px-4 py-8 text-center text-small text-fog">
            {{ listTab === 'mine' ? 'Bạn chưa giữ khách nào.' : 'Không có khách đang chờ nhận.' }}
          </p>
          <ul v-else class="flex flex-col divide-y divide-ash">
            <li v-for="row in shownRows" :key="row.taskId || row.senderId">
              <button :id="row.taskId ? `vtv-row-${row.taskId}` : undefined" type="button"
                :aria-current="row.taskId === task.id ? 'true' : undefined"
                class="flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition focus-visible:-outline-offset-2"
                :class="row.taskId === task.id ? 'border-l-3 border-l-blue bg-blue-tint' : 'hover:bg-paper-soft'"
                @click="openTaskRow(row)">
                <span class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep" aria-hidden="true">
                  {{ initials(row.hoTen) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="flex items-baseline justify-between gap-2">
                    <span class="truncate text-small font-semibold text-charcoal">{{ row.hoTen }}</span>
                    <span class="shrink-0 text-micro tabular-nums text-fog">{{ phutTruoc(row.tinCuoiLuc || row.choTu) }}</span>
                  </span>
                  <span class="mt-0.5 block truncate text-micro text-steel">
                    {{ [row.sanPham, row.chiNhanh === 'Chưa rõ' ? '' : row.chiNhanh].filter(Boolean).join(' · ') || 'Khách tư vấn' }}
                  </span>
                  <span class="mt-1.5 inline-flex items-center">
                    <UiBadge :tone="nhanTrangThaiViec(row).tone">
                      <span class="inline-flex items-center gap-1">
                        <TruyenThongIcon :name="nhanTrangThaiViec(row).icon" size="xs" />
                        <span>{{ nhanTrangThaiViec(row).label }}</span>
                      </span>
                    </UiBadge>
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </div>

        <div class="shrink-0 border-t border-ash px-3.5 py-2.5">
          <UiButton variant="link" size="sm" @click="emit('back')">Quay lại danh sách việc</UiButton>
        </div>
      </section>

      <!-- Middle column (5/12): Chat + slim 4-step progress strip + composer -->
      <section class="flex max-h-side flex-col overflow-hidden lg:col-span-5" :class="card" aria-label="Cuộc trò chuyện với khách">
        <header class="flex shrink-0 flex-col gap-2.5 border-b border-ash px-4 py-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="flex min-w-0 items-center gap-2.5">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep" aria-hidden="true">
                {{ initials(hoTen) }}
              </span>
              <div class="min-w-0">
                <h2 class="truncate text-body font-semibold text-charcoal">{{ hoTen }}</h2>
                <div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-micro text-steel">
                  <span>{{ nguonKenh }}</span>
                  <template v-if="sanPham || chiNhanh">
                    <span aria-hidden="true">·</span>
                    <span>{{ [sanPham, chiNhanh].filter(Boolean).join(' · ') }}</span>
                  </template>
                  <span aria-hidden="true">·</span>
                  <span>SĐT:</span>
                  <template v-if="editingSdt && toiGiu">
                    <input id="vtv-sdt-input" :value="sdtDraft" type="tel" maxlength="30" :class="input"
                      aria-label="Số điện thoại khách"
                      class="h-7 w-32 px-2 text-micro" placeholder="Nhập SĐT…"
                      @input="sdtDraft = ($event.target as HTMLInputElement).value"
                      @keyup.enter="saveSdt"
                      @keydown.esc.stop="editingSdt = false" />
                    <UiButton id="vtv-save-sdt" size="sm" variant="link" :disabled="savingSdt" @click="saveSdt">Lưu</UiButton>
                    <UiButton size="sm" variant="link" :disabled="savingSdt" @click="editingSdt = false">Hủy</UiButton>
                  </template>
                  <template v-else>
                    <span :class="sdt ? 'font-medium tabular-nums text-charcoal' : 'text-fog'">{{ sdt || 'chưa có' }}</span>
                    <button v-if="toiGiu && detail?.khach?.id" id="vtv-edit-sdt" type="button"
                      :aria-label="sdt ? 'Sửa số điện thoại' : 'Thêm số điện thoại'"
                      class="inline-flex min-h-6 min-w-6 cursor-pointer items-center justify-center rounded-input px-1.5 font-medium text-blue hover:underline"
                      @click="startEditSdt">
                      {{ sdt ? 'sửa' : 'thêm' }}
                    </button>
                  </template>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <span v-if="assignee"
                class="inline-flex items-center gap-1 rounded-pill border border-ash bg-paper px-2.5 py-0.5 text-micro font-semibold text-steel">
                <TruyenThongIcon name="pause" size="xs" />
                <span>Trả lời tự động tạm dừng</span>
              </span>
              <UiBadge v-else-if="!loading || detail !== null" tone="wait">Chưa ai nhận</UiBadge>
              <UiButton v-if="toiGiu" id="vtv-bo-nhan" size="sm" variant="link" :disabled="unclaiming || !!busy"
                @click="unclaimTask">
                Bỏ nhận
              </UiButton>
            </div>
          </div>

          <!-- Slim 4-step flow strip -->
          <ol class="flex items-center gap-1.5 text-micro" aria-label="Tiến độ xử lý">
            <template v-for="(st, idx) in FLOW_STEPS" :key="st.num">
              <li v-if="idx > 0" class="h-0.5 flex-1" :class="st.state === 'todo' ? 'bg-ash' : 'bg-green'" aria-hidden="true"></li>
              <li class="inline-flex items-center gap-1 font-semibold"
                :class="st.state === 'done' ? 'text-green' : st.state === 'cur' ? 'text-blue-deep' : 'text-fog'"
                :aria-current="st.state === 'cur' ? 'step' : undefined">
                <span class="flex size-4 items-center justify-center rounded-pill text-label"
                  :class="st.state === 'done' ? 'border border-green bg-green-tint' : st.state === 'cur' ? 'bg-blue font-bold text-canvas' : 'border border-ash bg-canvas'">
                  <TruyenThongIcon v-if="st.state === 'done'" name="check" size="xs" />
                  <template v-else>{{ st.num }}</template>
                </span>
                <span>{{ st.label }}</span>
              </li>
            </template>
          </ol>
        </header>

        <!-- Chat history -->
        <div ref="chatLogRef" class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-paper-soft p-4">
          <div v-if="loading && !messages.length" class="my-auto inline-flex items-center justify-center gap-2 py-8 text-small text-fog">
            <TruyenThongIcon name="loader" size="sm" class="animate-spin text-blue" />
            <span>Đang tải tin nhắn…</span>
          </div>
          <p v-else-if="!messages.length" class="my-auto py-8 text-center text-small text-fog">
            Chưa có tin nhắn trên kênh.
          </p>

          <template v-for="m in messages" :key="m.id">
            <!-- Incoming customer bubble -->
            <div v-if="m.chieu === 'vao'" class="flex max-w-sm flex-col items-start gap-0.5 self-start">
              <div class="rounded-card border border-ash bg-canvas px-3 py-2 text-small text-charcoal">
                <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
              </div>
              <span class="text-micro text-fog">Khách · {{ dateTime(m.tao_luc) }}</span>
            </div>

            <!-- Blocked reply by compliance rules -->
            <div v-else-if="isBlockedMessage(m)" class="flex max-w-sm flex-col items-end gap-0.5 self-end">
              <div class="rounded-card border border-dashed border-red bg-canvas px-3 py-2 text-small text-steel">
                <p class="whitespace-pre-line wrap-anywhere">Bị giữ lại: “{{ m.noi_dung }}”</p>
              </div>
              <span class="inline-flex flex-wrap items-center justify-end gap-1 text-micro text-red">
                <TruyenThongIcon name="shield" size="xs" />
                <span>Quy chế chặn</span>
                <template v-if="m.canh_bao?.[0]?.lyDo">
                  <span aria-hidden="true">·</span>
                  <span>{{ m.canh_bao[0].lyDo }}</span>
                </template>
              </span>
            </div>

            <!-- Staff reply -->
            <div v-else-if="isStaffMessage(m)" class="flex max-w-sm flex-col items-end gap-0.5 self-end">
              <div class="rounded-card bg-blue px-3 py-2 text-small text-canvas">
                <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
              </div>
              <span class="text-micro text-fog">{{ m.sender_name }} · {{ dateTime(m.tao_luc) }}</span>
            </div>

            <!-- Automated reply (with optional EKG evidence pill) -->
            <div v-else class="flex max-w-sm flex-col items-end gap-0.5 self-end">
              <div class="rounded-card border border-blue-tint bg-blue-tint px-3 py-2 text-small text-charcoal">
                <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
              </div>
              <div class="flex flex-wrap items-center justify-end gap-1.5 text-micro text-fog">
                <span v-if="hasEkgEvidence(m)"
                  class="inline-flex items-center gap-1 rounded-input border border-blue-tint bg-canvas px-1.5 py-0.5 text-micro font-medium text-blue-deep">
                  <TruyenThongIcon name="database" size="xs" />
                  <span>EKG{{ sanPham ? ` · ${sanPham}` : '' }}</span>
                </span>
                <span>{{ autoReplyLabel(m) }} · {{ dateTime(m.tao_luc) }}</span>
              </div>
            </div>
          </template>

          <!-- System routing & holder chips -->
          <div v-if="chiNhanh || detail?.row?.nhom?.length"
            class="inline-flex items-center gap-1.5 self-center rounded-pill border border-ash bg-canvas px-3 py-1 text-micro text-steel">
            <TruyenThongIcon name="branch" size="xs" />
            <span>
              Luật chia khách: {{ chiNhanh || 'Mặc định' }} → {{ detail?.row?.nhom?.join(', ') || task.name }}
            </span>
          </div>
          <div v-if="toiGiu"
            class="inline-flex items-center gap-1.5 self-center rounded-pill border border-ash bg-canvas px-3 py-1 text-micro text-steel">
            <TruyenThongIcon name="user" size="xs" />
            <span>Bạn đang giữ khách này</span>
          </div>
        </div>

        <!-- Composer -->
        <div class="flex shrink-0 flex-col gap-2 border-t border-ash bg-canvas p-3">
          <UiAlert v-if="sendError" tone="error">{{ sendError }}</UiAlert>
          <UiAlert v-if="actionError" tone="error">{{ actionError }}</UiAlert>

          <div v-if="!assignee && (!loading || detail !== null)"
            class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-blue-tint bg-blue-tint px-3 py-2">
            <span class="inline-flex items-center gap-1.5 text-small text-charcoal">
              <TruyenThongIcon name="hand" size="sm" class="text-blue" />
              <span>Chưa có tư vấn viên nhận khách này.</span>
            </span>
            <UiButton id="vtv-nhan-khach" size="sm" variant="primary" :disabled="claiming || !!busy" @click="claimTask">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="claiming ? 'loader' : 'hand'" size="xs" :class="claiming ? 'animate-spin' : ''" />
                <span>{{ claiming ? 'Đang nhận…' : 'Nhận khách' }}</span>
              </span>
            </UiButton>
          </div>

          <div v-else-if="nguoiKhacGiu"
            class="flex items-center gap-2 rounded-button border border-ash bg-paper-soft px-3 py-2 text-small text-steel">
            <TruyenThongIcon name="lock" size="sm" />
            <span><strong>{{ assignee }}</strong> đang giữ khách. Chỉ người đang giữ mới gửi được tin nhắn.</span>
          </div>

          <textarea id="vtv-composer" :value="draft" rows="2" maxlength="1000" :class="textarea"
            :disabled="!toiGiu || sending || !!busy"
            :placeholder="toiGiu ? `Trả lời ${hoTen}…` : 'Nhận khách để mở ô trả lời…'"
            aria-label="Nội dung trả lời khách"
            @input="draft = ($event.target as HTMLTextAreaElement).value"
            @keydown.enter.exact.prevent="sendMessage"
            @keydown.ctrl.enter.prevent="sendMessage"></textarea>

          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-micro text-fog">Chỉ người đang giữ khách mới gửi được</span>
            <UiButton id="vtv-gui" size="sm" variant="primary"
              :disabled="!toiGiu || !draft.trim() || sending || !!busy" @click="sendMessage">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="sending ? 'loader' : 'send'" size="xs" :class="sending ? 'animate-spin' : ''" />
                <span>{{ sending ? 'Đang gửi…' : 'Gửi' }}</span>
              </span>
            </UiButton>
          </div>
        </div>
      </section>

      <!-- Right column (4/12): Tabs Hỗ trợ / Thông tin khách / Chăm sóc + Decision footer -->
      <aside class="flex max-h-side flex-col overflow-hidden lg:col-span-4" :class="card" aria-label="Hỗ trợ và quyết định tư vấn">
        <h2 class="sr-only">Hỗ trợ tư vấn</h2>
        <div role="tablist" aria-label="Thông tin hỗ trợ" class="flex shrink-0 gap-4 border-b border-ash px-4">
          <button id="vtv-tab-ho-tro" type="button" role="tab"
            :aria-selected="rightTab === 'ho-tro'" aria-controls="vtv-panel-ho-tro"
            :tabindex="rightTab === 'ho-tro' ? 0 : -1"
            class="cursor-pointer border-b-2 py-2.5 text-small font-semibold transition"
            :class="rightTab === 'ho-tro' ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:text-charcoal'"
            @click="rightTab = 'ho-tro'"
            @keydown="onRightTabKeydown">
            Hỗ trợ
          </button>
          <button id="vtv-tab-khach" type="button" role="tab"
            :aria-selected="rightTab === 'khach'" aria-controls="vtv-panel-khach"
            :tabindex="rightTab === 'khach' ? 0 : -1"
            class="cursor-pointer border-b-2 py-2.5 text-small font-semibold transition"
            :class="rightTab === 'khach' ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:text-charcoal'"
            @click="rightTab = 'khach'"
            @keydown="onRightTabKeydown">
            Thông tin khách
          </button>
          <button id="vtv-tab-cham-soc" type="button" role="tab"
            :aria-selected="rightTab === 'cham-soc'" aria-controls="vtv-panel-cham-soc"
            :tabindex="rightTab === 'cham-soc' ? 0 : -1"
            class="cursor-pointer border-b-2 py-2.5 text-small font-semibold transition"
            :class="rightTab === 'cham-soc' ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:text-charcoal'"
            @click="rightTab = 'cham-soc'"
            @keydown="onRightTabKeydown">
            Chăm sóc
          </button>
        </div>

        <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          <!-- Tab 1: Hỗ trợ (kept mounted via hidden so switching tabs preserves TroLyHoTro state & avoids re-fetching /goi-y) -->
          <div id="vtv-panel-ho-tro" role="tabpanel" aria-labelledby="vtv-tab-ho-tro" :hidden="rightTab !== 'ho-tro'">
            <TroLyHoTro
              :sender-id="senderId"
              :task-id="task.id"
              :ly-do="lyDo"
              :ho-ten="hoTen"
              :san-pham="sanPham"
              :chi-nhanh="chiNhanh"
              :sdt="sdt"
              :tin-cuoi="tinCuoi"
              :messages="messages"
              :can-use-reply="toiGiu"
              :call-api="props.callApi"
              @use-reply="applySuggestion" />
          </div>

          <!-- Tab 2: Thông tin khách -->
          <div id="vtv-panel-khach" role="tabpanel" aria-labelledby="vtv-tab-khach" :hidden="rightTab !== 'khach'" class="flex flex-col gap-3">
            <dl class="grid grid-cols-3 gap-x-2 gap-y-2 text-small">
              <dt class="text-fog">Khách hàng</dt>
              <dd class="col-span-2 font-semibold text-charcoal wrap-anywhere">{{ hoTen }}</dd>
              <dt class="text-fog">SĐT</dt>
              <dd class="col-span-2 font-medium tabular-nums text-charcoal">{{ sdt || 'Chưa có' }}</dd>
              <dt class="text-fog">Quan tâm</dt>
              <dd class="col-span-2 font-medium text-charcoal wrap-anywhere">{{ sanPham || 'Chưa rõ' }}</dd>
              <dt class="text-fog">Chi nhánh</dt>
              <dd class="col-span-2 font-medium text-charcoal">{{ chiNhanh || 'Chưa rõ' }}</dd>
              <dt class="text-fog">Kênh</dt>
              <dd class="col-span-2 font-medium text-charcoal">{{ nguonKenh }}</dd>
              <dt class="text-fog">Người giữ</dt>
              <dd class="col-span-2 font-medium text-charcoal">{{ assignee || (!loading || detail !== null ? 'Chưa ai nhận' : 'Đang tải…') }}</dd>
              <template v-if="nhuCau">
                <dt class="text-fog">Nhu cầu</dt>
                <dd class="col-span-2 text-steel wrap-anywhere">{{ nhuCau }}</dd>
              </template>
            </dl>

            <section v-if="matchedEkg" class="flex flex-col gap-1.5 rounded-card border border-ash bg-paper-soft p-3 text-small">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1.5 text-micro font-bold text-blue-deep uppercase">
                  <TruyenThongIcon name="database" size="xs" />
                  <span>Căn cứ EKG</span>
                </span>
                <span v-if="matchedEkg.giaHienThi" class="font-bold tabular-nums text-charcoal">{{ matchedEkg.giaHienThi }}</span>
              </div>
              <p class="font-semibold text-charcoal">{{ matchedEkg.ten }}</p>
              <p v-if="matchedEkg.uuDai" class="text-micro text-steel">Ưu đãi: {{ matchedEkg.uuDai }}</p>
              <p v-if="matchedEkg.chiNhanh" class="text-micro text-steel">Khu vực: {{ matchedEkg.chiNhanh }}</p>
              <p v-if="matchedEkg.hotline" class="text-micro tabular-nums text-fog">Hotline: {{ matchedEkg.hotline }}</p>
            </section>
          </div>

          <!-- Tab 3: Chăm sóc (automatic schedule status + stop control) -->
          <div id="vtv-panel-cham-soc" role="tabpanel" aria-labelledby="vtv-tab-cham-soc" :hidden="rightTab !== 'cham-soc'" class="flex flex-col gap-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-micro text-fog">
                Chăm sóc chạy hoàn toàn tự động theo khung 24 giờ và tự dừng khi có tư vấn viên giữ khách.
              </p>
              <UiButton v-if="hasActiveNurture" id="vtv-nurture-stop" size="sm" variant="link-danger"
                :disabled="isStoppingNurture || !canStopNurture || !!busy"
                :title="!canStopNurture ? `${assignee} đang phụ trách khách này, bạn không thể dừng lịch chăm sóc` : undefined"
                @click="stopNurture">
                {{ isStoppingNurture ? 'Đang dừng…' : 'Dừng chăm sóc' }}
              </UiButton>
            </div>
            <p v-if="!lich.length" class="rounded-card border border-ash bg-paper-soft p-3 text-small text-fog">
              Chưa có bước chăm sóc tự động nào cho khách này.
            </p>
            <ol v-else class="flex flex-col gap-2">
              <li v-for="step in lich" :key="step.id"
                class="flex items-start gap-2.5 rounded-button border border-ash bg-paper-soft p-2.5 text-micro">
                <span class="mt-1 size-2 shrink-0 rounded-pill"
                  :class="TRANG_THAI_CHAM_SOC[step.trang_thai]?.dot ?? 'bg-smoke'" aria-hidden="true"></span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-charcoal">{{ step.tieu_de }}</span>
                    <UiBadge :tone="TRANG_THAI_CHAM_SOC[step.trang_thai]?.tone ?? 'neutral'">
                      {{ TRANG_THAI_CHAM_SOC[step.trang_thai]?.label ?? step.trang_thai }}
                    </UiBadge>
                  </div>
                  <p class="mt-0.5 text-fog">{{ LOAI_CHAM_SOC[step.loai] || step.loai }} · {{ dateTime(step.gui_luc) }}</p>
                  <p v-if="step.ket_qua" class="mt-0.5 text-steel">{{ step.ket_qua }}</p>
                </div>
              </li>
            </ol>
          </div>
        </div>

        <!-- Decision footer -->
        <footer class="flex shrink-0 flex-col gap-2 border-t border-ash bg-canvas p-3">
          <UiAlert v-if="task.ownRequest" tone="wait">
            Bạn là người tạo việc này nên không thể tự chốt. Đồng nghiệp trong nhóm sẽ xử lý.
          </UiAlert>
          <input id="vtv-comment" :value="decisionComment" type="text" maxlength="400" :class="input"
            :disabled="!toiGiu || !!deciding || !!busy || task.ownRequest"
            placeholder="Ghi chú quyết định (không bắt buộc)…"
            aria-label="Ghi chú quyết định"
            @input="decisionComment = ($event.target as HTMLInputElement).value" />
          <p class="text-micro text-fog">Chọn <strong class="text-charcoal">Hẹn lại</strong> để tự động chăm sóc tiếp theo lịch 14 ngày.</p>
          <div class="flex flex-wrap items-center justify-end gap-1.5">
            <UiButton id="vtv-btn-hen-lai" size="sm"
              title="Đóng lượt này và bật lịch chăm sóc tự động 14 ngày"
              :disabled="!toiGiu || !!deciding || !!busy || task.ownRequest"
              @click="submitDecision('hen-lai')">
              <span class="inline-flex items-center gap-1">
                <TruyenThongIcon :name="deciding === 'hen-lai' ? 'loader' : 'repeat'" size="xs"
                  :class="deciding === 'hen-lai' ? 'animate-spin' : ''" />
                <span>Hẹn lại</span>
              </span>
            </UiButton>
            <UiButton id="vtv-btn-khong-tiep-tuc" size="sm"
              :disabled="!toiGiu || !!deciding || !!busy || task.ownRequest"
              @click="submitDecision('khong-tiep-tuc')">
              <span class="inline-flex items-center gap-1">
                <TruyenThongIcon :name="deciding === 'khong-tiep-tuc' ? 'loader' : 'x'" size="xs"
                  :class="deciding === 'khong-tiep-tuc' ? 'animate-spin' : ''" />
                <span>Không tiếp tục</span>
              </span>
            </UiButton>
            <UiButton id="vtv-btn-chot" size="sm" variant="primary"
              :disabled="!toiGiu || !!deciding || !!busy || task.ownRequest"
              @click="submitDecision('chot')">
              <span class="inline-flex items-center gap-1">
                <TruyenThongIcon :name="deciding === 'chot' ? 'loader' : 'check'" size="xs"
                  :class="deciding === 'chot' ? 'animate-spin' : ''" />
                <span>Chốt</span>
              </span>
            </UiButton>
          </div>
        </footer>
      </aside>
    </div>
  </div>
</template>
