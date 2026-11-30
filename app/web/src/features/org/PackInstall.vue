<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Installs a domain pack from files, one step per screen: choose, check, review a summary and install, then the AI proposes
     processes and draws each on a small canvas right here. A failure shows in the step it belongs to.
     The canvas opens in this tab and leads back here; the work waits in pack.ts, the first-time passwords in this tab's memory. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick } from 'vue'
import type { GoiDeXuatResponse, GoiInstallResponse, GoiPreviewResponse, SuggestedProcess } from '../../../../server/goi/types.ts'
import { api, kc } from '../../core/api.ts'
import { RUN, NAVIGATE } from '../../core/run.ts'
import { DESCRIBE_KEY } from '../../core/router.ts'
import { t, capitalize } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import { toast } from '../../ui/toast.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import UiTable from '../../ui/UiTable.vue'
import MiniCanvas from '../canvas/components/MiniCanvas.vue'
import { mergeFiles, hasFile, missingFiles, isInstalled, stepStates, reach, REQUIRED_FILES, kept, DRAW_STATE, hearDrawing, keepInBrowser, type DrawnProposal, type PackStepState } from './pack.ts'

defineProps({ busy: String })
const emit = defineEmits(['installed'])
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const { files, preview, result, suggestion, failure, asking, table, drawing, at, drawn } = kept // failure: { step, message }
const shown = ref(0) // the suggestion on screen in step 4
const drawingHere = ref<string | null>(null) // the name of the suggestion the small canvas is drawing
const runs = ref(0) // in the small canvas's key: Vẽ lại must start a new run, not keep the old board
const top = ref<HTMLElement | null>(null)
keepInBrowser((() => { try { return localStorage } catch { return null } })(), kc.tokenParsed?.preferred_username)

const stepNames = computed(() => ['Chọn tệp', 'Kiểm tra dữ liệu', 'Xem lại và cài', `AI đề xuất và vẽ ${t('quyTrinh')}`])
const furthest = computed(() => reach({ files: files.value, preview: preview.value, result: result.value }))
// A step kept from an earlier visit may no longer be reachable, e.g. its check was dropped with a new pick.
const on = computed(() => Math.min(at.value, furthest.value))
const steps = computed(() => {
  const states = stepStates({ at: on.value, files: files.value, preview: preview.value, result: result.value, suggestion: suggestion.value })
  const all = suggestion.value?.processes.length
  const deployed = Object.values(drawing.value).filter((d) => d.state === 'deployed').length
  return stepNames.value.map((name, i) => ({ name, state: states[i], said: i === 3 && deployed ? `Đã triển khai ${deployed}/${all}` : null }))
})
const STEP_CARD: Record<PackStepState, string> = { done: 'border-green-tint bg-green-tint/40', current: 'border-blue bg-blue-tint', bad: 'border-red bg-red-tint', next: 'border-dashed border-smoke bg-canvas' }
const STEP_MARK: Record<PackStepState, string> = { done: 'bg-green text-canvas', current: 'bg-blue text-canvas', bad: 'bg-red text-canvas', next: 'border border-dashed border-smoke text-fog' }
const STEP_SAID: Record<PackStepState, string> = { done: 'Đã xong', current: 'Đang làm', bad: 'Cần sửa', next: 'Chưa tới' }

