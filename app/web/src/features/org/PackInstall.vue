<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Installs a domain pack from files, one step per screen: choose, check, the AI proposes processes and draws each on a small
     board (cards, nothing written yet), then one install of the organisation and the processes left in the list. A failure shows in the
     step it belongs to. The work waits in pack.ts, the first-time passwords in this tab's memory. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import type { GoiDeXuatResponse, GoiPreviewResponse } from '../../../../server/goi/types.ts'
import type { CatalogResponse } from '../../../../server/builder/types.ts'
import { api, kc } from '../../core/api.ts'
import { RUN, NAVIGATE } from '../../core/run.ts'
import { DESCRIBE_KEY } from '../../core/router.ts'
import { config, t, capitalize } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import { toast } from '../../ui/toast.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import UiTable from '../../ui/UiTable.vue'
import PackProcessCard from './PackProcessCard.vue'
import type { CanvasCatalog, CanvasCatalogRole, GraphOp } from '../canvas/model/types.ts'
import { mergeFiles, hasFile, missingFiles, stepStates, reach, REQUIRED_FILES, kept, keepInBrowser, accountsDownloaded, dropDownloaded, type PackStepState } from './pack.ts'
import { cardsOf, runQueue, editCard, removeCard, restoreCard, blockerOf, installAll, type DraftDeps, type PackCard, type RemovedCard } from './drafts.ts'

defineProps({ busy: String })
const emit = defineEmits(['installed'])
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const { files, preview, result, suggestion, failure, asking, table, at, cards, accounts, downloadedAt } = kept // failure: { step, message }
const userRoles: string[] = kc.tokenParsed?.realm_access?.roles ?? []
const catalog = ref<CatalogResponse | null>(null)
const stopped = ref(false) // the install ran into the rate limit
const drawWarn = ref<string | null>(null) // the card whose edits the canvas hand-off would drop
const top = ref<HTMLElement | null>(null)
keepInBrowser((() => { try { return localStorage } catch { return null } })(), kc.tokenParsed?.preferred_username)

const stepNames = computed(() => ['Chọn tệp', 'Kiểm tra dữ liệu', config.value.ai.forms ? `AI đề xuất và vẽ ${t('quyTrinh')}` : capitalize(t('quyTrinh')), 'Xem lại và cài'])
const furthest = computed(() => reach({ files: files.value, preview: preview.value, result: result.value }))
// A step kept from an earlier visit may no longer be reachable, e.g. its check was dropped with a new pick.
const on = computed(() => Math.min(at.value, furthest.value))
const steps = computed(() => {
  const states = stepStates({ at: on.value, files: files.value, preview: preview.value, result: result.value, suggestion: suggestion.value })
  const done = cards.value.filter((c) => c.status === 'installed').length
  return stepNames.value.map((name, i) => ({ name, state: states[i], said: i === 3 && done ? `Đã cài ${done}/${cards.value.length}` : null }))
})
const STEP_CARD: Record<PackStepState, string> = { done: 'border-green-tint bg-green-tint/40', current: 'border-blue bg-blue-tint', bad: 'border-red bg-red-tint', next: 'border-dashed border-smoke bg-canvas' }
const STEP_MARK: Record<PackStepState, string> = { done: 'bg-green text-canvas', current: 'bg-blue text-canvas', bad: 'bg-red text-canvas', next: 'border border-dashed border-smoke text-fog' }
const STEP_SAID: Record<PackStepState, string> = { done: 'Đã xong', current: 'Đang làm', bad: 'Cần sửa', next: 'Chưa tới' }

const fileRows = computed(() => [
  { name: 'don-vi.csv', what: `Danh sách ${t('donVi')}`, columns: 'ma_dv, ten, truong' },
  { name: 'nhan-vien.csv', what: 'Danh sách nhân sự', columns: 'ma, ho_ten, don_vi, chuc_vu; có thể thêm vai_tro, email' },
  { name: 'dinh-muc.csv', what: `Định mức chi năm nay của từng ${t('donVi')}`, columns: 'don_vi, han_muc, nguong_truong_phong' },
  { name: 'goi.json', what: 'Tên tổ chức và từ ngữ riêng', columns: 'orgName, terms' },
  { name: 'mo-ta.txt', what: 'Tổ chức tự mô tả bằng lời, để AI đọc', columns: config.value.ai.forms ? `không có thì AI chỉ dựa vào ${t('phongBan')} và chức vụ` : 'chỉ dùng khi máy chủ có bật AI' },
].map((r) => ({ ...r, required: REQUIRED_FILES.includes(r.name), chosen: hasFile(files.value, r.name) })))
const extraFiles = computed(() => files.value.map((f) => f.name).filter((n) => !fileRows.value.some((r) => r.name === n.toLowerCase())))
const missing = computed(() => missingFiles(files.value))
const already = computed(() => Boolean(preview.value?.units.length && preview.value.units.every((u) => u.status === 'update')))

