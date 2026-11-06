<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Installs a domain pack from files, in four numbered steps: choose, check, install, ask the AI what to draw first.
     A failure shows in the step it belongs to, because the shared message sits at the top of a long page.
     The canvas opens in this tab and leads back here; the work waits in pack.js, the first-time passwords in this tab's memory. -->
<script setup>
import { ref, computed, inject, nextTick } from 'vue'
import { api, kc } from '../../core/api.js'
import { RUN, NAVIGATE } from '../../core/run.js'
import { DESCRIBE_KEY } from '../../core/router.js'
import { t, capitalize } from '../../core/terms.js'
import { toast } from '../../ui/toast.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import UiTable from '../../ui/UiTable.vue'
import { mergeFiles, hasFile, missingFiles, isInstalled, stepStates, REQUIRED_FILES, kept, DRAW_STATE, hearDrawing, keepInBrowser } from './pack.js'

defineProps({ busy: String })
const emit = defineEmits(['installed'])
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const { files, preview, result, suggestion, failure, asking, table, drawing } = kept // failure: { step, message }
const confirming = ref(false)
keepInBrowser((() => { try { return localStorage } catch { return null } })(), kc.tokenParsed?.preferred_username)

const stepNames = computed(() => ['Chọn tệp', 'Kiểm tra dữ liệu', 'Cài vào hệ thống', `AI đề xuất ${t('quyTrinh')}`])
const steps = computed(() => {
  const states = stepStates({ files: files.value, preview: preview.value, result: result.value, suggestion: suggestion.value })
  const all = suggestion.value?.processes.length
  const deployed = Object.values(drawing.value).filter((d) => d.state === 'deployed').length
  return stepNames.value.map((name, i) => ({ name, state: states[i], said: i === 3 && deployed ? `Đã triển khai ${deployed}/${all}` : null }))
})
const STEP_CARD = { done: 'border-green-tint bg-green-tint/40', current: 'border-blue bg-blue-tint', bad: 'border-red bg-red-tint', next: 'border-dashed border-smoke bg-canvas' }
const STEP_MARK = { done: 'bg-green text-canvas', current: 'bg-blue text-canvas', bad: 'bg-red text-canvas', next: 'border border-dashed border-smoke text-fog' }
const STEP_SAID = { done: 'Đã xong', current: 'Đang làm', bad: 'Cần sửa', next: 'Chưa tới' }

const fileRows = computed(() => [
  { name: 'don-vi.csv', what: `Danh sách ${t('donVi')}`, columns: 'ma_dv, ten, truong' },
  { name: 'nhan-vien.csv', what: 'Danh sách nhân sự', columns: 'ma, ho_ten, don_vi, chuc_vu; có thể thêm vai_tro, email' },
  { name: 'dinh-muc.csv', what: `Định mức chi năm nay của từng ${t('donVi')}`, columns: 'don_vi, han_muc, nguong_truong_phong' },
  { name: 'goi.json', what: 'Tên tổ chức và từ ngữ riêng', columns: 'orgName, terms' },
  { name: 'mo-ta.txt', what: 'Tổ chức tự mô tả bằng lời, để AI đọc', columns: `không có thì AI chỉ dựa vào ${t('phongBan')} và chức vụ` },
].map((r) => ({ ...r, required: REQUIRED_FILES.includes(r.name), chosen: hasFile(files.value, r.name) })))
const processFiles = computed(() => files.value.map((f) => f.name).filter((n) => /\.(xml|dmn)$/i.test(n)))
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
const STATUS = { new: { tone: 'good', text: 'Thêm mới' }, update: { tone: 'neutral', text: 'Cập nhật' } }
// One table at a time, so the install button stays near instead of below three long tables.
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
const money = (n) => Number(n).toLocaleString('vi-VN')
const unitName = (ma) => preview.value?.units.find((u) => u.ma === ma)?.ten ?? ma
const personName = (ma) => preview.value?.people.find((p) => p.ma === ma)?.hoTen ?? ma
const searchPeople = (p) => `${p.hoTen} ${p.ma} ${unitName(p.donVi)} ${p.chucVu}`
const newOf = (rows) => rows.filter((r) => r.status === 'new').length
const noteOf = (rows) => `${newOf(rows)} thêm mới, ${rows.length - newOf(rows)} cập nhật`
const summary = computed(() => {
  const p = preview.value
  return p ? `${p.units.length} ${t('donVi')}, ${p.people.length} người, ${p.budgets.length} định mức, ${p.processes.length} ${t('quyTrinh')}` : ''
})

