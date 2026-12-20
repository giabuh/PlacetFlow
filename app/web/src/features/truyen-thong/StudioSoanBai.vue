<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- 3-step Studio 2B composer: Step 1 EKG pick (Gộp 1 bài / Tách riêng), Step 2 idea & media, Step 3 live preview & submit. -->
<script setup lang="ts">
import { ref, computed, watch, inject, nextTick, onBeforeUnmount, type PropType } from 'vue'
import { api, stream, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { initials } from '../../layout/nav.ts'
import { card, input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import MediaAlbumGrid from './MediaAlbumGrid.vue'
import VideoAutoZoomPlayer from './VideoAutoZoomPlayer.vue'
import type { SseStreamLike } from '../ban-sao/stream.ts'
import {
  kiemSoatLabel,
  kiemSoatTone,
  nextRovingIndex,
  posterSourceCaption,
  postStatusBadge,
  readAgentStream,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
  type CauHinhResponse,
  type MediaAttachmentItem,
  type PhuongAnKey,
  type SanPhamTriThuc,
  type SseBuocEvent,
  type VideoAiMeta,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type StreamApi = (path: string, opts?: { signal?: AbortSignal }) => Promise<SseStreamLike | null>

const props = defineProps({
  cfgData: { type: Object as PropType<CauHinhResponse | null>, default: null },
  initialPost: { type: Object as PropType<BaiTruyenThongItem | null>, default: null },
  busy: { type: String, default: '' },
  callApi: { type: Function as PropType<CallApi>, default: api },
  streamApi: { type: Function as PropType<StreamApi>, default: stream },
})

const emit = defineEmits<{
  back: []
  saved: []
}>()

const navigate = inject(NAVIGATE, null)

const selectedIds = ref<string[]>([])
const multiMode = ref<'gop' | 'tach'>('tach')
const idea = ref('')

const photoInputRef = ref<HTMLInputElement | null>(null)
const videoInputRef = ref<HTMLInputElement | null>(null)
const pendingPhotos = ref<MediaAttachmentItem[]>([])
const kemPosterAi = ref(true)
const pendingVideo = ref<MediaAttachmentItem | null>(null)
const pendingVideoDuration = ref<number | undefined>(undefined)
const uploadingMedia = ref(false)
const analyzingVideo = ref(false)
const mediaError = ref('')

const running = ref(false)
const genProgress = ref({ current: 0, total: 0 })
const currentStepText = ref('')
const streamError = ref('')

const drafts = ref<BaiTruyenThongRow[]>([])
const activeDraftIdx = ref(0)
const variantByDraft = ref<Record<string, PhuongAnKey>>({})
const posterUrls = ref<Record<string, string>>({})

const showEditNote = ref(false)
const editNote = ref('')
const regenMode = ref<'' | 'caption' | 'anh'>('')
const regenError = ref('')
const submitError = ref('')
const submitting = ref(false)

let streamCtrl: AbortController | null = null
let unmounted = false

const items = computed<SanPhamTriThuc[]>(() => props.cfgData?.nguon.items ?? [])
const selectedItems = computed<SanPhamTriThuc[]>(() => items.value.filter((it) => selectedIds.value.includes(it.id)))
const pageName = computed(() => props.cfgData?.cauHinh.page_name || 'Fanpage chính thức')
const isLiveFb = computed(() => props.cfgData?.cauHinh.che_do === 'facebook')
const defaultFbSkillMa = computed(() => {
  const fb = (props.cfgData?.skills ?? []).filter((s) => s.nen_tang === 'facebook')
  return (fb.find((s) => s.mac_dinh) ?? fb[0])?.ma || undefined
})

const isSplitMode = computed(() => selectedItems.value.length >= 2 && multiMode.value === 'tach')
const generateBtnLabel = computed(() => {
  if (pendingVideo.value) {
    return analyzingVideo.value ? 'Đang phân tích video…' : 'Phân tích video & tạo bài nháp'
  }
  if (running.value) {
    return genProgress.value.total > 1
      ? `Đang tạo bài ${genProgress.value.current}/${genProgress.value.total}…`
      : 'Đang tạo bài nháp…'
  }
  if (isSplitMode.value) return `Tạo ${selectedItems.value.length} bài nháp theo EKG`
  return 'Tạo bài nháp theo EKG'
})

const canGenerate = computed(() => (
  !running.value
  && !analyzingVideo.value
  && !props.busy
  && (Boolean(pendingVideo.value) || selectedItems.value.length > 0 || Boolean(idea.value.trim()))
))

const activeDraft = computed<BaiTruyenThongRow | null>(() => drafts.value[activeDraftIdx.value] ?? null)
const selectedVariant = computed<PhuongAnKey>({
  get() {
    const d = activeDraft.value
    if (!d) return 'A'
    return variantByDraft.value[d.id] ?? (d.phuong_an_chon === 'B' ? 'B' : 'A')
  },
  set(v) {
    const d = activeDraft.value
    if (!d) return
    variantByDraft.value = { ...variantByDraft.value, [d.id]: v }
  },
})

const activeText = computed(() => (
  selectedVariant.value === 'B' ? activeDraft.value?.ban_b ?? '' : activeDraft.value?.ban_a ?? ''
))
const activeCheck = computed(() => (
  selectedVariant.value === 'B' ? activeDraft.value?.kiem_soat?.B : activeDraft.value?.kiem_soat?.A
))
const canEditActive = computed(() => Boolean(activeDraft.value && activeDraft.value.trang_thai !== 'da-dang'))
const unsubmittedDrafts = computed(() => drafts.value.filter((d) => d.trang_thai === 'nhap'))

const MULTI_MODES = ['gop', 'tach'] as const
function onMultiModeKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, MULTI_MODES.indexOf(multiMode.value), MULTI_MODES.length, true)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = MULTI_MODES[nextIdx]
  multiMode.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`studio-mode-${next}`)?.focus?.()
  })
}