const unitColumns = computed(() => [
  { key: 'ten', label: capitalize(t('donVi')), primary: true },
  { key: 'ma', label: 'Mã' },
  { key: 'truong', label: 'Trưởng' },
  { key: 'status', label: 'Khi cài' },
])
const peopleColumns = computed(() => [
  { key: 'hoTen', label: 'Họ tên', primary: true },
  { key: 'ma', label: 'Tên đăng nhập' },
  { key: 'donVi', label: capitalize(t('donVi')) },
  { key: 'chucVu', label: 'Chức vụ' },
  { key: 'status', label: 'Khi cài' },
])
const budgetColumns = computed(() => [
  { key: 'donVi', label: capitalize(t('donVi')), primary: true },
  { key: 'hanMuc', label: 'Hạn mức năm (đồng)' },
  { key: 'nguong', label: 'Trưởng được tự duyệt đến (đồng)' },
])
const accountColumns = [
  { key: 'hoTen', label: 'Họ tên', primary: true },
  { key: 'ma', label: 'Tên đăng nhập' },
  { key: 'matKhau', label: 'Mật khẩu lần đầu' },
]
const STATUS: Record<'new' | 'update', { tone: Tone; text: string }> = { new: { tone: 'good', text: 'Thêm mới' }, update: { tone: 'neutral', text: 'Cập nhật' } }
// One table at a time, so the buttons stay near instead of below three long tables.
const tables = computed(() => {
  const p = preview.value
  return p ? [
    { id: 'units', name: capitalize(t('donVi')), count: p.units.length },
    { id: 'people', name: 'Nhân sự', count: p.people.length },
    { id: 'budgets', name: 'Định mức', count: p.budgets.length },
    { id: 'processes', name: capitalize(t('quyTrinh')), count: p.processes.length },
  ].filter((x) => x.count) : []
})
// The chosen table may be gone after other files are picked.
const shownTable = computed(() => (tables.value.some((x) => x.id === table.value) ? table.value : tables.value[0]?.id))
const money = (n: number | string) => Number(n).toLocaleString('vi-VN')
const unitName = (ma: string) => preview.value?.units.find((u) => u.ma === ma)?.ten ?? ma
const personName = (ma: string) => preview.value?.people.find((p) => p.ma === ma)?.hoTen ?? ma
const searchPeople = (p: GoiPreviewResponse['people'][number]) => [p.hoTen, p.ma, unitName(p.donVi), p.chucVu]
const newOf = (rows: { status: string }[]) => rows.filter((r) => r.status === 'new').length
const noteOf = (rows: { status: string }[]) => `${newOf(rows)} thêm mới, ${rows.length - newOf(rows)} cập nhật`
const summary = computed(() => {
  const p = preview.value
  return p ? `${p.units.length} ${t('donVi')}, ${p.people.length} người, ${p.budgets.length} định mức, ${p.processes.length} ${t('quyTrinh')}` : ''
})
const installedCount = computed(() => cards.value.filter((c) => c.status === 'installed').length)
// The AI's catalog plus the groups the pack will create, so a card names them and Sửa offers them to start a process.
const cardCatalog = computed((): CanvasCatalog & { roles: CanvasCatalogRole[] } => {
  const have = catalog.value?.roles ?? []
  return { ...(catalog.value as CanvasCatalog | null), roles: [...have, ...(preview.value?.roles ?? []).filter((r) => !have.some((x) => x.ma === r.ma))] }
})
const TONE: Record<string, Tone> = { installed: 'good', 'install-failed': 'bad' }
// Step 3's review list: which card the detail pane shows (not kept), and how each state reads as a badge.
const selected = ref(0)
const current = computed(() => cards.value[Math.min(selected.value, cards.value.length - 1)])
const currentAt = computed(() => cards.value.indexOf(current.value))
const blocker = computed(() => blockerOf(cards.value))
const BLOCK_SAID: Record<string, string> = {
  errors: 'có lỗi: bấm Sửa hoặc xóa', exists: `trùng với ${t('quyTrinh')} đã có: sửa hoặc xóa`,
  failed: 'vẽ không được: bấm Vẽ lại hoặc xóa', drawing: 'đang vẽ',
}
const blockSaid = computed(() => (blocker.value ? `Còn ${blocker.value.count} ${t('quyTrinh')} ${BLOCK_SAID[blocker.value.kind]}` : ''))
const removed = ref<RemovedCard | null>(null) // the last removal, for Hoàn tác; not kept
const nameOf = (c: PackCard) => c.graph?.process.name || c.proposal.ten
const drawingCount = computed(() => cards.value.filter((c) => ['queued', 'drawing', 'waiting'].includes(c.status)).length)
const LIST_BADGE: Record<string, { tone: Tone; text: string }> = {
  queued: { tone: 'wait', text: 'Chờ lượt' }, drawing: { tone: 'wait', text: 'Đang vẽ' }, waiting: { tone: 'wait', text: 'AI nghỉ' },
  ready: { tone: 'good', text: 'Sẵn sàng' }, errors: { tone: 'bad', text: 'Có lỗi' }, failed: { tone: 'bad', text: 'Vẽ không được' },
  exists: { tone: 'neutral', text: 'Đã có' }, installed: { tone: 'good', text: 'Đã cài' }, 'install-failed': { tone: 'bad', text: 'Chưa cài được' },
}