const fileRows = computed(() => [
  { name: 'don-vi.csv', what: `Danh sách ${t('donVi')}`, columns: 'ma_dv, ten, truong' },
  { name: 'nhan-vien.csv', what: 'Danh sách nhân sự', columns: 'ma, ho_ten, don_vi, chuc_vu; có thể thêm vai_tro, email' },
  { name: 'dinh-muc.csv', what: `Định mức chi năm nay của từng ${t('donVi')}`, columns: 'don_vi, han_muc, nguong_truong_phong' },
  { name: 'goi.json', what: 'Tên tổ chức và từ ngữ riêng', columns: 'orgName, terms' },
  { name: 'mo-ta.txt', what: 'Tổ chức tự mô tả bằng lời, để AI đọc', columns: `không có thì AI chỉ dựa vào ${t('phongBan')} và chức vụ` },
].map((r) => ({ ...r, required: REQUIRED_FILES.includes(r.name), chosen: hasFile(files.value, r.name) })))
const extraFiles = computed(() => files.value.map((f) => f.name).filter((n) => !fileRows.value.some((r) => r.name === n.toLowerCase())))
const missing = computed(() => missingFiles(files.value))
const installed = computed(() => isInstalled(preview.value, result.value))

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
const searchPeople = (p: GoiPreviewResponse['people'][number]): unknown[] => `${p.hoTen} ${p.ma} ${unitName(p.donVi)} ${p.chucVu}` as unknown as unknown[]
const newOf = (rows: { status: string }[]) => rows.filter((r) => r.status === 'new').length
const noteOf = (rows: { status: string }[]) => `${newOf(rows)} thêm mới, ${rows.length - newOf(rows)} cập nhật`
const summary = computed(() => {
  const p = preview.value
  return p ? `${p.units.length} ${t('donVi')}, ${p.people.length} người, ${p.budgets.length} định mức, ${p.processes.length} ${t('quyTrinh')}` : ''
})
const proposal = computed(() => suggestion.value?.processes[Math.min(shown.value, suggestion.value.processes.length - 1)] ?? null)