function selectDraftTab(idx: number) {
  activeDraftIdx.value = idx
  showEditNote.value = false
  regenError.value = ''
  submitError.value = ''
}

function onDraftTabKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, activeDraftIdx.value, drafts.value.length)
  if (nextIdx === null) return
  ev.preventDefault()
  selectDraftTab(nextIdx)
  void nextTick(() => {
    globalThis.document?.getElementById?.(`studio-draft-tab-${nextIdx}`)?.focus?.()
  })
}

const VARIANTS: readonly PhuongAnKey[] = ['A', 'B']
function onVariantKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, VARIANTS.indexOf(selectedVariant.value), VARIANTS.length, true)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = VARIANTS[nextIdx]
  selectedVariant.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`studio-variant-${next.toLowerCase()}`)?.focus?.()
  })
}

function toggleEditNote() {
  showEditNote.value = !showEditNote.value
  if (showEditNote.value) {
    void nextTick(() => {
      globalThis.document?.getElementById?.('studio-edit-note')?.focus?.()
    })
  }
}

function draftTabName(d: BaiTruyenThongRow, idx: number): string {
  const name = d.san_pham_snapshot?.[0]?.ten || d.brief || `Bài ${idx + 1}`
  return `${idx + 1}. ${name}`
}

function toggleItem(id: string) {
  if (running.value || analyzingVideo.value || props.busy) return
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function fillIdeaFromSelection() {
  const picked = selectedItems.value
  if (!picked.length) return
  const names = picked.map((i) => i.ten).join(' và ')
  const promo = picked[0].uuDai ? `, nhấn mạnh ${picked[0].uuDai}` : ''
  const loc = picked[0].chiNhanh ? ` tại ${picked[0].chiNhanh}` : ''
  idea.value = `Giới thiệu ${names}${promo}${loc}, mời khách nhắn tin tư vấn`
}

function revokePosters() {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const u of Object.values(posterUrls.value)) URL.revokeObjectURL(u)
  }
  posterUrls.value = {}
}