// Each step is its own screen, so moving brings the step bar back into view.
async function go(i: number) {
  if (i < 0 || i > furthest.value) return
  at.value = i
  removed.value = null
  if (i === 2) enter()
  await nextTick()
  top.value?.scrollIntoView?.({ block: 'nearest' })
}
// The error stays in its step; run() would put it at the top of the page, out of sight.
const act = (step: number, label: string, fn: () => Promise<unknown> | unknown) => run(label, async () => {
  failure.value = null
  try {
    await fn()
  } catch (e) {
    failure.value = { step, message: (e as Error).message }
  }
})
const check = () => act(2, 'Đang đọc tệp…', async () => {
  preview.value = await api<GoiPreviewResponse>('/admin/goi/xem-truoc', { method: 'POST', body: { files: files.value } })
})

// Only the latest choice may fill the page, so what is previewed is what is installed.
async function take(list: Iterable<File>) {
  const mine = ++kept.picks
  dropDownloaded()
  preview.value = result.value = suggestion.value = failure.value = null
  cards.value = []
  const read = await Promise.all([...list].map(async (f) => ({ name: f.name, content: await f.text() })))
  if (mine !== kept.picks) return
  files.value = mergeFiles(files.value, read)
  at.value = 0
  if (!missing.value.length) await check()
}
const pick = (e: Event) => {
  const list = [...(e.target as HTMLInputElement).files!]
  ;(e.target as HTMLInputElement).value = '' // the same file, fixed, must fire a change when picked again
  if (list.length) take(list)
}
const drop = (e: DragEvent) => { if (e.dataTransfer?.files?.length) take(e.dataTransfer.files) }
const clear = () => {
  kept.picks++
  dropDownloaded()
  files.value = []
  preview.value = result.value = suggestion.value = failure.value = null
  cards.value = []
  at.value = 0
}
const install = () => act(4, 'Đang cài, có thể mất một phút…', async () => {
  stopped.value = false
  const out = await installAll({ api, files: files.value }, { result, cards })
  stopped.value = out.stopped
  emit('installed')
  if (result.value?.ok) toast({ title: 'Đã cài tổ chức. Hãy lưu mật khẩu lần đầu.' })
})

