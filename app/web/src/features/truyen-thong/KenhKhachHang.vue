<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- AI Customer Channel main page: Conversations & Posts tables with sliding right detail panel. -->
<script setup lang="ts">
import { ref, computed, watch, inject, nextTick, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import BangHoiThoai from './BangHoiThoai.vue'
import BangBaiDang from './BangBaiDang.vue'
import KhungChiTiet from './KhungChiTiet.vue'
import {
  buildTuVanOptions,
  nextRovingIndex,
  type BaiTruyenThongItem,
  type CauHinhResponse,
  type HoiThoaiListResponse,
  type HoiThoaiListRow,
  type HoiThoaiNhom,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TabKey = 'hoi-thoai' | 'bai-dang'
type ScopeFilter = 'all' | 'mine'
type PostFilter = 'all' | 'cho-duyet' | 'da-dang' | 'nhap'

const EMPTY_NHOM: HoiThoaiNhom = { choNguoi: [], dangTuVan: [], chamSoc: [], tuDong: [] }
const POST_FILTERS: ReadonlyArray<{ id: PostFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'cho-duyet', label: 'Chờ duyệt' },
  { id: 'da-dang', label: 'Đã đăng' },
  { id: 'nhap', label: 'Nháp' },
]

const props = defineProps({
  cfgData: { type: Object as PropType<CauHinhResponse | null>, default: null },
  posts: { type: Array as PropType<BaiTruyenThongItem[] | null>, default: null },
  postsError: { type: String, default: '' },
  managed: { type: Boolean, default: false },
  activeTab: { type: String as PropType<TabKey>, default: 'hoi-thoai' },
  initialSenderId: { type: String, default: '' },
  refreshSignal: { type: Number, default: 0 },
  busy: { type: String, default: '' },
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const emit = defineEmits<{
  'update:activeTab': [tab: TabKey]
  'open-sandbox': []
  'open-studio': [post?: BaiTruyenThongItem]
  'posts-updated': [posts: BaiTruyenThongItem[]]
  'detail-closed': []
}>()

const navigate = inject(NAVIGATE, null)

const currentTab = ref<TabKey>(props.activeTab)
const localCfg = ref<CauHinhResponse | null>(null)
const localPosts = ref<BaiTruyenThongItem[]>([])
const hoiThoai = ref<HoiThoaiListResponse>({ laQuanLy: false, toi: '', nhom: EMPTY_NHOM })
const loadingConv = ref(false)
const loadingPosts = ref(false)
const convError = ref('')
const localPostsError = ref('')
const selectedSenderId = ref(props.initialSenderId || '')
const selectedPostId = ref('')
const convScope = ref<ScopeFilter>('all')
const convQuery = ref('')
const postFilter = ref<PostFilter>('all')
const claimingSenderId = ref('')
const reassigningSenderId = ref('')
const syncingFb = ref(false)
const detailRefreshTick = ref(0)
const thumbUrls = ref<Record<string, string>>({})

let pollTimer: ReturnType<typeof setInterval> | null = null
let unmounted = false
let lastTriggerId = ''
let lastTriggerEl: HTMLElement | null = null

const effectiveCfg = computed(() => props.cfgData ?? localCfg.value)
const effectivePosts = computed(() => props.posts ?? localPosts.value)
const effectivePostsError = computed(() => localPostsError.value || props.postsError)
const pageName = computed(() => effectiveCfg.value?.cauHinh.page_name || 'Fanpage chính thức')
const isLiveFb = computed(() => effectiveCfg.value?.cauHinh.che_do === 'facebook')
const coQuyenCauHinh = computed(() => Boolean(effectiveCfg.value?.coQuyenCauHinh))

const totalConversations = computed(() => {
  const n = hoiThoai.value.nhom
  return (n.choNguoi?.length ?? 0)
    + (n.dangTuVan?.length ?? 0)
    + (n.chamSoc?.length ?? 0)
    + (n.tuDong?.length ?? 0)
})

const allConvRows = computed<HoiThoaiListRow[]>(() => {
  const n = hoiThoai.value.nhom
  return [...(n.choNguoi ?? []), ...(n.dangTuVan ?? []), ...(n.chamSoc ?? []), ...(n.tuDong ?? [])]
})

const selectedConvRow = computed<HoiThoaiListRow | null>(() =>
  allConvRows.value.find((r) => r.senderId === selectedSenderId.value) ?? null,
)

const selectedPost = computed<BaiTruyenThongItem | null>(() =>
  effectivePosts.value.find((p) => p.id === selectedPostId.value) ?? null,
)

const postCounts = computed(() => ({
  all: effectivePosts.value.length,
  'cho-duyet': effectivePosts.value.filter((p) => p.trang_thai === 'cho-duyet').length,
  'da-dang': effectivePosts.value.filter((p) => p.trang_thai === 'da-dang').length,
  nhap: effectivePosts.value.filter((p) => p.trang_thai === 'nhap').length,
}))

const consultants = computed(() =>
  buildTuVanOptions({
    fromHoiThoai: hoiThoai.value.danhSachTuVan,
    fromConfig: effectiveCfg.value?.cauHinh.danh_sach_tu_van,
    defaultUser: effectiveCfg.value?.cauHinh.nguoi_nhan_mac_dinh,
    nhom: hoiThoai.value.nhom,
    toi: hoiThoai.value.toi,
  }),
)

const TABS: readonly TabKey[] = ['hoi-thoai', 'bai-dang']

function focusDetailPanel() {
  void nextTick(() => {
    const target = globalThis.document?.getElementById?.('kct-close')
      ?? globalThis.document?.getElementById?.('kct-panel')
    target?.focus?.()
  })
}

function switchTab(tab: TabKey) {
  if (currentTab.value === tab) return
  currentTab.value = tab
  lastTriggerId = ''
  lastTriggerEl = null
  selectedSenderId.value = ''
  selectedPostId.value = ''
  emit('update:activeTab', tab)
  if (tab === 'bai-dang' && effectivePosts.value.length) {
    void loadPostThumbs(effectivePosts.value)
  }
}

function onTabKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, TABS.indexOf(currentTab.value), TABS.length)
  if (nextIdx === null) return
  ev.preventDefault()
  const nextTab = TABS[nextIdx]
  switchTab(nextTab)
  void nextTick(() => {
    globalThis.document?.getElementById?.(`kkh-tab-${nextTab}`)?.focus?.()
  })
}

function closeDetail() {
  const had = Boolean(selectedSenderId.value || selectedPostId.value)
  const restoreId = lastTriggerId
  const restoreEl = lastTriggerEl
  lastTriggerId = ''
  lastTriggerEl = null
  selectedSenderId.value = ''
  selectedPostId.value = ''
  if (had) {
    emit('detail-closed')
    void nextTick(() => {
      const byId = restoreId ? globalThis.document?.getElementById?.(restoreId) : null
      if (byId && typeof byId.focus === 'function') {
        byId.focus()
      } else {
        restoreEl?.focus?.()
      }
    })
  }
}

function onSelectConversation(row: HoiThoaiListRow) {
  lastTriggerId = `bht-row-${row.senderId}`
  lastTriggerEl = (globalThis.document?.activeElement as HTMLElement | null) ?? null
  selectedSenderId.value = row.senderId
  focusDetailPanel()
}

function onSelectPost(post: BaiTruyenThongItem) {
  lastTriggerId = `bbd-row-${post.id}`
  lastTriggerEl = (globalThis.document?.activeElement as HTMLElement | null) ?? null
  selectedPostId.value = post.id
  focusDetailPanel()
}

function openConversationFromPost(senderId: string) {
  if (!senderId) return
  lastTriggerId = `bht-row-${senderId}`
  lastTriggerEl = null
  currentTab.value = 'hoi-thoai'
  selectedPostId.value = ''
  selectedSenderId.value = senderId
  emit('update:activeTab', 'hoi-thoai')
  focusDetailPanel()
}

function revokeThumbs() {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const u of Object.values(thumbUrls.value)) URL.revokeObjectURL(u)
  }
  thumbUrls.value = {}
}