async function loadDraftPoster(baiId: string, version?: string | null) {
  if (unmounted || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
  try {
    const q = version ? `?v=${encodeURIComponent(version)}` : `?v=${Date.now()}`
    const blob = await props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(baiId)}/anh${q}`, { raw: true })
    if (unmounted || !blob) return
    const prev = posterUrls.value[baiId]
    if (prev && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(prev)
    posterUrls.value = { ...posterUrls.value, [baiId]: URL.createObjectURL(blob) }
  } catch { /* ignore poster blob fetch error */ }
}

function readVideoDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return resolve(undefined)
    }
    const objUrl = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'metadata'
    const done = (val?: number) => {
      URL.revokeObjectURL(objUrl)
      resolve(val && Number.isFinite(val) && val > 0 ? Math.round(val * 10) / 10 : undefined)
    }
    v.onloadedmetadata = () => done(v.duration)
    v.onerror = () => done(undefined)
    v.src = objUrl
  })
}

async function handlePhotoFiles(ev: Event) {
  const inputEl = ev.target as HTMLInputElement
  const files = Array.from(inputEl.files ?? [])
  inputEl.value = ''
  if (!files.length || uploadingMedia.value) return
  uploadingMedia.value = true
  mediaError.value = ''
  const attachDraftId = activeDraft.value && activeDraft.value.trang_thai !== 'da-dang' && !activeDraft.value.video_meta
    ? activeDraft.value.id
    : ''
  try {
    let added = 0
    for (const file of files.slice(0, 8)) {
      const qs = attachDraftId ? `?baiId=${encodeURIComponent(attachDraftId)}` : ''
      const res = await props.callApi<{ item: MediaAttachmentItem; bai?: BaiTruyenThongRow }>(
        `/truyen-thong/media/upload${qs}`,
        {
          method: 'POST',
          body: file,
          headers: {
            'Content-Type': file.type || 'image/jpeg',
            'X-File-Name': encodeURIComponent(file.name),
          },
        },
      )
      if (res.bai) {
        replaceDraft(res.bai)
      } else {
        pendingPhotos.value = [...pendingPhotos.value, res.item].slice(0, 8)
      }
      added++
    }
    if (added) {
      pendingVideo.value = null
      toast({ title: attachDraftId ? `Đã thêm ${added} ảnh thật vào bài viết` : `Đã tải lên ${added} ảnh thật` })
      if (attachDraftId) emit('saved')
    }
  } catch (e) {
    mediaError.value = (e as Error)?.message || 'Chưa tải lên được ảnh (chỉ nhận PNG/JPEG/WebP ≤ 10 MB).'
  } finally {
    uploadingMedia.value = false
  }
}

async function handleVideoFile(ev: Event) {
  const inputEl = ev.target as HTMLInputElement
  const file = inputEl.files?.[0]
  inputEl.value = ''
  if (!file || uploadingMedia.value) return
  uploadingMedia.value = true
  mediaError.value = ''
  try {
    const dur = await readVideoDuration(file)
    const res = await props.callApi<{ item: MediaAttachmentItem }>('/truyen-thong/media/upload', {
      method: 'POST',
      body: file,
      headers: {
        'Content-Type': file.type || 'video/mp4',
        'X-File-Name': encodeURIComponent(file.name),
      },
    })
    pendingVideo.value = res.item
    pendingVideoDuration.value = dur
    pendingPhotos.value = []
    toast({ title: `Đã tải lên video "${res.item.ten}"` })
  } catch (e) {
    mediaError.value = (e as Error)?.message || 'Chưa tải lên được video (chỉ nhận MP4/WebM/MOV ≤ 25 MB).'
  } finally {
    uploadingMedia.value = false
  }
}

function replaceDraft(updated: BaiTruyenThongRow) {
  const idx = drafts.value.findIndex((d) => d.id === updated.id)
  if (idx >= 0) {
    const next = [...drafts.value]
    next[idx] = updated
    drafts.value = next
  } else {
    drafts.value = [updated]
    activeDraftIdx.value = 0
  }
}

async function analyzeVideoAndCreatePost() {
  if (!pendingVideo.value || analyzingVideo.value || running.value) return
  analyzingVideo.value = true
  mediaError.value = ''
  streamError.value = ''
  submitError.value = ''
  currentStepText.value = 'Đang phân tích video và viết nội dung theo EKG…'
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow; videoMeta: VideoAiMeta }>('/truyen-thong/bai/tu-video', {
      method: 'POST',
      body: {
        videoItem: pendingVideo.value,
        brief: idea.value.trim() || undefined,
        sanPhamIds: selectedItems.value.map((i) => i.id),
        skillMa: defaultFbSkillMa.value,
        thoiLuongGiay: pendingVideoDuration.value,
      },
    })
    drafts.value = [res.bai]
    activeDraftIdx.value = 0
    variantByDraft.value = { [res.bai.id]: res.bai.phuong_an_chon === 'B' ? 'B' : 'A' }
    pendingVideo.value = null
    toast({ title: `Đã tạo bài nháp video kèm ${res.videoMeta.cues.length} mốc Auto-Zoom` })
    emit('saved')
  } catch (e) {
    mediaError.value = (e as Error)?.message || 'Chưa phân tích được video lúc này.'
  } finally {
    analyzingVideo.value = false
    currentStepText.value = ''
  }
}

function buildBriefFor(picked: SanPhamTriThuc[]): string {
  const note = idea.value.trim()
  if (picked.length === 1) {
    const sp = picked[0]
    if (note) return `${sp.ten} — ${note}`.slice(0, 600)
    const parts = [
      `Giới thiệu ${sp.ten}`,
      sp.uuDai ? `kèm ưu đãi ${sp.uuDai}` : '',
      sp.chiNhanh ? `tại ${sp.chiNhanh}` : '',
    ].filter(Boolean)
    return parts.join(' ').slice(0, 600)
  }
  if (note) return note.slice(0, 600)
  const names = picked.map((p) => p.ten).join(', ')
  return `Giới thiệu ${names} kèm ưu đãi hiện hành`.slice(0, 600)
}

async function generateOne(picked: SanPhamTriThuc[], signal: AbortSignal): Promise<BaiTruyenThongRow | null> {
  const briefText = buildBriefFor(picked)
  const { phienId } = await props.callApi<{ phienId: string; baiId: string }>('/truyen-thong/tao', {
    method: 'POST',
    body: {
      brief: briefText,
      sanPhamIds: picked.map((p) => p.id),
      nguonSlug: props.cfgData?.nguon.slug || props.cfgData?.cauHinh.nguon_slug,
      skillMa: defaultFbSkillMa.value,
      mediaItems: pendingPhotos.value.length ? pendingPhotos.value : undefined,
      kemPosterAi: kemPosterAi.value,
    },
  })

  let created: BaiTruyenThongRow | null = null
  const body = await props.streamApi(`/truyen-thong/phien/${encodeURIComponent(phienId)}/stream`, { signal })
  await readAgentStream(body, (ev) => {
    if (ev.event === 'buoc' && ev.data && typeof ev.data === 'object') {
      const step = ev.data as SseBuocEvent
      currentStepText.value = step.tomTat || step.nhan || ''
    } else if (ev.event === 'hoan-tat' && ev.data && typeof ev.data === 'object') {
      const bai = (ev.data as { bai?: BaiTruyenThongRow }).bai
      if (bai) created = bai
    } else if (ev.event === 'loi-phien') {
      throw new Error(String((ev.data as { message?: string })?.message || 'Phiên tạo bài gặp sự cố.'))
    }
  }, signal)
  return created
}

async function generateDrafts() {
  if (pendingVideo.value) {
    await analyzeVideoAndCreatePost()
    return
  }
  if (!canGenerate.value) return

  streamCtrl?.abort()
  streamCtrl = new AbortController()
  const signal = streamCtrl.signal

  const batches: SanPhamTriThuc[][] = isSplitMode.value
    ? selectedItems.value.map((sp) => [sp])
    : [selectedItems.value]

  running.value = true
  genProgress.value = { current: 1, total: batches.length }
  currentStepText.value = 'Đang đọc dữ liệu EKG và soạn nội dung…'
  streamError.value = ''
  regenError.value = ''
  submitError.value = ''
  showEditNote.value = false
  revokePosters()
  drafts.value = []
  activeDraftIdx.value = 0

  try {
    const createdList: BaiTruyenThongRow[] = []
    for (let i = 0; i < batches.length; i++) {
      if (signal.aborted) break
      genProgress.value = { current: i + 1, total: batches.length }
      const bai = await generateOne(batches[i], signal)
      if (bai) {
        createdList.push(bai)
        drafts.value = [...createdList]
        variantByDraft.value = {
          ...variantByDraft.value,
          [bai.id]: bai.phuong_an_chon === 'B' ? 'B' : 'A',
        }
        if (bai.poster_key) void loadDraftPoster(bai.id, bai.poster_key)
      }
    }
    pendingPhotos.value = []
    if (createdList.length) {
      activeDraftIdx.value = 0
      toast({
        title: createdList.length > 1
          ? `Đã tạo ${createdList.length} bài nháp riêng theo EKG`
          : 'Đã tạo bài nháp theo EKG',
      })
      emit('saved')
    }
  } catch (e) {
    if (!signal.aborted) {
      streamError.value = (e as Error)?.message || 'Chưa tạo được bài nháp lúc này, vui lòng thử lại.'
    }
  } finally {
    running.value = false
    currentStepText.value = ''
    genProgress.value = { current: 0, total: 0 }
  }
}

async function regenerateActive(mode: 'caption' | 'anh') {
  const cur = activeDraft.value
  if (!cur || regenMode.value || running.value) return
  regenMode.value = mode
  regenError.value = ''
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(cur.id)}/sua-ai`,
      { method: 'POST', body: { mucTieu: mode, gopY: editNote.value.trim() || undefined } },
    )
    replaceDraft(res.bai)
    if (mode === 'anh' && res.bai.poster_key) {
      await loadDraftPoster(res.bai.id, res.bai.poster_key)
    }
    editNote.value = ''
    showEditNote.value = false
    toast({ title: mode === 'caption' ? 'Đã cập nhật nội dung bài viết' : 'Đã vẽ lại banner mới' })
    emit('saved')
  } catch (e) {
    regenError.value = (e as Error)?.message || 'Chưa cập nhật được bài lúc này.'
  } finally {
    regenMode.value = ''
  }
}