// The drawing queue: one card at a time. A new call replaces the old loop at its next card, and waits for the card in hand.
let alive = true
let queue = 0
let tail: Promise<unknown> = Promise.resolve()
onBeforeUnmount(() => { alive = false })
const deps = (): DraftDeps => ({ api, pendingRoles: preview.value?.roles ?? [], userRoles, catalogRoles: catalog.value?.roles ?? [] })
function startQueue() {
  const mine = ++queue
  tail = tail.then(async () => {
    if (mine !== queue || !cards.value.length) return
    catalog.value ??= await api<CatalogResponse>('/admin/builder/catalog').catch(() => null)
    await runQueue(cards, deps(), () => alive && mine === queue)
  })
}
// Step 3 opens: ask the AI once when there is one, else carry on drawing what a reload left undrawn.
const enter = () => (suggestion.value ? startQueue() : asking.value || !config.value.ai.forms || askAi())
onMounted(() => { if (on.value === 2) enter() })
// Asked from here or from an earlier visit of this screen: whoever is on screen when the answer comes draws the cards.
watch(asking, (now) => { if (!now) startQueue() })
const askAi = async () => {
  await act(3, 'AI đang đọc tệp…', async () => {
    asking.value = true
    suggestion.value = null
    cards.value = []
    removed.value = null
    try {
      suggestion.value = await api<GoiDeXuatResponse>('/admin/goi/de-xuat', { method: 'POST', body: { files: files.value } })
      cards.value = cardsOf(suggestion.value)
    } finally {
      asking.value = false
    }
  })
}
function onRemove(c: PackCard) {
  const gone = removeCard(cards, c)
  if (!gone) return
  removed.value = gone
  selected.value = Math.min(selected.value, Math.max(cards.value.length - 1, 0))
}
function onUndo() {
  if (!removed.value) return
  const mid = restoreCard(cards, removed.value)
  removed.value = null
  if (mid) startQueue()
}
async function onEdit(c: PackCard, ops: GraphOp[]) {
  try {
    await editCard(c, ops, deps())
  } catch (e) {
    toast({ title: (e as Error).message, tone: 'bad' })
  }
}
function onRedraw(c: PackCard, moTaVe: string) {
  Object.assign(c, { proposal: { ...c.proposal, moTaVe }, status: 'queued', edited: false, input: undefined, graph: undefined, findings: undefined, message: undefined })
  startQueue()
}
// A card that did not install: the canvas draws it again from the AI's description, now that the groups exist. Edits do not go along.
function draw(c: PackCard) {
  if (c.edited && drawWarn.value !== c.proposal.ten) { drawWarn.value = c.proposal.ten; return }
  drawWarn.value = null
  const id = Date.now().toString(36)
  try {
    localStorage.setItem(`${DESCRIBE_KEY}${id}`, c.input ? JSON.stringify(c.input) : c.proposal.moTaVe)
  } catch {
    toast({ title: 'Trình duyệt chặn lưu tạm. Hãy mở "Xem mô tả", sao chép rồi dán vào khung vẽ.', tone: 'bad' })
    return
  }
  navigate('canvas', {}, { 'mo-ta': id })
}
function saveAccounts() {
  const quote = (v: unknown) => `"${String(v).replaceAll('"', '""')}"`
  const csv = [['Họ tên', 'Tên đăng nhập', 'Mật khẩu lần đầu'], ...accounts.value.map((a) => [a.hoTen, a.ma, a.matKhau])].map((r) => r.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'mat-khau-lan-dau.csv' })
  a.click()
  URL.revokeObjectURL(url)
  accountsDownloaded()
}
const downloadedSaid = computed(() => downloadedAt.value && `Đã tải lúc ${downloadedAt.value.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`)
</script>
<template>
  <div ref="top" class="flex scroll-mt-20 flex-col gap-4">
    <ol class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Các bước cài gói">
      <li v-for="(s, i) in steps" :key="s.name">
        <button :id="`pack-go-${i + 1}`" type="button" class="flex w-full items-center gap-2.5 rounded-card border p-3 text-left enabled:cursor-pointer enabled:hover:shadow-subtle"
          :class="STEP_CARD[s.state]" :disabled="i > furthest || !!busy" :aria-current="i === on ? 'step' : undefined" @click="go(i)">
          <span class="grid size-7 shrink-0 place-items-center rounded-pill text-small font-semibold" :class="STEP_MARK[s.state]" aria-hidden="true">{{ s.state === 'done' ? '✓' : s.state === 'bad' ? '!' : i + 1 }}</span>
          <span class="min-w-0">
            <span class="block text-micro text-fog">{{ s.said ?? STEP_SAID[s.state] }}</span>
            <span class="block font-semibold wrap-anywhere">{{ s.name }}</span>
          </span>
        </button>
      </li>
    </ol>

    <!-- Step 1: choose the files. -->
    <UiPanel v-if="on === 0" id="pack-step-1" title="Bước 1. Chọn tệp" description="Chọn nhiều tệp một lúc hoặc từng tệp. Chọn lại một tệp đã sửa thì tệp mới thay tệp cũ. CSV lưu dạng UTF-8; số tiền viết liền, không dấu chấm.">
      <div class="flex flex-col gap-4">
        <label for="pack-files" class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border border-dashed border-smoke bg-paper-soft px-4 py-6 text-center hover:border-blue hover:bg-blue-tint focus-within:border-blue focus-within:shadow-ring"
          @dragover.prevent @drop.prevent="drop">
          <input id="pack-files" class="sr-only" type="file" multiple accept=".csv,.json,.txt,.xml,.dmn" :disabled="!!busy" @change="pick" />
          <span class="inline-flex h-9 items-center rounded-button border px-3.5 font-medium" :class="files.length ? 'border-smoke bg-canvas text-charcoal' : 'border-blue bg-blue text-canvas shadow-subtle'">{{ files.length ? 'Chọn thêm hoặc thay tệp' : 'Chọn tệp từ máy' }}</span>
          <span class="text-small text-steel">hoặc kéo thả các tệp vào đây</span>
        </label>
        <ul class="divide-y divide-ash rounded-card border border-ash">
          <li v-for="r in fileRows" :key="r.name" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
            <span class="grid size-5.5 shrink-0 place-items-center rounded-pill text-micro font-semibold" :class="r.chosen ? 'bg-green text-canvas' : 'border border-dashed border-smoke text-fog'" aria-hidden="true">{{ r.chosen ? '✓' : '' }}</span>
            <span class="min-w-0 flex-1 basis-56">
              <span class="block font-semibold wrap-anywhere">{{ r.name }}<span class="font-normal text-steel"> · {{ r.what }}</span></span>
              <span class="block text-small text-fog wrap-anywhere">{{ r.columns }}</span>
            </span>
            <UiBadge :tone="r.chosen ? 'good' : r.required ? 'wait' : 'neutral'">{{ r.chosen ? 'Đã chọn' : r.required ? 'Bắt buộc, chưa chọn' : 'Không bắt buộc' }}</UiBadge>
          </li>
        </ul>
        <p v-if="extraFiles.length" class="text-small text-steel wrap-anywhere">Tệp khác đã chọn ({{ t('quyTrinh') }}, nguồn dữ liệu): {{ extraFiles.join(', ') }}</p>
      </div>
      <template #footer>
        <span class="flex flex-wrap items-center gap-3">
          <span class="text-small" :class="missing.length ? 'text-amber' : 'text-green'">{{ missing.length ? `Còn thiếu: ${missing.join(', ')}` : `Đã chọn ${files.length} tệp` }}</span>
          <UiButton v-if="files.length" id="pack-clear" variant="link" :disabled="!!busy" @click="clear">Bỏ chọn tất cả</UiButton>
        </span>
        <UiButton id="pack-next-1" variant="primary" :disabled="!!busy || missing.length > 0" @click="go(1)">Tiếp theo: kiểm tra dữ liệu →</UiButton>
      </template>
    </UiPanel>

    <!-- Step 2: what the files say, nothing written yet. -->
    <template v-if="on === 1">
      <UiPanel id="pack-step-2" title="Bước 2. Kiểm tra dữ liệu" description="Hệ thống đọc thử các tệp. Chưa có gì được ghi.">
        <div class="flex flex-col gap-3">
          <UiAlert v-if="failure?.step === 2" tone="error">{{ failure.message }}</UiAlert>
          <UiButton v-if="!preview" id="pack-check" class="self-start" :disabled="!!busy" @click="check">Đọc lại tệp</UiButton>
          <template v-if="preview">
            <UiAlert v-if="preview.problems.length" tone="error">
              <p class="font-semibold">Có {{ preview.problems.length }} lỗi cần sửa. Sửa tệp rồi quay lại bước 1 chọn lại tệp đó.</p>
              <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.problems" :key="p">{{ p }}</li></ul>
            </UiAlert>
            <p v-else class="font-medium text-green">✓ Không có lỗi: {{ summary }}.</p>
            <UiAlert v-if="preview.warnings.length" tone="wait">
              <p class="font-semibold">Nên xem lại ({{ preview.warnings.length }}), không chặn việc cài:</p>
              <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.warnings" :key="p">{{ p }}</li></ul>
            </UiAlert>
          </template>
        </div>
        <template #footer>
          <UiButton id="pack-back-2" :disabled="!!busy" @click="go(0)">← Chọn lại tệp</UiButton>
          <UiButton id="pack-next-2" variant="primary" :disabled="!!busy || !preview?.ok" @click="go(2)">Tiếp theo: {{ config.ai.forms ? 'AI đề xuất và vẽ' : t('quyTrinh') }} →</UiButton>
        </template>
      </UiPanel>

      <UiPanel v-if="tables.length" flush title="Xem từng bảng">
        <template #actions>
          <div role="tablist" aria-label="Các bảng dữ liệu" class="flex flex-wrap gap-2">
            <button v-for="x in tables" :id="`pack-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="shownTable === x.id" :aria-controls="`pack-table-${x.id}`"
              class="h-9 cursor-pointer rounded-button border px-3 text-body font-medium"
              :class="shownTable === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="table = x.id">
              {{ x.name }} ({{ x.count }})
            </button>
          </div>
        </template>
        <div v-if="shownTable === 'units'" id="pack-table-units" role="tabpanel" aria-labelledby="pack-tab-units">
          <UiTable :columns="unitColumns" :rows="(preview as GoiPreviewResponse).units" row-key="ma">
            <template #cell-truong="{ row }">
              <template v-if="row.truong">{{ personName(row.truong) }}</template>
              <UiBadge v-else tone="wait">Chưa có</UiBadge>
            </template>
            <template #cell-status="{ row }"><UiBadge :tone="STATUS[row.status].tone">{{ STATUS[row.status].text }}</UiBadge></template>
          </UiTable>
        </div>
        <div v-if="shownTable === 'people'" id="pack-table-people" role="tabpanel" aria-labelledby="pack-tab-people">
          <UiTable :columns="peopleColumns" :rows="(preview as GoiPreviewResponse).people" row-key="ma" :search="searchPeople" search-label="Tìm theo tên, chức vụ…">
            <template #cell-donVi="{ row }">{{ unitName(row.donVi) }}</template>
            <template #cell-status="{ row }"><UiBadge :tone="STATUS[row.status].tone">{{ STATUS[row.status].text }}</UiBadge></template>
          </UiTable>
        </div>
        <div v-if="shownTable === 'budgets'" id="pack-table-budgets" role="tabpanel" aria-labelledby="pack-tab-budgets">
          <UiTable :columns="budgetColumns" :rows="(preview as GoiPreviewResponse).budgets" row-key="donVi">
            <template #cell-donVi="{ row }">{{ unitName(row.donVi) }}</template>
            <template #cell-hanMuc="{ row }">{{ money(row.hanMuc) }}</template>
            <template #cell-nguong="{ row }">{{ money(row.nguong) }}</template>
          </UiTable>
        </div>
        <ul v-if="shownTable === 'processes'" id="pack-table-processes" role="tabpanel" aria-labelledby="pack-tab-processes" class="flex flex-col gap-2 p-4.5">
          <li v-for="p in (preview as GoiPreviewResponse).processes" :key="p.key" class="flex flex-wrap items-center gap-2">{{ p.name }} <UiBadge :tone="STATUS[p.status].tone">{{ STATUS[p.status].text }}</UiBadge></li>
        </ul>
      </UiPanel>
    </template>

    <!-- Step 3: the AI suggests and draws; cards only, nothing is written yet. -->
    <UiPanel v-if="on === 2" id="pack-step-3" :title="`Bước 3. ${stepNames[2]}`"
      :description="!config.ai.forms ? undefined : `Các ${t('quyTrinh')} trong danh sách sẽ được cài. Không cần cái nào thì xóa. AI không nhận họ tên, email; chưa ghi gì vào hệ thống.`">
      <template v-if="config.ai.forms" #actions>
        <UiButton id="pack-ai" :variant="suggestion ? 'secondary' : 'primary'" :disabled="!!busy || asking || !(preview as GoiPreviewResponse).ok" @click="askAi">{{ asking ? 'AI đang đọc, khoảng 15 giây…' : suggestion ? '✦ Đề xuất lại' : `✦ AI đề xuất ${t('quyTrinh')}` }}</UiButton>
      </template>
      <div class="flex flex-col gap-4">
        <UiAlert v-if="failure?.step === 3" tone="error">{{ failure.message }}</UiAlert>
        <p v-if="!config.ai.forms && !cards.length" id="pack-no-ai">Máy chủ này chưa bật AI nên không có {{ t('quyTrinh') }} đề xuất từ tệp. Bấm Tiếp theo để cài tổ chức trước, rồi tạo {{ t('quyTrinh') }} từ mẫu ở mục Quản lý {{ t('quyTrinh') }}.</p>
        <p v-if="config.ai.forms && !suggestion && !hasFile(files, 'mo-ta.txt')" class="text-small text-amber">Chưa có mo-ta.txt nên AI chỉ dựa vào {{ t('phongBan') }} và chức vụ.</p>
        <p v-if="suggestion && !suggestion.processes.length" class="text-steel">AI chưa đề xuất {{ t('quyTrinh') }} nào.</p>
        <p v-else-if="suggestion && !cards.length" class="text-steel">Đã xóa hết {{ t('quyTrinh') }} trong danh sách: bước 4 chỉ cài tổ chức.</p>
        <p v-if="removed" class="flex flex-wrap items-center gap-x-2 text-small text-steel" role="status">
          <span class="wrap-anywhere">Đã xóa “{{ nameOf(removed.card) }}”</span>
          <UiButton variant="link" :disabled="!!busy" :aria-label="`Hoàn tác xóa ${nameOf(removed.card)}`" @click="onUndo">Hoàn tác</UiButton>
        </p>
        <div v-if="cards.length" class="grid gap-4 lg:grid-cols-list-detail">
          <div class="flex min-w-0 flex-col gap-2 lg:sticky lg:top-20 lg:self-start">
            <p class="text-small font-medium text-steel" role="status">{{ cards.length }} {{ t('quyTrinh') }} sẽ được cài<template v-if="drawingCount"> · {{ drawingCount }} đang vẽ</template></p>
            <ul class="flex flex-col gap-1.5">
              <li v-for="(c, i) in cards" :key="c.proposal.ten" class="flex items-start gap-2 rounded-card border p-2.5"
                :class="i === currentAt ? 'border-blue bg-blue-tint' : 'border-ash bg-canvas'">
                <button type="button" class="flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-1 text-left" :aria-current="i === currentAt ? 'true' : undefined" @click="selected = i">
                  <span class="font-medium wrap-anywhere">{{ c.graph?.process.name || c.proposal.ten }}</span>
                  <UiBadge :tone="LIST_BADGE[c.status].tone">{{ LIST_BADGE[c.status].text }}</UiBadge>
                  <span v-if="c.status === 'errors' || c.status === 'exists'" class="text-small text-amber">Bấm Sửa hoặc xóa</span>
                </button>
                <button v-if="c.status !== 'installed'" type="button" class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-button text-heading leading-none text-steel enabled:hover:bg-paper enabled:hover:text-red disabled:cursor-not-allowed disabled:opacity-50"
                  :disabled="!!busy" :aria-label="`Xóa ${nameOf(c)} khỏi danh sách`" @click="onRemove(c)"><span aria-hidden="true">×</span></button>
              </li>
            </ul>
          </div>
          <PackProcessCard v-if="current" :key="current.proposal.ten" :card="current" :index="currentAt" :catalog="cardCatalog" :user-roles="userRoles" :busy="busy"
            @edit="onEdit(current, $event)" @redraw="onRedraw(current, $event)" />
        </div>
        <details v-if="suggestion?.notes.length" class="text-small">
          <summary class="cursor-pointer text-steel">Nhận xét của AI</summary>
          <ul class="mt-1 list-disc pl-5"><li v-for="n in suggestion.notes" :key="n">{{ n }}</li></ul>
        </details>
      </div>
      <template #footer>
        <UiButton id="pack-back-3" :disabled="!!busy" @click="go(1)">← Quay lại</UiButton>
        <span v-if="blocker" id="pack-block-3" class="min-w-0 text-small text-amber wrap-anywhere" role="status">{{ blockSaid }}</span>
        <UiButton id="pack-next-3" variant="primary" :disabled="!!busy || !!blocker" @click="go(3)">Tiếp theo: xem lại và cài →</UiButton>
      </template>
    </UiPanel>

    <!-- Step 4: a summary of what changes, then one install: the organisation, then every process in the list. -->
    <template v-if="on === 3">
      <UiPanel id="pack-step-4" title="Bước 4. Xem lại và cài" :description="result?.ok ? 'Đã ghi vào hệ thống. Cài lại nhiều lần vẫn an toàn.' : 'Đây là những gì sẽ thay đổi. Người đã có được cập nhật và giữ vai trò cũ; không xóa gì. Cài lại nhiều lần vẫn an toàn.'">
        <div class="flex flex-col gap-4">
          <p v-if="(preview as GoiPreviewResponse).org" class="wrap-anywhere">
            <span class="text-steel">Tên tổ chức:</span> <strong>{{ ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).orgName }}</strong>
            <span v-if="((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).current !== ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).orgName" class="text-small text-fog"> (đang là {{ ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).current }})</span>
          </p>
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <UiStatCard :label="capitalize(t('donVi'))" :value="(preview as GoiPreviewResponse).units.length" :note="noteOf((preview as GoiPreviewResponse).units)" />
            <UiStatCard label="Nhân sự" :value="(preview as GoiPreviewResponse).people.length" :note="noteOf((preview as GoiPreviewResponse).people)" />
            <UiStatCard label="Định mức" :value="(preview as GoiPreviewResponse).budgets.length" note="cho năm nay" />
            <UiStatCard :label="capitalize(t('quyTrinh'))" :value="(preview as GoiPreviewResponse).processes.length" :note="(preview as GoiPreviewResponse).processes.length ? noteOf((preview as GoiPreviewResponse).processes) : config.ai.forms ? 'AI đề xuất ở bước 3' : ''" />
            <UiStatCard :label="`${capitalize(t('quyTrinh'))} sẽ cài`" :value="cards.length" :note="cards.map(nameOf).join(', ') || `Không có ${t('quyTrinh')} nào: chỉ cài tổ chức`" />
          </div>
          <p v-if="already && !result" class="text-small text-steel">Tổ chức này đã có trong hệ thống. Bấm Cài vào hệ thống để cập nhật theo tệp; không tạo trùng, không xóa gì.</p>
          <p v-if="(preview as GoiPreviewResponse).warnings.length" class="text-small text-amber">Còn {{ (preview as GoiPreviewResponse).warnings.length }} điều nên xem lại ở bước 2, không chặn việc cài.</p>
          <UiAlert v-if="failure?.step === 4" tone="error">{{ failure.message }}</UiAlert>
          <ul v-if="cards.length" class="flex flex-col gap-2">
            <li v-for="c in cards" :key="c.proposal.ten" class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span class="min-w-0 font-medium wrap-anywhere">{{ c.graph?.process.name || c.proposal.ten }}</span>
              <UiBadge :tone="TONE[c.status] ?? 'neutral'">{{ c.status === 'installed' ? 'Đã cài' : c.status === 'install-failed' ? 'Chưa cài được' : 'Chờ cài' }}</UiBadge>
              <UiButton v-if="c.status === 'installed'" variant="link" :aria-label="`Mở ${c.proposal.ten} trên khung vẽ`" @click="navigate('canvasOpen', { key: c.key })">Mở trên khung vẽ</UiButton>
              <span v-if="c.status === 'install-failed'" class="min-w-0 text-small text-red wrap-anywhere">{{ c.message }}</span>
              <UiButton v-if="c.status === 'install-failed'" variant="link" :disabled="!!busy" :aria-label="`Mở ${c.proposal.ten} trên khung vẽ`" @click="draw(c)">Mở trên khung vẽ</UiButton>
              <span v-if="drawWarn === c.proposal.ten" class="text-small text-amber">Khung vẽ vẽ lại từ mô tả của AI, bản bạn đã sửa không đi theo. Bấm lần nữa để mở.</span>
            </li>
          </ul>
          <template v-if="result">
            <UiAlert v-if="!result.ok" tone="error">{{ result.message }}. Phần đã làm được giữ nguyên; sửa rồi cài lại, dữ liệu không bị nhân đôi.</UiAlert>
            <ul class="flex flex-col gap-1.5">
              <li v-for="d in result.done" :key="d" class="flex items-start gap-2"><span class="text-green" aria-hidden="true">✓</span><span class="min-w-0 wrap-anywhere">{{ d }}</span></li>
            </ul>
            <p v-if="result.ok" class="font-medium" role="status">Đã cài tổ chức và {{ installedCount }}/{{ cards.length }} {{ t('quyTrinh') }}.<span v-if="stopped" class="font-normal text-amber"> Hệ thống giới hạn số lần cài; bấm Cài lại sau một phút.</span></p>
          </template>
        </div>
        <template #footer>
          <UiButton id="pack-back-4" :disabled="!!busy" @click="go(2)">← Quay lại</UiButton>
          <UiButton id="pack-install" :variant="result?.ok ? 'secondary' : 'primary'" :disabled="!!busy || !(preview as GoiPreviewResponse).ok" @click="install">{{ result ? 'Cài lại' : 'Cài vào hệ thống' }}</UiButton>
        </template>
      </UiPanel>
    </template>

    <!-- On every step until downloaded: nothing else can show these passwords again. -->
    <UiPanel v-if="accounts.length && (on === 3 || !downloadedAt)" id="pack-accounts" flush :title="`Mật khẩu lần đầu (${accounts.length})`" description="Chỉ hiện một lần ở đây. Hãy tải về và gửi riêng cho từng người; họ phải đổi mật khẩu khi đăng nhập lần đầu.">
      <template #actions>
        <span v-if="downloadedSaid" class="text-small font-medium text-green" role="status">✓ {{ downloadedSaid }}</span>
        <UiButton id="pack-save" :variant="downloadedAt ? 'secondary' : 'primary'" @click="saveAccounts">↓ {{ downloadedAt ? 'Tải lại' : 'Tải danh sách mật khẩu' }}</UiButton>
      </template>
      <UiTable :columns="accountColumns" :rows="accounts" row-key="ma" :page-size="50" />
    </UiPanel>
  </div>
</template>