// Each step is its own screen, so moving brings the step bar back into view.
async function go(i: number) {
  if (i < 0 || i > furthest.value) return
  at.value = i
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
  preview.value = result.value = suggestion.value = failure.value = null
  drawing.value = {}
  drawn.value = {}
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
  files.value = []
  preview.value = result.value = suggestion.value = failure.value = null
  drawing.value = {}
  drawn.value = {}
  at.value = 0
}
const install = () => act(3, 'Đang cài gói, có thể mất một phút…', async () => {
  result.value = await api<GoiInstallResponse>('/admin/goi/cai', { method: 'POST', body: { files: files.value } })
  emit('installed')
  if (result.value.ok) toast({ title: 'Đã cài gói. Hãy lưu mật khẩu lần đầu, rồi sang bước 4.' })
})
const askAi = () => act(4, 'AI đang đọc tệp…', async () => {
  asking.value = true
  try {
    suggestion.value = await api<GoiDeXuatResponse>('/admin/goi/de-xuat', { method: 'POST', body: { files: files.value } })
    drawing.value = {}
    drawn.value = {}
    drawingHere.value = null
    shown.value = 0
  } finally {
    asking.value = false
  }
})
// What the small canvas drew goes over as is, so the canvas shows the same drawing; else the text, for the canvas's AI.
// It waits in the browser, not in the address: sign-in carries the address and refuses a long one.
function draw(p: SuggestedProcess) {
  const id = Date.now().toString(36)
  try {
    localStorage.setItem(`${DESCRIBE_KEY}${id}`, drawn.value[p.ten] ? JSON.stringify(drawn.value[p.ten].input) : p.moTaVe)
  } catch {
    toast({ title: 'Trình duyệt chặn lưu tạm. Hãy mở "Xem mô tả", sao chép rồi dán vào khung vẽ.' })
    return
  }
  hearDrawing()
  drawing.value[p.ten] = { id, state: 'opened' }
  navigate('canvas', {}, { 'mo-ta': id })
}
// Only a deployed process is on the server; a drawing that is not yet deployed is the new-process draft.
// @ts-expect-error pack.test.ts asserts this exact line verbatim
const openDrawn = (d) => (d.state === 'deployed' && d.key ? navigate('canvasOpen', { key: d.key }) : navigate('canvas'))
// A new drawing replaces the old one here; a canvas tab it was opened in keeps its own state.
function redraw(p: SuggestedProcess) {
  const { [p.ten]: _old, ...rest } = drawn.value
  drawn.value = rest
  delete drawing.value[p.ten]
  drawingHere.value = p.ten
  runs.value++
}
function onDrawn(p: SuggestedProcess, d: DrawnProposal) {
  drawn.value = { ...drawn.value, [p.ten]: d }
  drawingHere.value = null
}
function saveAccounts() {
  const quote = (v: unknown) => `"${String(v).replaceAll('"', '""')}"`
  const csv = [['Họ tên', 'Tên đăng nhập', 'Mật khẩu lần đầu'], ...result.value!.accounts.map((a) => [a.hoTen, a.ma, a.matKhau])].map((r) => r.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'mat-khau-lan-dau.csv' })
  a.click()
  URL.revokeObjectURL(url)
}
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
          <UiButton id="pack-next-2" variant="primary" :disabled="!!busy || !preview?.ok" @click="go(2)">Tiếp theo: xem lại và cài →</UiButton>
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

    <!-- Step 3: a summary of what changes, then the install. -->
    <template v-if="on === 2">
      <UiPanel id="pack-step-3" title="Bước 3. Xem lại và cài" :description="result?.ok ? 'Đã ghi vào hệ thống. Cài lại nhiều lần vẫn an toàn.' : 'Đây là những gì sẽ thay đổi. Người đã có được cập nhật và giữ vai trò cũ; không xóa gì. Cài lại nhiều lần vẫn an toàn.'">
        <div class="flex flex-col gap-4">
          <p v-if="(preview as GoiPreviewResponse).org" class="wrap-anywhere">
            <span class="text-steel">Tên tổ chức:</span> <strong>{{ ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).orgName }}</strong>
            <span v-if="((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).current !== ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).orgName" class="text-small text-fog"> (đang là {{ ((preview as GoiPreviewResponse).org as NonNullable<GoiPreviewResponse['org']>).current }})</span>
          </p>
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <UiStatCard :label="capitalize(t('donVi'))" :value="(preview as GoiPreviewResponse).units.length" :note="noteOf((preview as GoiPreviewResponse).units)" />
            <UiStatCard label="Nhân sự" :value="(preview as GoiPreviewResponse).people.length" :note="noteOf((preview as GoiPreviewResponse).people)" />
            <UiStatCard label="Định mức" :value="(preview as GoiPreviewResponse).budgets.length" note="cho năm nay" />
            <UiStatCard :label="capitalize(t('quyTrinh'))" :value="(preview as GoiPreviewResponse).processes.length" :note="(preview as GoiPreviewResponse).processes.length ? noteOf((preview as GoiPreviewResponse).processes) : 'AI đề xuất ở bước 4'" />
          </div>
          <p v-if="(preview as GoiPreviewResponse).warnings.length" class="text-small text-amber">Còn {{ (preview as GoiPreviewResponse).warnings.length }} điều nên xem lại ở bước 2, không chặn việc cài.</p>
          <UiAlert v-if="failure?.step === 3" tone="error">{{ failure.message }}</UiAlert>
          <template v-if="result">
            <UiAlert v-if="!result.ok" tone="error">{{ result.message }}. Phần đã làm được giữ nguyên; sửa rồi cài lại, dữ liệu không bị nhân đôi.</UiAlert>
            <ul class="flex flex-col gap-1.5">
              <li v-for="d in result.done" :key="d" class="flex items-start gap-2"><span class="text-green" aria-hidden="true">✓</span><span class="min-w-0 wrap-anywhere">{{ d }}</span></li>
            </ul>
          </template>
        </div>
        <template #footer>
          <UiButton id="pack-back-3" :disabled="!!busy" @click="go(1)">← Quay lại</UiButton>
          <span class="flex flex-wrap items-center gap-3">
            <UiButton id="pack-install" :variant="installed ? 'secondary' : 'primary'" :disabled="!!busy || !(preview as GoiPreviewResponse).ok" @click="install">{{ result || installed ? 'Cài lại' : 'Cài vào hệ thống' }}</UiButton>
            <UiButton id="pack-next-3" variant="primary" :disabled="!!busy || !installed" @click="go(3)">Tiếp theo: AI đề xuất và vẽ →</UiButton>
          </span>
        </template>
      </UiPanel>

      <UiPanel v-if="result?.accounts?.length" flush :title="`Mật khẩu lần đầu (${result.accounts.length})`" description="Chỉ hiện một lần ở đây. Hãy lưu lại và gửi riêng cho từng người; họ phải đổi mật khẩu khi đăng nhập lần đầu.">
        <template #actions><UiButton id="pack-save" variant="primary" @click="saveAccounts">↓ Tải danh sách mật khẩu</UiButton></template>
        <UiTable :columns="accountColumns" :rows="result.accounts" row-key="ma" :page-size="50" />
      </UiPanel>
    </template>

    <!-- Step 4: the AI proposes processes; each is drawn on a small canvas here, then opened on the canvas to deploy. -->
    <UiPanel v-if="on === 3" id="pack-step-4" :title="`Bước 4. AI đề xuất và vẽ ${t('quyTrinh')}`"
      :description="`AI đọc mô tả, ${t('phongBan')}, chức vụ và định mức trong tệp; không nhận họ tên, email. AI không ghi gì vào hệ thống: bạn xem bản vẽ, mở trên khung vẽ rồi mới triển khai.`">
      <template #actions>
        <UiButton id="pack-ai" :variant="suggestion ? 'secondary' : 'primary'" :disabled="!!busy || !(preview as GoiPreviewResponse).ok || !!drawingHere" @click="askAi">{{ asking ? 'AI đang đọc, khoảng 15 giây…' : suggestion ? '✦ Đề xuất lại' : `✦ AI đề xuất ${t('quyTrinh')}` }}</UiButton>
      </template>
      <div class="flex flex-col gap-4">
        <UiAlert v-if="failure?.step === 4" tone="error">{{ failure.message }}</UiAlert>
        <p v-if="!suggestion && !hasFile(files, 'mo-ta.txt')" class="text-small text-amber">Chưa có mo-ta.txt nên AI chỉ dựa vào {{ t('phongBan') }} và chức vụ.</p>
        <p v-if="!suggestion" class="text-steel">Bấm nút ở góc trên để AI đề xuất {{ t('quyTrinh') }} nên làm trước, rồi chọn từng đề xuất để AI vẽ ngay tại đây.</p>
        <template v-else>
          <div role="tablist" :aria-label="`Các ${t('quyTrinh')} AI đề xuất`" class="flex flex-wrap gap-2">
            <button v-for="(p, i) in suggestion.processes" :id="`pack-proposal-${i}`" :key="p.ten" type="button" role="tab" :aria-selected="proposal === p" aria-controls="pack-proposal"
              class="flex min-h-9 cursor-pointer items-center gap-2 rounded-button border px-3 py-1.5 text-left font-medium"
              :class="proposal === p ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="shown = i">
              <span class="grid size-5.5 shrink-0 place-items-center rounded-pill bg-canvas text-micro" aria-hidden="true">{{ drawing[p.ten]?.state === 'deployed' || drawn[p.ten] ? '✓' : i + 1 }}</span>
              <span class="min-w-0 wrap-anywhere">{{ p.ten }}</span>
            </button>
          </div>
          <section v-if="proposal" id="pack-proposal" role="tabpanel" :aria-labelledby="`pack-proposal-${suggestion.processes.indexOf(proposal)}`" class="flex flex-col gap-3">
            <p class="wrap-anywhere">{{ proposal.lyDo }}</p>
            <p class="rounded-input bg-paper-soft px-2.5 py-2 text-small wrap-anywhere"><span class="font-medium">{{ capitalize(t('nguoiDuyet')) }}:</span> {{ proposal.nguoiDuyet }}</p>
            <details class="text-small"><summary class="cursor-pointer text-steel">Xem mô tả AI dùng để vẽ</summary><p class="mt-1 wrap-anywhere">{{ proposal.moTaVe }}</p></details>
            <!-- Keyed by the name and the run, so each suggestion and each Vẽ lại gets its own board and its own run. -->
            <MiniCanvas v-if="drawn[proposal.ten] || drawingHere === proposal.ten" :key="`${proposal.ten}#${runs}`" :description="proposal.moTaVe" :drawn="drawn[proposal.ten] ?? null"
              @drawn="onDrawn(proposal, $event)" @close="drawingHere = null" />
            <p v-if="drawing[proposal.ten]" class="flex flex-wrap items-center gap-2" role="status">
              <UiBadge :tone="DRAW_STATE[drawing[proposal.ten].state].tone">{{ DRAW_STATE[drawing[proposal.ten].state].text }}</UiBadge>
              <span v-if="drawing[proposal.ten].name" class="min-w-0 text-small text-steel wrap-anywhere">{{ drawing[proposal.ten].name }}</span>
            </p>
            <div v-if="drawing[proposal.ten]?.state === 'drawn' && drawing[proposal.ten].todo" class="text-small" role="status">
              <p v-if="!(drawing[proposal.ten].todo as string[]).length" class="text-green">Không còn lỗi: mở bản vẽ, xem lại rồi bấm Triển khai bản mới.</p>
              <template v-else>
                <p class="font-medium text-amber">Còn {{ (drawing[proposal.ten].todo as string[]).length }} việc trước khi triển khai, làm trên khung vẽ:</p>
                <ul class="list-disc pl-5"><li v-for="x in drawing[proposal.ten].todo" :key="x" class="wrap-anywhere">{{ x }}</li></ul>
              </template>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <UiButton v-if="!drawn[proposal.ten] && drawingHere !== proposal.ten" id="pack-draw-here" variant="primary" :disabled="!!busy || !!drawingHere" :aria-label="`AI vẽ ${proposal.ten} tại đây`" @click="drawingHere = proposal.ten">✦ AI vẽ {{ t('quyTrinh') }} này</UiButton>
              <UiButton v-if="['drawn', 'deployed'].includes(drawing[proposal.ten]?.state)" :variant="drawing[proposal.ten].state === 'deployed' ? 'secondary' : 'primary'" :aria-label="`Mở ${proposal.ten} trên khung vẽ`" @click="openDrawn(drawing[proposal.ten])">{{ drawing[proposal.ten].state === 'deployed' ? 'Mở trên khung vẽ' : 'Mở bản vẽ' }}</UiButton>
              <UiButton v-else-if="drawn[proposal.ten]" id="pack-open" variant="primary" :disabled="!!busy" :aria-label="`Mở ${proposal.ten} trên khung vẽ để triển khai`" @click="draw(proposal)">Mở trên khung vẽ để triển khai →</UiButton>
              <UiButton v-if="drawn[proposal.ten] && drawing[proposal.ten]?.state !== 'deployed'" variant="link" :disabled="!!busy || !!drawingHere" :aria-label="`Vẽ lại ${proposal.ten}`" @click="redraw(proposal)">Vẽ lại</UiButton>
            </div>
          </section>
          <UiAlert v-if="suggestion.notes.length" tone="wait">
            <p class="font-semibold">AI nhận xét về cách bố trí (chỉ là gợi ý, hệ thống không tự đổi gì):</p>
            <ul class="mt-1 list-disc pl-5"><li v-for="n in suggestion.notes" :key="n">{{ n }}</li></ul>
          </UiAlert>
          <p class="text-small text-fog">AI chỉ đề xuất, chưa có bài đo chất lượng riêng. Trên khung vẽ, bạn chọn ai được gửi và xem lại bản vẽ rồi mới triển khai.</p>
        </template>
      </div>
      <template #footer>
        <UiButton id="pack-back-4" :disabled="!!busy" @click="go(2)">← Quay lại</UiButton>
      </template>
    </UiPanel>
  </div>
</template>