async function submitOne(bai: BaiTruyenThongRow) {
  const variant = variantByDraft.value[bai.id] ?? (bai.phuong_an_chon === 'B' ? 'B' : 'A')
  const res = await props.callApi<{ baiId: string; processInstanceId: string }>(
    `/truyen-thong/bai/${encodeURIComponent(bai.id)}/trinh-duyet`,
    { method: 'POST', body: { phuongAnChon: variant } },
  )
  replaceDraft({
    ...bai,
    trang_thai: 'cho-duyet',
    phuong_an_chon: variant,
    process_instance_id: res.processInstanceId,
  })
}

async function submitActiveDraft() {
  const cur = activeDraft.value
  if (!cur || cur.trang_thai !== 'nhap' || submitting.value || props.busy) return
  submitting.value = true
  submitError.value = ''
  try {
    await submitOne(cur)
    toast({ title: 'Đã gửi bài viết sang bước duyệt' })
    emit('saved')
  } catch (e) {
    submitError.value = (e as Error)?.message || 'Chưa gửi duyệt được bài này.'
  } finally {
    submitting.value = false
  }
}

async function submitAllDrafts() {
  const pending = unsubmittedDrafts.value
  if (!pending.length || submitting.value || props.busy) return
  submitting.value = true
  submitError.value = ''
  try {
    for (const d of pending) {
      await submitOne(d)
    }
    toast({ title: `Đã gửi duyệt cả ${pending.length} bài nháp` })
    emit('saved')
  } catch (e) {
    submitError.value = (e as Error)?.message || 'Chưa gửi duyệt được hết các bài nháp.'
  } finally {
    submitting.value = false
  }
}

async function removeDraftPhoto(key: string) {
  const cur = activeDraft.value
  if (!cur || cur.trang_thai === 'da-dang') return
  const next = (cur.media_items ?? []).filter((m) => m.key !== key)
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(`/truyen-thong/bai/${encodeURIComponent(cur.id)}/media`, {
      method: 'PATCH',
      body: { mediaItems: next },
    })
    replaceDraft(res.bai)
    toast({ title: 'Đã gỡ ảnh khỏi bài viết' })
    emit('saved')
  } catch (e) {
    mediaError.value = (e as Error)?.message || 'Không cập nhật được ảnh đính kèm.'
  }
}

async function promoteDraftPhoto(key: string) {
  const cur = activeDraft.value
  if (!cur || cur.trang_thai === 'da-dang') return
  const list = cur.media_items ?? []
  const hit = list.find((m) => m.key === key)
  if (!hit) return
  const next = [hit, ...list.filter((m) => m.key !== key)]
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(`/truyen-thong/bai/${encodeURIComponent(cur.id)}/media`, {
      method: 'PATCH',
      body: { mediaItems: next },
    })
    replaceDraft(res.bai)
    toast({ title: 'Đã đặt làm ảnh bìa' })
  } catch (e) {
    mediaError.value = (e as Error)?.message || 'Không đổi được thứ tự ảnh.'
  }
}