const reveal = async (id) => {
  await nextTick()
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}
// The error stays in its step; run() would put it at the top of the page, out of sight.
const act = (step, label, fn) => run(label, async () => {
  failure.value = null
  try {
    await fn()
  } catch (e) {
    failure.value = { step, message: e.message }
  }
})
const check = () => act(2, 'Đang đọc tệp…', async () => {
  preview.value = await api('/admin/goi/xem-truoc', { method: 'POST', body: { files: files.value } })
  await reveal('pack-step-2')
})

// Only the latest choice may fill the page, so what is previewed is what is installed.
async function take(list) {
  const mine = ++kept.picks
  preview.value = result.value = suggestion.value = failure.value = null
  drawing.value = {}
  const read = await Promise.all([...list].map(async (f) => ({ name: f.name, content: await f.text() })))
  if (mine !== kept.picks) return
  files.value = mergeFiles(files.value, read)
  if (!missing.value.length) await check()
}
const pick = (e) => {
  const list = [...e.target.files]
  e.target.value = '' // the same file, fixed, must fire a change when picked again
  if (list.length) take(list)
}
const drop = (e) => { if (e.dataTransfer?.files?.length) take(e.dataTransfer.files) }
const clear = () => {
  kept.picks++
  files.value = []
  preview.value = result.value = suggestion.value = failure.value = null
  drawing.value = {}
}
const install = () => act(3, 'Đang cài gói, có thể mất một phút…', async () => {
  confirming.value = false
  result.value = await api('/admin/goi/cai', { method: 'POST', body: { files: files.value } })
  emit('installed')
  if (result.value.ok) toast({ title: suggestion.value ? 'Đã cài gói. Hãy lưu mật khẩu, rồi kéo xuống bấm Vẽ trên khung vẽ.' : 'Đã cài gói' })
  await reveal('pack-step-3')
})
const askAi = () => act(4, 'AI đang đọc tệp…', async () => {
  asking.value = true
  try {
    suggestion.value = await api('/admin/goi/de-xuat', { method: 'POST', body: { files: files.value } })
    drawing.value = {}
  } finally {
    asking.value = false
  }
})
// The text waits in the browser, not in the address: sign-in carries the address and refuses a long one.
function draw(p) {
  const id = Date.now().toString(36)
  try {
    localStorage.setItem(`${DESCRIBE_KEY}${id}`, p.moTaVe)
  } catch {
    toast({ title: 'Trình duyệt chặn lưu tạm. Hãy mở "Xem mô tả", sao chép rồi dán vào khung vẽ.' })
    return
  }
  hearDrawing()
  drawing.value[p.ten] = { id, state: 'opened' }
  navigate('canvas', {}, { 'mo-ta': id })
}
// Only a deployed process is on the server; a drawing that is not yet deployed is the new-process draft.
const openDrawn = (d) => (d.state === 'deployed' && d.key ? navigate('canvasOpen', { key: d.key }) : navigate('canvas'))
function saveAccounts() {
  const quote = (v) => `"${String(v).replaceAll('"', '""')}"`
  const csv = [['Họ tên', 'Tên đăng nhập', 'Mật khẩu lần đầu'], ...result.value.accounts.map((a) => [a.hoTen, a.ma, a.matKhau])].map((r) => r.map(quote).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'mat-khau-lan-dau.csv' })
  a.click()
  URL.revokeObjectURL(url)
}
</script>
<template>
  <div class="flex flex-col gap-4">
    <ol class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" aria-label="Các bước cài gói">
      <li v-for="(s, i) in steps" :key="s.name" class="flex items-center gap-2.5 rounded-card border p-3" :class="STEP_CARD[s.state]"
        :aria-current="s.state === 'current' ? 'step' : undefined">
        <span class="grid size-7 shrink-0 place-items-center rounded-pill text-small font-semibold" :class="STEP_MARK[s.state]" aria-hidden="true">{{ s.state === 'done' ? '✓' : s.state === 'bad' ? '!' : i + 1 }}</span>
        <span class="min-w-0">
          <span class="block text-micro text-fog">{{ s.said ?? STEP_SAID[s.state] }}</span>
          <span class="block font-semibold wrap-anywhere">{{ s.name }}</span>
        </span>
      </li>
    </ol>

    <UiPanel id="pack-step-1" title="Bước 1. Chọn tệp" description="Chọn nhiều tệp một lúc hoặc từng tệp. Chọn lại một tệp đã sửa thì tệp mới thay tệp cũ. CSV lưu dạng UTF-8; số tiền viết liền, không dấu chấm.">
      <div class="flex flex-col gap-4">
        <label for="pack-files" class="flex cursor-pointer items-center justify-center gap-2 rounded-card border border-dashed border-smoke bg-paper-soft px-4 text-center hover:border-blue hover:bg-blue-tint focus-within:border-blue focus-within:shadow-ring"
          :class="preview ? 'flex-row flex-wrap py-3' : 'flex-col py-6'" @dragover.prevent @drop.prevent="drop">
          <input id="pack-files" class="sr-only" type="file" multiple accept=".csv,.json,.txt,.xml,.dmn" :disabled="!!busy" @change="pick" />
          <span class="inline-flex h-9 items-center rounded-button border px-3.5 font-medium" :class="preview ? 'border-smoke bg-canvas text-charcoal' : 'border-blue bg-blue text-canvas shadow-subtle'">{{ preview ? 'Chọn thêm hoặc thay tệp' : 'Chọn tệp từ máy' }}</span>
          <span class="text-small text-steel">hoặc kéo thả các tệp vào đây</span>
        </label>
        <ul v-if="preview" class="flex flex-wrap gap-2" aria-label="Các tệp đã chọn">
          <li v-for="f in files" :key="f.name"><UiBadge tone="good">{{ f.name }}</UiBadge></li>
        </ul>
        <ul v-else class="divide-y divide-ash rounded-card border border-ash">
          <li v-for="r in fileRows" :key="r.name" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
            <span class="grid size-5.5 shrink-0 place-items-center rounded-pill text-micro font-semibold" :class="r.chosen ? 'bg-green text-canvas' : 'border border-dashed border-smoke text-fog'" aria-hidden="true">{{ r.chosen ? '✓' : '' }}</span>
            <span class="min-w-0 flex-1 basis-56">
              <span class="block font-semibold wrap-anywhere">{{ r.name }}<span class="font-normal text-steel"> · {{ r.what }}</span></span>
              <span class="block text-small text-fog wrap-anywhere">{{ r.columns }}</span>
            </span>
            <UiBadge :tone="r.chosen ? 'good' : r.required ? 'wait' : 'neutral'">{{ r.chosen ? 'Đã chọn' : r.required ? 'Bắt buộc, chưa chọn' : 'Không bắt buộc' }}</UiBadge>
          </li>
        </ul>
        <p v-if="processFiles.length && !preview" class="text-small text-steel wrap-anywhere">Tệp {{ t('quyTrinh') }} đã chọn: {{ processFiles.join(', ') }}</p>
      </div>
      <template v-if="files.length" #footer>
        <span class="text-small" :class="missing.length ? 'text-amber' : 'text-green'">{{ missing.length ? `Còn thiếu: ${missing.join(', ')}` : `Đã chọn ${files.length} tệp` }}</span>
        <UiButton id="pack-clear" :disabled="!!busy" @click="clear">Bỏ chọn tất cả</UiButton>
      </template>
    </UiPanel>

    <UiAlert v-if="failure?.step === 2" tone="error">{{ failure.message }}</UiAlert>

    <template v-if="preview">
      <UiPanel id="pack-step-2" class="scroll-mt-20" title="Bước 2. Kiểm tra dữ liệu" description="Đây là những gì sẽ vào hệ thống. Chưa có gì được ghi.">
        <div class="flex flex-col gap-4">
          <p v-if="preview.org" class="wrap-anywhere">
            <span class="text-steel">Tên tổ chức:</span> <strong>{{ preview.org.orgName }}</strong>
            <span v-if="preview.org.current !== preview.org.orgName" class="text-small text-fog"> (đang là {{ preview.org.current }})</span>
          </p>
          <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <UiStatCard :label="capitalize(t('donVi'))" :value="preview.units.length" :note="noteOf(preview.units)" />
            <UiStatCard label="Nhân sự" :value="preview.people.length" :note="noteOf(preview.people)" />
            <UiStatCard label="Định mức" :value="preview.budgets.length" note="cho năm nay" />
            <UiStatCard :label="capitalize(t('quyTrinh'))" :value="preview.processes.length" :note="preview.processes.length ? noteOf(preview.processes) : 'AI đề xuất ở bước 4'" />
          </div>
          <UiAlert v-if="preview.problems.length" tone="error">
            <p class="font-semibold">Có {{ preview.problems.length }} lỗi cần sửa. Sửa tệp rồi chọn lại tệp đó ở bước 1.</p>
            <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.problems" :key="p">{{ p }}</li></ul>
          </UiAlert>
          <UiAlert v-if="preview.warnings.length" tone="wait">
            <p class="font-semibold">Nên xem lại ({{ preview.warnings.length }}), không chặn việc cài:</p>
            <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.warnings" :key="p">{{ p }}</li></ul>
          </UiAlert>
        </div>
      </UiPanel>

      <UiPanel v-if="!result?.ok && tables.length" flush title="Xem từng bảng">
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
          <UiTable :columns="unitColumns" :rows="preview.units" row-key="ma">
            <template #cell-truong="{ row }">
              <template v-if="row.truong">{{ personName(row.truong) }}</template>
              <UiBadge v-else tone="wait">Chưa có</UiBadge>
            </template>
            <template #cell-status="{ row }"><UiBadge :tone="STATUS[row.status].tone">{{ STATUS[row.status].text }}</UiBadge></template>
          </UiTable>
        </div>
        <div v-if="shownTable === 'people'" id="pack-table-people" role="tabpanel" aria-labelledby="pack-tab-people">
          <UiTable :columns="peopleColumns" :rows="preview.people" row-key="ma" :search="searchPeople" search-label="Tìm theo tên, chức vụ…">
            <template #cell-donVi="{ row }">{{ unitName(row.donVi) }}</template>
            <template #cell-status="{ row }"><UiBadge :tone="STATUS[row.status].tone">{{ STATUS[row.status].text }}</UiBadge></template>
          </UiTable>
        </div>
        <div v-if="shownTable === 'budgets'" id="pack-table-budgets" role="tabpanel" aria-labelledby="pack-tab-budgets">
          <UiTable :columns="budgetColumns" :rows="preview.budgets" row-key="donVi">
            <template #cell-donVi="{ row }">{{ unitName(row.donVi) }}</template>
            <template #cell-hanMuc="{ row }">{{ money(row.hanMuc) }}</template>
            <template #cell-nguong="{ row }">{{ money(row.nguong) }}</template>
          </UiTable>
        </div>
        <ul v-if="shownTable === 'processes'" id="pack-table-processes" role="tabpanel" aria-labelledby="pack-tab-processes" class="flex flex-col gap-2 p-4.5">
          <li v-for="p in preview.processes" :key="p.key" class="flex flex-wrap items-center gap-2">{{ p.name }} <UiBadge :tone="STATUS[p.status].tone">{{ STATUS[p.status].text }}</UiBadge></li>
        </ul>
      </UiPanel>

      <UiPanel id="pack-step-3" class="scroll-mt-20" title="Bước 3. Cài vào hệ thống" :description="result?.ok ? 'Đã ghi vào hệ thống. Cài lại nhiều lần vẫn an toàn.' : `Sẽ ghi ${summary}. Người đã có được cập nhật và giữ vai trò cũ; không xóa gì. Cài lại nhiều lần vẫn an toàn.`">
        <div class="flex flex-col gap-4">
          <UiAlert v-if="failure?.step === 3" tone="error">{{ failure.message }}</UiAlert>
          <UiAlert v-if="!preview.ok" tone="error">Chưa cài được: còn {{ preview.problems.length }} lỗi ở bước 2.</UiAlert>
          <template v-if="result">
            <UiAlert v-if="!result.ok" tone="error">{{ result.message }}. Phần đã làm được giữ nguyên; sửa rồi cài lại, dữ liệu không bị nhân đôi.</UiAlert>
            <ul class="flex flex-col gap-1.5">
              <li v-for="d in result.done" :key="d" class="flex items-start gap-2"><span class="text-green" aria-hidden="true">✓</span><span class="min-w-0 wrap-anywhere">{{ d }}</span></li>
            </ul>
          </template>
        </div>
        <template #footer>
          <span class="text-small" :class="result?.ok ? 'text-green' : 'text-fog'">{{ result?.ok ? 'Đã cài xong' : installed ? 'Các tệp này đã được cài trước đó' : 'Chưa cài' }}</span>
          <UiButton id="pack-install" :variant="result?.ok ? 'secondary' : 'primary'" :disabled="!!busy || !preview.ok" @click="confirming = true">{{ result || installed ? 'Cài lại' : 'Cài vào hệ thống' }}</UiButton>
        </template>
      </UiPanel>

      <UiPanel v-if="result?.accounts?.length" flush :title="`Mật khẩu lần đầu (${result.accounts.length})`" description="Chỉ hiện một lần ở đây. Hãy lưu lại và gửi riêng cho từng người; họ phải đổi mật khẩu khi đăng nhập lần đầu.">
        <template #actions><UiButton id="pack-save" variant="primary" @click="saveAccounts">↓ Tải danh sách mật khẩu</UiButton></template>
        <UiTable :columns="accountColumns" :rows="result.accounts" row-key="ma" :page-size="50" />
      </UiPanel>

      <UiPanel id="pack-step-4" class="scroll-mt-20" :title="`Bước 4. AI đề xuất ${t('quyTrinh')} nên làm trước`"
        :description="`AI đọc mô tả, ${t('phongBan')}, chức vụ và định mức trong tệp; không nhận họ tên, email. AI không ghi gì vào hệ thống.`">
        <div class="flex flex-col items-start gap-3">
          <UiButton id="pack-ai" :variant="suggestion ? 'secondary' : 'primary'" :disabled="!!busy || !preview.ok" @click="askAi">{{ asking ? 'AI đang đọc, khoảng 15 giây…' : suggestion ? '✦ Đề xuất lại' : `✦ AI đề xuất ${t('quyTrinh')}` }}</UiButton>
          <p v-if="!preview.ok" class="text-small text-red-deep">Sửa các lỗi ở bước 2 thì AI mới đọc được.</p>
          <p v-else-if="!hasFile(files, 'mo-ta.txt')" class="text-small text-amber">Chưa có mo-ta.txt nên AI chỉ dựa vào {{ t('phongBan') }} và chức vụ.</p>
          <UiAlert v-if="failure?.step === 4" class="w-full" tone="error">{{ failure.message }}</UiAlert>
        </div>
      </UiPanel>

      <template v-if="suggestion">
        <UiPanel v-if="suggestion.notes.length" title="AI nhận xét về cách bố trí" description="Chỉ là gợi ý để bạn xem lại, hệ thống không tự đổi gì.">
          <ul class="list-disc pl-5"><li v-for="n in suggestion.notes" :key="n" class="mb-1">{{ n }}</li></ul>
        </UiPanel>
        <UiAlert v-if="!installed" tone="wait">Gói chưa được cài. Khung vẽ cần {{ t('donVi') }} và trưởng {{ t('donVi') }} có trong hệ thống, nên bấm <strong>Cài gói để vẽ</strong> trước; cài xong nút sẽ đổi thành <strong>Vẽ trên khung vẽ</strong>.</UiAlert>
        <div class="grid gap-3 md:grid-cols-2">
          <article v-for="(p, i) in suggestion.processes" :key="p.ten" class="flex min-w-0 flex-col gap-2.5 rounded-card border p-4.5" :class="drawing[p.ten]?.state === 'deployed' ? 'border-green-tint bg-green-tint/40' : 'border-ash bg-canvas'">
            <h4 class="flex items-start gap-2.5 text-title font-semibold">
              <span class="grid size-6 shrink-0 place-items-center rounded-pill bg-blue-tint text-small text-blue-deep" aria-hidden="true">{{ i + 1 }}</span>
              <span class="min-w-0 wrap-anywhere">{{ p.ten }}</span>
            </h4>
            <p v-if="drawing[p.ten]" class="flex flex-wrap items-center gap-2" role="status">
              <UiBadge :tone="DRAW_STATE[drawing[p.ten].state].tone">{{ DRAW_STATE[drawing[p.ten].state].text }}</UiBadge>
              <span v-if="drawing[p.ten].name" class="min-w-0 text-small text-steel wrap-anywhere">{{ drawing[p.ten].name }}</span>
            </p>
            <div v-if="drawing[p.ten]?.state === 'drawn' && drawing[p.ten].todo" class="text-small" role="status">
              <p v-if="!drawing[p.ten].todo.length" class="text-green">Không còn lỗi: mở bản vẽ, xem lại rồi bấm Triển khai bản mới.</p>
              <template v-else>
                <p class="font-medium text-amber">Còn {{ drawing[p.ten].todo.length }} việc trước khi triển khai, làm trên khung vẽ:</p>
                <ul class="list-disc pl-5"><li v-for="x in drawing[p.ten].todo" :key="x" class="wrap-anywhere">{{ x }}</li></ul>
              </template>
            </div>
            <p class="wrap-anywhere">{{ p.lyDo }}</p>
            <p class="rounded-input bg-paper-soft px-2.5 py-2 text-small wrap-anywhere"><span class="font-medium">{{ capitalize(t('nguoiDuyet')) }}:</span> {{ p.nguoiDuyet }}</p>
            <details class="text-small"><summary class="cursor-pointer text-steel">Xem mô tả AI sẽ dùng để vẽ</summary><p class="mt-1 wrap-anywhere">{{ p.moTaVe }}</p></details>
            <div class="mt-auto flex flex-wrap items-center gap-3 pt-1">
              <template v-if="installed && ['drawn', 'deployed'].includes(drawing[p.ten]?.state)">
                <UiButton :variant="drawing[p.ten].state === 'deployed' ? 'secondary' : 'primary'" :aria-label="`Mở ${p.ten} trên khung vẽ`" @click="openDrawn(drawing[p.ten])">{{ drawing[p.ten].state === 'deployed' ? 'Mở trên khung vẽ' : 'Mở bản vẽ' }}</UiButton>
                <UiButton v-if="drawing[p.ten].state === 'drawn'" variant="link" :disabled="!!busy" :aria-label="`Vẽ lại ${p.ten}`" @click="draw(p)">Vẽ lại</UiButton>
              </template>
              <UiButton v-else-if="installed" variant="primary" :disabled="!!busy" :aria-label="`Vẽ ${p.ten} trên khung vẽ`" @click="draw(p)">Vẽ trên khung vẽ</UiButton>
              <!-- Never a dead end: without the install the canvas has no approver groups to draw with, so this offers the install. -->
              <UiButton v-else variant="primary" :disabled="!!busy" :aria-label="`Cài gói trước khi vẽ ${p.ten}`" @click="confirming = true">Cài gói để vẽ</UiButton>
            </div>
          </article>
        </div>
        <p class="text-small text-fog">AI chỉ đề xuất, chưa có bài đo chất lượng riêng. Trên khung vẽ, bạn chọn ai được gửi và xem lại bản vẽ rồi mới triển khai.</p>
      </template>
    </template>
  </div>
  <UiDialog :open="confirming" title="Cài gói này?" :description="`Sẽ ghi ${summary}. Người đã có được cập nhật và giữ vai trò cũ; không xóa gì.`" confirm-label="Cài vào hệ thống"
    :busy="!!busy" @close="confirming = false" @confirm="install" />
</template>