async function loadPostThumbs(list: BaiTruyenThongItem[]) {
  if (unmounted || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
  const targets = list.filter((p) => p.poster_key && !thumbUrls.value[p.id]).slice(0, 12)
  await Promise.all(targets.map(async (p) => {
    try {
      const blob = await props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(p.id)}/anh`, { raw: true })
      if (!unmounted && blob) thumbUrls.value = { ...thumbUrls.value, [p.id]: URL.createObjectURL(blob) }
    } catch { /* keep icon fallback */ }
  }))
}

async function loadConversations(silent = false) {
  if (!silent) {
    loadingConv.value = true
    convError.value = ''
  }
  try {
    const res = await props.callApi<HoiThoaiListResponse>('/truyen-thong/hoi-thoai')
    if (res && res.nhom) {
      hoiThoai.value = {
        laQuanLy: Boolean(res.laQuanLy),
        toi: String(res.toi ?? ''),
        nhom: {
          choNguoi: Array.isArray(res.nhom.choNguoi) ? res.nhom.choNguoi : [],
          dangTuVan: Array.isArray(res.nhom.dangTuVan) ? res.nhom.dangTuVan : [],
          chamSoc: Array.isArray(res.nhom.chamSoc) ? res.nhom.chamSoc : [],
          tuDong: Array.isArray(res.nhom.tuDong) ? res.nhom.tuDong : [],
        },
        danhSachTuVan: res.danhSachTuVan,
      }
      convError.value = ''
    }
  } catch (e) {
    if (!silent) {
      convError.value = (e as Error)?.message || 'Chưa tải được danh sách hội thoại.'
    }
  } finally {
    if (!silent) loadingConv.value = false
  }
}

async function loadPosts(silent = false) {
  if (!silent) {
    loadingPosts.value = true
    localPostsError.value = ''
  }
  try {
    const list = await props.callApi<BaiTruyenThongItem[]>('/truyen-thong/bai')
    if (Array.isArray(list)) {
      localPosts.value = list
      localPostsError.value = ''
      emit('posts-updated', list)
      if (currentTab.value === 'bai-dang') void loadPostThumbs(list)
    }
  } catch (e) {
    if (!silent) {
      localPostsError.value = (e as Error)?.message || 'Chưa tải được danh sách bài đăng.'
    }
  } finally {
    if (!silent) loadingPosts.value = false
  }
}

async function loadInitial() {
  const jobs: Promise<unknown>[] = [loadConversations(false)]
  if (!props.managed && !props.cfgData) {
    jobs.push(
      props.callApi<CauHinhResponse>('/truyen-thong/cau-hinh')
        .then((res) => { if (!unmounted && res?.cauHinh) localCfg.value = res })
        .catch(() => {}),
    )
  }
  if (!props.managed && !props.posts) {
    jobs.push(loadPosts(false))
  } else if (props.posts && currentTab.value === 'bai-dang') {
    void loadPostThumbs(props.posts)
  }
  await Promise.all(jobs)
}

async function handleClaim(row: HoiThoaiListRow) {
  if (claimingSenderId.value || props.busy) return
  claimingSenderId.value = row.senderId
  try {
    const res = await props.callApi<{ taskId?: string; processInstanceId?: string }>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(row.senderId)}/nhan`,
      { method: 'POST', body: {} },
    )
    toast({ title: `Đã nhận khách ${row.hoTen}` })
    await loadConversations(true)
    detailRefreshTick.value++
    if (res?.taskId) {
      navigate?.('task', { id: res.taskId })
    }
  } catch (e) {
    const msg = (e as Error)?.message || 'Khách này đã có người khác nhận.'
    toast({ title: msg, tone: 'bad' })
    await loadConversations(true)
    detailRefreshTick.value++
  } finally {
    claimingSenderId.value = ''
  }
}

function handleOpenTask(taskId: string) {
  if (!taskId) return
  navigate?.('task', { id: taskId })
}

async function handleReassign(payload: { senderId: string; toUser: string }) {
  if (!hoiThoai.value.laQuanLy || reassigningSenderId.value || props.busy) return
  reassigningSenderId.value = payload.senderId
  try {
    await props.callApi(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(payload.senderId)}/giao`,
      { method: 'POST', body: { toUser: payload.toUser } },
    )
    const label = consultants.value.find((c) => c.username === payload.toUser)?.label || payload.toUser
    toast({ title: `Đã giao khách cho ${label}` })
    await loadConversations(true)
    detailRefreshTick.value++
  } catch (e) {
    toast({ title: (e as Error)?.message || 'Chưa giao lại được khách này.', tone: 'bad' })
    await loadConversations(true)
  } finally {
    reassigningSenderId.value = ''
  }
}

async function handleSyncFacebook() {
  if (syncingFb.value || props.busy) return
  syncingFb.value = true
  try {
    const res = await props.callApi<{ thongBao?: string }>('/truyen-thong/dong-bo', { method: 'POST', body: {} })
    toast({ title: res?.thongBao || 'Đã đồng bộ tương tác Facebook' })
    await Promise.all([loadConversations(true), loadPosts(true)])
  } catch (e) {
    toast({ title: (e as Error)?.message || 'Chưa đồng bộ được lúc này.', tone: 'bad' })
  } finally {
    syncingFb.value = false
  }
}

function onKeydown(ev: KeyboardEvent) {
  if (ev.key !== 'Escape' || ev.defaultPrevented) return
  if (globalThis.document?.querySelector?.('[role="dialog"], [role="alertdialog"], #tro-ly-noi')) return
  const activeTag = (globalThis.document?.activeElement as { tagName?: string } | null)?.tagName
  if (activeTag === 'SELECT') return
  if (selectedSenderId.value || selectedPostId.value) {
    closeDetail()
  }
}

watch(() => props.activeTab, (tab) => {
  if (tab !== currentTab.value) {
    currentTab.value = tab
    selectedSenderId.value = ''
    selectedPostId.value = ''
    if (tab === 'bai-dang' && effectivePosts.value.length) void loadPostThumbs(effectivePosts.value)
  }
})

watch(() => props.initialSenderId, (sid) => {
  if (sid) {
    currentTab.value = 'hoi-thoai'
    selectedPostId.value = ''
    selectedSenderId.value = sid
  }
})

watch(() => props.refreshSignal, () => {
  void loadConversations(true)
  if (!props.managed && !props.posts) void loadPosts(true)
  detailRefreshTick.value++
})

watch(() => props.posts, (list) => {
  if (list && currentTab.value === 'bai-dang') void loadPostThumbs(list)
})

onMounted(() => {
  void loadInitial()
  globalThis.window?.addEventListener?.('keydown', onKeydown)
  pollTimer = setInterval(() => {
    void loadConversations(true)
    if (selectedSenderId.value) detailRefreshTick.value++
  }, 20_000)
  ;(pollTimer as unknown as { unref?: () => void })?.unref?.()
})

onBeforeUnmount(() => {
  unmounted = true
  globalThis.window?.removeEventListener?.('keydown', onKeydown)
  if (pollTimer) clearInterval(pollTimer)
  revokeThumbs()
})
</script>

<template>
  <div id="kkh-root" class="flex flex-col gap-4">
    <!-- Top Header Bar -->
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h2 class="font-display text-heading font-bold text-charcoal">Kênh khách hàng</h2>
        <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-small text-steel">
          <span>{{ pageName }}</span>
          <span aria-hidden="true">·</span>
          <button v-if="coQuyenCauHinh" type="button"
            class="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
            :class="isLiveFb ? 'text-green' : 'text-amber'"
            title="Mở Cài đặt để đổi chế độ kênh"
            @click="navigate?.('settings')">
            <TruyenThongIcon :name="isLiveFb ? 'globe' : 'flask'" size="xs" />
            <span>{{ isLiveFb ? 'Facebook thật' : 'Sandbox' }}</span>
          </button>
          <span v-else class="inline-flex items-center gap-1 font-semibold" :class="isLiveFb ? 'text-green' : 'text-amber'">
            <TruyenThongIcon :name="isLiveFb ? 'globe' : 'flask'" size="xs" />
            <span>{{ isLiveFb ? 'Facebook thật' : 'Sandbox' }}</span>
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <UiButton id="kkh-btn-sandbox" size="sm" :disabled="!!busy" @click="emit('open-sandbox')">
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="messages-square" size="xs" />
            <span>Thử chat</span>
          </span>
        </UiButton>
        <UiButton id="kkh-btn-soan" size="sm" variant="primary" :disabled="!!busy" @click="emit('open-studio')">
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="plus" size="xs" />
            <span>Soạn bài mới</span>
          </span>
        </UiButton>
      </div>
    </div>

    <!-- 2 Tabs: Hội thoại (default) & Bài đăng -->
    <div role="tablist" aria-label="Mục Kênh khách hàng" class="flex items-center gap-5 border-b border-ash">
      <button id="kkh-tab-hoi-thoai" type="button" role="tab"
        :aria-selected="currentTab === 'hoi-thoai'"
        aria-controls="kkh-wrap-hoi-thoai"
        :tabindex="currentTab === 'hoi-thoai' ? 0 : -1"
        class="inline-flex cursor-pointer items-center gap-2 border-b-2 py-2.5 text-small font-semibold transition"
        :class="currentTab === 'hoi-thoai' ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:text-charcoal'"
        @click="switchTab('hoi-thoai')"
        @keydown="onTabKeydown">
        <span>Hội thoại</span>
        <span class="rounded-pill border border-ash bg-paper-soft px-2 py-0.5 text-micro tabular-nums text-steel">
          {{ totalConversations }}
        </span>
      </button>

      <button id="kkh-tab-bai-dang" type="button" role="tab"
        :aria-selected="currentTab === 'bai-dang'"
        aria-controls="kkh-wrap-bai-dang"
        :tabindex="currentTab === 'bai-dang' ? 0 : -1"
        class="inline-flex cursor-pointer items-center gap-2 border-b-2 py-2.5 text-small font-semibold transition"
        :class="currentTab === 'bai-dang' ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:text-charcoal'"
        @click="switchTab('bai-dang')"
        @keydown="onTabKeydown">
        <span>Bài đăng</span>
        <span class="rounded-pill border border-ash bg-paper-soft px-2 py-0.5 text-micro tabular-nums text-steel">
          {{ effectivePosts.length }}
        </span>
      </button>
    </div>

    <!-- TAB 1: HỘI THOẠI -->
    <div v-if="currentTab === 'hoi-thoai'" id="kkh-wrap-hoi-thoai" role="tabpanel" aria-labelledby="kkh-tab-hoi-thoai"
      class="flex flex-col gap-3">
      <!-- Full-width conversation toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc hội thoại">
          <button id="bht-filter-all" type="button" :aria-pressed="convScope === 'all'"
            class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
            :class="convScope === 'all' ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
            @click="convScope = 'all'">
            Tất cả
          </button>
          <button id="bht-filter-mine" type="button" :aria-pressed="convScope === 'mine'"
            class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
            :class="convScope === 'mine' ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
            @click="convScope = 'mine'">
            Của nhóm tôi
          </button>
        </div>

        <label class="relative flex w-full min-w-0 items-center sm:w-64">
          <TruyenThongIcon name="search" size="xs" class="pointer-events-none absolute left-2.5 text-fog" />
          <input id="bht-search" v-model="convQuery" type="search" :class="input" class="h-8 pl-8 text-small"
            placeholder="Tìm khách, sản phẩm…" aria-label="Tìm khách hoặc sản phẩm" />
        </label>
      </div>

      <div :class="selectedSenderId ? 'grid gap-4 lg:grid-cols-12 lg:items-stretch' : 'block'">
        <div :class="selectedSenderId ? 'hidden min-w-0 lg:col-span-5 lg:flex lg:max-h-side lg:flex-col' : 'min-w-0'">
          <BangHoiThoai
            :nhom="hoiThoai.nhom"
            :la-quan-ly="hoiThoai.laQuanLy"
            :toi="hoiThoai.toi"
            :consultants="consultants"
            :selected-sender-id="selectedSenderId"
            :compact="Boolean(selectedSenderId)"
            :scope="convScope"
            :query="convQuery"
            hide-toolbar
            :claiming-sender-id="claimingSenderId"
            :reassigning-sender-id="reassigningSenderId"
            :loading="loadingConv"
            :error="convError"
            @select="onSelectConversation"
            @claim="handleClaim"
            @open-task="handleOpenTask"
            @reassign="handleReassign" />
        </div>

        <div v-if="selectedSenderId" class="min-w-0 lg:col-span-7 lg:flex lg:max-h-side lg:flex-col">
          <KhungChiTiet
            mode="hoi-thoai"
            :sender-id="selectedSenderId"
            :preview-row="selectedConvRow"
            :la-quan-ly="hoiThoai.laQuanLy"
            :toi="hoiThoai.toi"
            :consultants="consultants"
            :claiming="claimingSenderId === selectedSenderId"
            :reassigning="reassigningSenderId === selectedSenderId"
            :refresh-tick="detailRefreshTick"
            :call-api="callApi"
            @close="closeDetail"
            @claim="handleClaim"
            @open-task="handleOpenTask"
            @reassign="handleReassign"
            @nurture-updated="loadConversations(true)" />
        </div>
      </div>
    </div>

    <!-- TAB 2: BÀI ĐĂNG -->
    <div v-else id="kkh-wrap-bai-dang" role="tabpanel" aria-labelledby="kkh-tab-bai-dang"
      class="flex flex-col gap-3">
      <!-- Full-width posts toolbar -->
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái bài đăng">
          <button v-for="f in POST_FILTERS" :key="f.id" :id="`bbd-filter-${f.id}`" type="button"
            :aria-pressed="postFilter === f.id"
            class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
            :class="postFilter === f.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
            @click="postFilter = f.id">
            <span>{{ f.label }}</span>
            <span v-if="f.id !== 'all' && postCounts[f.id]" class="ml-1 tabular-nums opacity-80">{{ postCounts[f.id] }}</span>
          </button>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <UiButton v-if="isLiveFb" id="bbd-sync-fb" size="sm" :disabled="syncingFb" @click="handleSyncFacebook">
            <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
              <TruyenThongIcon name="refresh-cw" size="xs" :class="syncingFb ? 'animate-spin' : ''" />
              <span>{{ syncingFb ? 'Đang đồng bộ…' : 'Đồng bộ Facebook' }}</span>
            </span>
          </UiButton>
          <UiButton v-else-if="coQuyenCauHinh" size="sm" variant="link" @click="navigate?.('settings')">
            Kết nối Facebook thật
          </UiButton>
        </div>
      </div>

      <div :class="selectedPostId && selectedPost ? 'grid gap-4 lg:grid-cols-12 lg:items-stretch' : 'block'">
        <div :class="selectedPostId && selectedPost ? 'hidden min-w-0 lg:col-span-5 lg:flex lg:max-h-side lg:flex-col' : 'min-w-0'">
          <BangBaiDang
            :posts="effectivePosts"
            :thumb-urls="thumbUrls"
            :selected-post-id="selectedPostId"
            :compact="Boolean(selectedPostId && selectedPost)"
            :filter="postFilter"
            hide-toolbar
            :is-live-fb="isLiveFb"
            :co-quyen-cau-hinh="coQuyenCauHinh"
            :syncing="syncingFb"
            :loading="loadingPosts"
            :error="effectivePostsError"
            @select="onSelectPost"
            @sync="handleSyncFacebook"
            @open-settings="navigate?.('settings')" />
        </div>

        <div v-if="selectedPostId && selectedPost" class="min-w-0 lg:col-span-7 lg:flex lg:max-h-side lg:flex-col">
          <KhungChiTiet
            mode="bai-dang"
            :post="selectedPost"
            :page-name="pageName"
            :call-api="callApi"
            @close="closeDetail"
            @open-conversation="openConversationFromPost"
            @edit-in-studio="(p) => emit('open-studio', p)"
            @track="(pid) => navigate?.('track', { id: pid })"
            @post-updated="loadPosts(true)" />
        </div>
      </div>
    </div>
  </div>
</template>