async function toggleDraftAutoZoom(enabled: boolean) {
  const cur = activeDraft.value
  if (!cur?.video_meta || cur.trang_thai === 'da-dang') return
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(`/truyen-thong/bai/${encodeURIComponent(cur.id)}/media`, {
      method: 'PATCH',
      body: { videoMeta: { ...cur.video_meta, batAutoZoom: enabled } },
    })
    replaceDraft(res.bai)
  } catch { /* keep local toggle */ }
}

watch(
  () => props.cfgData?.nguon.items,
  (list) => {
    const available = list ?? []
    const valid = new Set(available.map((i) => i.id))
    const pruned = selectedIds.value.filter((id) => valid.has(id))
    if (pruned.length !== selectedIds.value.length) {
      selectedIds.value = pruned
    } else if (!selectedIds.value.length && !props.initialPost && available.length) {
      selectedIds.value = [available[0].id]
    }
  },
  { immediate: true },
)

watch(
  () => props.initialPost,
  (post) => {
    if (!post) return
    drafts.value = [post]
    activeDraftIdx.value = 0
    submitError.value = ''
    regenError.value = ''
    variantByDraft.value = { [post.id]: post.phuong_an_chon === 'B' ? 'B' : 'A' }
    const valid = new Set(items.value.map((i) => i.id))
    selectedIds.value = (post.san_pham_ids ?? []).filter((id) => valid.has(id))
    idea.value = post.brief || ''
    if (post.poster_key) void loadDraftPoster(post.id, post.poster_key)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  unmounted = true
  streamCtrl?.abort()
  revokePosters()
})
</script>

<template>
  <div id="studio-root" class="flex flex-col gap-4">
    <!-- Top Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-ash pb-3">
      <div class="flex flex-wrap items-center gap-3">
        <UiButton id="studio-back" size="sm" @click="emit('back')">
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="arrow-left" size="xs" />
            <span>Quay lại danh sách</span>
          </span>
        </UiButton>
        <h2 class="font-display text-heading font-bold text-charcoal">
          {{ initialPost ? 'Chỉnh sửa bài nháp' : 'Soạn bài mới' }}
        </h2>
      </div>
      <span class="text-small text-steel">
        {{ pageName }} · {{ isLiveFb ? 'Facebook thật' : 'Sandbox' }}
      </span>
    </div>

    <UiAlert v-if="streamError" tone="error">{{ streamError }}</UiAlert>

    <!-- 2-Column Studio 2B Layout -->
    <div class="grid items-start gap-4 lg:grid-cols-12">
      <!-- LEFT 5 COLS: Step 1 + Step 2 + Generate CTA -->
      <div class="flex flex-col gap-3.5 lg:col-span-5">
        <!-- Bước 1: Chọn sản phẩm / khóa học từ EKG -->
        <section class="flex flex-col gap-3 p-4" :class="card">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-2">
              <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep">1</span>
              <h3 class="text-small font-bold text-charcoal">Chọn sản phẩm / khóa học từ EKG</h3>
            </span>
            <span id="studio-selected-count" class="rounded-pill border border-blue-tint bg-blue-tint px-2.5 py-0.5 text-micro font-semibold tabular-nums text-blue-deep">
              {{ selectedItems.length }} đã chọn
            </span>
          </div>

          <p v-if="!cfgData" class="rounded-button border border-dashed border-smoke bg-paper-soft px-3 py-4 text-center text-small text-fog">
            Đang tải danh mục EKG…
          </p>

          <p v-else-if="!items.length" class="rounded-button border border-dashed border-smoke bg-paper-soft px-3 py-4 text-center text-small text-fog">
            Chưa có danh mục EKG. Bạn vẫn có thể nhập ý tưởng bên dưới để soạn bài.
          </p>

          <div v-else role="group" aria-label="Danh mục EKG" class="flex flex-col gap-1.5">
            <button v-for="item in items" :key="item.id" :id="`studio-ekg-${item.id}`" type="button"
              role="checkbox" :aria-checked="selectedIds.includes(item.id)"
              :disabled="running || analyzingVideo || !!busy"
              class="flex cursor-pointer items-start gap-2.5 rounded-button border px-3 py-2 text-left transition disabled:opacity-60"
              :class="selectedIds.includes(item.id) ? 'border-blue bg-blue-tint' : 'border-ash bg-canvas hover:bg-paper-soft'"
              @click="toggleItem(item.id)">
              <span class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-input border transition" aria-hidden="true"
                :class="selectedIds.includes(item.id) ? 'border-blue bg-blue text-canvas' : 'border-smoke bg-canvas text-transparent'">
                <TruyenThongIcon name="check" size="xs" />
              </span>
              <div class="min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-2">
                  <span class="truncate text-small font-semibold" :class="selectedIds.includes(item.id) ? 'text-blue-deep' : 'text-charcoal'">
                    {{ item.ten }}
                  </span>
                  <span v-if="item.giaHienThi" class="shrink-0 text-small font-semibold tabular-nums"
                    :class="selectedIds.includes(item.id) ? 'text-blue-deep' : 'text-steel'">
                    {{ item.giaHienThi }}
                  </span>
                </div>
                <p v-if="item.uuDai || item.chiNhanh" class="mt-0.5 truncate text-micro text-fog">
                  {{ [item.uuDai, item.chiNhanh].filter(Boolean).join(' · ') }}
                </p>
              </div>
            </button>
          </div>

          <!-- Multi-select mode toggle (visible ONLY when >= 2 items selected; exact labels: Gộp 1 bài / Tách riêng) -->
          <div v-if="selectedItems.length >= 2" id="studio-multi-mode"
            class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-ash bg-paper-soft px-3 py-2">
            <span class="text-micro font-medium text-steel">Khi chọn nhiều mục:</span>
            <div role="radiogroup" aria-label="Cách tạo bài khi chọn nhiều mục"
              class="inline-flex rounded-button border border-ash bg-paper p-0.5">
              <button id="studio-mode-gop" type="button" role="radio"
                :aria-checked="multiMode === 'gop'" :tabindex="multiMode === 'gop' ? 0 : -1"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="multiMode === 'gop' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="multiMode = 'gop'"
                @keydown="onMultiModeKeydown">
                Gộp 1 bài
              </button>
              <button id="studio-mode-tach" type="button" role="radio"
                :aria-checked="multiMode === 'tach'" :tabindex="multiMode === 'tach' ? 0 : -1"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="multiMode === 'tach' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="multiMode = 'tach'"
                @keydown="onMultiModeKeydown">
                Tách riêng
              </button>
            </div>
          </div>
        </section>

        <!-- Bước 2: Ý tưởng & ảnh đính kèm -->
        <section class="flex flex-col gap-3 p-4" :class="card">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-2">
              <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep">2</span>
              <h3 class="text-small font-bold text-charcoal">Ý tưởng &amp; ảnh đính kèm</h3>
            </span>
            <button v-if="selectedItems.length" id="studio-fill-idea" type="button"
              :disabled="running || analyzingVideo || !!busy"
              class="cursor-pointer text-micro font-semibold text-blue hover:underline disabled:opacity-50"
              @click="fillIdeaFromSelection">
              Điền gợi ý
            </button>
          </div>

          <input id="studio-idea" v-model="idea" type="text" maxlength="600" :class="input"
            aria-label="Ý tưởng bài viết"
            :disabled="running || analyzingVideo || !!busy"
            placeholder="Ví dụ: khai giảng tháng tới, nhấn mạnh ưu đãi nhóm…"
            @keyup.enter="generateDrafts" />

          <input ref="photoInputRef" type="file" accept="image/png,image/jpeg,image/webp" multiple class="hidden" @change="handlePhotoFiles" />
          <input ref="videoInputRef" type="file" accept="video/mp4,video/webm,video/quicktime" class="hidden" @change="handleVideoFile" />

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <UiButton id="studio-upload-photo" size="sm" :disabled="uploadingMedia || running || analyzingVideo || !!busy"
                @click="photoInputRef?.click()">
                <span class="inline-flex items-center gap-1.5">
                  <TruyenThongIcon :name="uploadingMedia ? 'loader' : 'image'" size="xs" :class="uploadingMedia ? 'animate-spin' : ''" />
                  <span>Tải ảnh thật</span>
                </span>
              </UiButton>
              <UiButton id="studio-upload-video" size="sm" :disabled="uploadingMedia || running || analyzingVideo || !!busy"
                @click="videoInputRef?.click()">
                <span class="inline-flex items-center gap-1.5">
                  <TruyenThongIcon name="video" size="xs" />
                  <span>Thêm video</span>
                </span>
              </UiButton>
            </div>
            <span class="text-micro text-fog">Bỏ trống → dùng ảnh bộ có sẵn</span>
          </div>

          <!-- Staged photos -->
          <div v-if="pendingPhotos.length" class="flex flex-col gap-1.5 border-t border-ash pt-2">
            <div class="flex flex-wrap gap-1.5">
              <span v-for="ph in pendingPhotos" :key="ph.key"
                class="inline-flex items-center gap-1 rounded-pill border border-blue bg-blue-tint py-0.5 pl-2.5 pr-0.5 text-micro text-blue-deep">
                <TruyenThongIcon name="image" size="xs" />
                <span class="max-w-32 truncate">{{ ph.ten }}</span>
                <button type="button"
                  :aria-label="`Gỡ ảnh ${ph.ten}`"
                  class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-pill font-bold hover:text-red"
                  @click="pendingPhotos = pendingPhotos.filter((x) => x.key !== ph.key)">×</button>
              </span>
            </div>
            <label class="inline-flex cursor-pointer items-center gap-1.5 text-micro text-steel">
              <input v-model="kemPosterAi" type="checkbox" />
              <span>Kèm thêm banner EKG cùng {{ pendingPhotos.length }} ảnh thật</span>
            </label>
          </div>

          <!-- Staged video -->
          <div v-if="pendingVideo" class="flex items-center justify-between gap-2 rounded-button border border-blue bg-blue-tint px-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="truncate text-small font-semibold text-blue-deep">{{ pendingVideo.ten }}</p>
              <p class="text-micro text-steel">
                {{ (pendingVideo.kichThuoc / (1024 * 1024)).toFixed(1) }} MB
                <template v-if="pendingVideoDuration"> · {{ pendingVideoDuration }}s</template>
                · Video AI tự gắn Auto-Zoom
              </p>
            </div>
            <button type="button"
              class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-input text-small font-bold text-steel hover:text-red"
              aria-label="Gỡ video" @click="pendingVideo = null">×</button>
          </div>

          <UiAlert v-if="mediaError" tone="error">{{ mediaError }}</UiAlert>
        </section>

        <!-- Primary Generate CTA -->
        <UiButton id="studio-generate" variant="primary" class="w-full" :disabled="!canGenerate" @click="generateDrafts">
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon v-if="running || analyzingVideo" name="loader" size="sm" class="animate-spin" />
            <span>{{ generateBtnLabel }}</span>
          </span>
        </UiButton>

        <!-- Inline progress ONLY while generating (completely hidden when idle) -->
        <div v-if="running || analyzingVideo" id="studio-progress"
          class="flex items-center gap-2.5 rounded-card border border-blue-tint bg-blue-tint px-3.5 py-2.5 text-small text-blue-deep"
          aria-live="polite">
          <TruyenThongIcon name="loader" size="sm" class="animate-spin" />
          <div class="min-w-0 flex-1">
            <p class="font-semibold">
              <template v-if="genProgress.total > 1">Đang tạo bài {{ genProgress.current }}/{{ genProgress.total }}…</template>
              <template v-else>{{ analyzingVideo ? 'Đang phân tích video…' : 'Đang soạn bài theo EKG…' }}</template>
            </p>
            <p v-if="currentStepText" class="truncate text-micro text-steel">{{ currentStepText }}</p>
          </div>
        </div>
      </div>

      <!-- RIGHT 7 COLS: Bước 3 — Xem trước & gửi duyệt -->
      <section class="flex flex-col gap-3.5 p-4 lg:col-span-7" :class="card">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-3">
          <span class="inline-flex items-center gap-2">
            <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep">3</span>
            <h3 class="text-small font-bold text-charcoal">Xem trước &amp; gửi duyệt</h3>
          </span>
          <div v-if="activeDraft" class="flex flex-wrap items-center gap-1.5">
            <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
              {{ kiemSoatLabel(activeCheck.trangThai) }}
            </UiBadge>
            <UiBadge :tone="postStatusBadge(activeDraft.trang_thai).tone">
              {{ postStatusBadge(activeDraft.trang_thai).label }}
            </UiBadge>
          </div>
        </div>

        <template v-if="activeDraft">
          <!-- Multi-draft switcher + A/B switcher -->
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div v-if="drafts.length > 1" id="studio-draft-tabs" role="tablist" aria-label="Danh sách bài nháp đã tạo"
              class="inline-flex flex-wrap gap-1 rounded-button border border-ash bg-paper p-0.5">
              <button v-for="(d, idx) in drafts" :key="d.id" :id="`studio-draft-tab-${idx}`" type="button" role="tab"
                :aria-selected="activeDraftIdx === idx"
                aria-controls="studio-draft-panel"
                :tabindex="activeDraftIdx === idx ? 0 : -1"
                class="inline-flex max-w-52 cursor-pointer items-center gap-1 rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="activeDraftIdx === idx ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="selectDraftTab(idx)"
                @keydown="onDraftTabKeydown">
                <span class="truncate">{{ draftTabName(d, idx) }}</span>
                <template v-if="d.trang_thai === 'cho-duyet'">
                  <TruyenThongIcon name="check" size="xs" class="text-green" />
                  <span class="sr-only"> (Đã gửi duyệt)</span>
                </template>
              </button>
            </div>

            <div role="radiogroup" aria-label="Chọn bản A hoặc B"
              class="inline-flex rounded-button border border-ash bg-paper p-0.5">
              <button id="studio-variant-a" type="button" role="radio"
                :aria-checked="selectedVariant === 'A'" :tabindex="selectedVariant === 'A' ? 0 : -1"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="selectedVariant === 'A' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="selectedVariant = 'A'"
                @keydown="onVariantKeydown">
                Bản A
              </button>
              <button id="studio-variant-b" type="button" role="radio"
                :aria-checked="selectedVariant === 'B'" :tabindex="selectedVariant === 'B' ? 0 : -1"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="selectedVariant === 'B' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="selectedVariant = 'B'"
                @keydown="onVariantKeydown">
                Bản B
              </button>
            </div>
          </div>

          <div id="studio-draft-panel"
            :role="drafts.length > 1 ? 'tabpanel' : undefined"
            :aria-labelledby="drafts.length > 1 ? `studio-draft-tab-${activeDraftIdx}` : undefined"
            class="flex flex-col gap-3.5">
            <UiAlert v-if="activeCheck && activeCheck.loi.length" tone="error">
              <p class="font-semibold">Phát hiện {{ activeCheck.loi.length }} lỗi trên Bản {{ selectedVariant }}</p>
              <ul class="mt-1 list-disc pl-4 text-small">
                <li v-for="(err, idx) in activeCheck.loi" :key="idx">{{ err.lyDo }}</li>
              </ul>
            </UiAlert>

            <!-- Facebook Post Preview Card -->
            <article class="overflow-hidden rounded-card border border-ash bg-canvas">
              <header class="flex items-center gap-2.5 px-4 pt-3">
                <span class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-blue text-small font-bold text-canvas" aria-hidden="true">
                  {{ initials(pageName) }}
                </span>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-small font-semibold text-charcoal">{{ pageName }}</p>
                  <p class="text-micro text-fog">
                    {{ dateTime(activeDraft.tao_luc) || 'Vừa xong' }} · Bản {{ selectedVariant }}
                  </p>
                </div>
              </header>

              <p class="whitespace-pre-line px-4 py-3 text-small text-charcoal wrap-anywhere">{{ activeText }}</p>

              <VideoAutoZoomPlayer v-if="activeDraft.video_meta?.mediaKey"
                :video-meta="activeDraft.video_meta"
                :editable="canEditActive"
                @toggle-zoom="toggleDraftAutoZoom" />
              <template v-else>
                <MediaAlbumGrid
                  :items="activeDraft.media_items ?? []"
                  :fallback-poster-url="posterUrls[activeDraft.id] || ''"
                  :poster-caption="posterSourceCaption(activeDraft)"
                  :poster-sha="activeDraft.poster_sha256 || ''"
                  :editable="canEditActive"
                  :call-api="callApi"
                  @remove="removeDraftPhoto"
                  @promote="promoteDraftPhoto" />
                <div v-if="activeDraft.poster_key && !posterUrls[activeDraft.id] && !(activeDraft.media_items?.length)"
                  class="border-t border-ash bg-paper-soft px-4 py-2 text-micro text-fog">
                  {{ posterSourceCaption(activeDraft) }}
                </div>
              </template>
            </article>

            <!-- Inline text-edit prompt (opens when clicking "Sửa chữ") -->
            <div v-if="showEditNote && canEditActive" class="flex flex-wrap items-center gap-2 rounded-button border border-ash bg-paper-soft p-2.5">
              <input id="studio-edit-note" v-model="editNote" type="text" maxlength="500" :class="input" class="min-w-0 flex-1"
                aria-label="Ghi chú sửa chữ"
                :disabled="!!regenMode"
                placeholder="Ghi chú sửa chữ (vd: ngắn gọn hơn, nhấn mạnh lịch khai giảng) — có thể bỏ trống"
                @keyup.enter="regenerateActive('caption')"
                @keydown.esc="showEditNote = false; editNote = ''" />
              <UiButton id="studio-apply-edit" size="sm" variant="primary" :disabled="!!regenMode"
                @click="regenerateActive('caption')">
                {{ regenMode === 'caption' ? 'Đang sửa…' : 'Viết lại' }}
              </UiButton>
              <UiButton size="sm" variant="link" :disabled="!!regenMode" @click="showEditNote = false; editNote = ''">
                Hủy
              </UiButton>
            </div>

            <UiAlert v-if="regenError" tone="error">{{ regenError }}</UiAlert>
            <UiAlert v-if="submitError" id="studio-submit-error" tone="error">{{ submitError }}</UiAlert>

            <!-- Footer Actions -->
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-ash pt-3">
              <div class="flex flex-wrap items-center gap-1.5">
                <UiButton v-if="canEditActive" id="studio-btn-edit-text" size="sm" :disabled="!!regenMode || running || !!busy"
                  @click="toggleEditNote">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon name="edit" size="xs" />
                    <span>Sửa chữ</span>
                  </span>
                </UiButton>
                <UiButton v-if="canEditActive && !activeDraft.video_meta?.mediaKey" id="studio-btn-regen-banner" size="sm"
                  :disabled="!!regenMode || running || !!busy"
                  @click="regenerateActive('anh')">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon :name="regenMode === 'anh' ? 'loader' : 'refresh-cw'" size="xs" :class="regenMode === 'anh' ? 'animate-spin' : ''" />
                    <span>{{ regenMode === 'anh' ? 'Đang vẽ…' : 'Vẽ lại banner' }}</span>
                  </span>
                </UiButton>
                <a v-if="activeDraft.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: activeDraft.hop_den_seq })"
                  class="inline-flex items-center gap-1 text-micro font-semibold text-blue hover:underline">
                  <TruyenThongIcon name="shield-check" size="xs" />
                  <span>Hộp đen #{{ activeDraft.hop_den_seq }}</span>
                </a>
                <UiButton v-if="activeDraft.process_instance_id" size="sm" variant="link"
                  @click="navigate?.('track', { id: activeDraft.process_instance_id })">
                  Xem tiến độ
                </UiButton>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <UiButton v-if="activeDraft.trang_thai === 'nhap'" id="studio-btn-submit-one" size="sm"
                  :variant="drafts.length > 1 ? 'secondary' : 'primary'"
                  :disabled="submitting || running || !!busy"
                  @click="submitActiveDraft">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon name="send" size="xs" />
                    <span>{{ submitting ? 'Đang gửi…' : 'Gửi duyệt bài này' }}</span>
                  </span>
                </UiButton>
                <UiButton v-if="drafts.length > 1 && unsubmittedDrafts.length" id="studio-btn-submit-all" size="sm"
                  variant="primary" :disabled="submitting || running || !!busy"
                  @click="submitAllDrafts">
                  {{ submitting
                    ? 'Đang gửi…'
                    : (unsubmittedDrafts.length === drafts.length
                      ? `Gửi duyệt cả ${drafts.length}`
                      : `Gửi duyệt ${unsubmittedDrafts.length} bài còn lại`) }}
                </UiButton>
              </div>
            </div>
          </div>
        </template>

        <!-- Empty preview state -->
        <div v-else class="flex min-h-72 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-smoke bg-paper-soft px-6 py-10 text-center">
          <span class="flex size-10 items-center justify-center rounded-pill bg-blue-tint text-blue">
            <TruyenThongIcon name="layers" size="md" />
          </span>
          <p class="text-title font-semibold text-charcoal">Bản xem trước Facebook</p>
          <p class="max-w-sm text-small text-fog">
            Chọn sản phẩm / khóa học từ EKG ở Bước 1, thêm ý tưởng nếu cần và bấm nút tạo bài nháp để xem trước tại đây.
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
