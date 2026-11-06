<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Installs a domain pack from files: read and show what would change, install, then ask the AI what to draw first.
     The canvas opens in a new tab so the first-time passwords and the other suggestions stay on this page. -->
<script setup>
import { ref, computed, inject } from 'vue'
import { api } from '../../core/api.js'
import { RUN } from '../../core/run.js'
import { routeOf, DESCRIBE_KEY } from '../../core/router.js'
import { t, capitalize } from '../../core/terms.js'
import { toast } from '../../ui/toast.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiTable from '../../ui/UiTable.vue'

defineProps({ busy: String })
const emit = defineEmits(['installed'])
const run = inject(RUN)
const files = ref([])
const preview = ref(null)
const result = ref(null)
const suggestion = ref(null)
const confirming = ref(false)

const statusText = { new: 'Mới', update: 'Cập nhật' }
const unitColumns = computed(() => [
  { key: 'ten', label: capitalize(t('donVi')), primary: true },
  { key: 'ma', label: 'Mã' },
  { key: 'truong', label: 'Trưởng' },
  { key: 'status', label: 'Thay đổi' },
])
const peopleColumns = computed(() => [
  { key: 'hoTen', label: 'Họ tên', primary: true },
  { key: 'ma', label: 'Tên đăng nhập' },
  { key: 'donVi', label: capitalize(t('donVi')) },
  { key: 'chucVu', label: 'Chức vụ' },
  { key: 'status', label: 'Thay đổi' },
])
const budgetColumns = computed(() => [
  { key: 'donVi', label: capitalize(t('donVi')), primary: true },
  { key: 'hanMuc', label: 'Hạn mức năm' },
  { key: 'nguong', label: 'Trưởng được duyệt đến' },
])
const accountColumns = [
  { key: 'hoTen', label: 'Họ tên', primary: true },
  { key: 'ma', label: 'Tên đăng nhập' },
  { key: 'matKhau', label: 'Mật khẩu lần đầu' },
]
const money = (n) => Number(n).toLocaleString('vi-VN')
const summary = computed(() => {
  const p = preview.value
  if (!p) return ''
  const count = (rows) => rows.filter((r) => r.status === 'new').length
  return `${p.units.length} ${t('donVi')} (${count(p.units)} mới), ${p.people.length} người (${count(p.people)} mới), ${p.budgets.length} định mức, ${p.processes.length} ${t('quyTrinh')}`
})

let chosen = 0
// Only the latest choice may fill the page, so what is previewed is what is installed.
const choose = async (e) => {
  const mine = ++chosen
  preview.value = result.value = suggestion.value = null
  const read = await Promise.all([...e.target.files].map(async (f) => ({ name: f.name, content: await f.text() })))
  if (mine !== chosen) return
  files.value = read
  if (read.length) await check(read)
}
const check = (sent) => run('Đang đọc tệp…', async () => { preview.value = await api('/admin/goi/xem-truoc', { method: 'POST', body: { files: sent } }) })
const install = () => run('Đang cài gói, có thể mất một phút…', async () => {
  result.value = await api('/admin/goi/cai', { method: 'POST', body: { files: files.value } })
  confirming.value = false
  emit('installed')
  if (result.value.ok) toast({ title: 'Đã cài gói' })
})
const askAi = () => run('AI đang đọc tệp…', async () => { suggestion.value = await api('/admin/goi/de-xuat', { method: 'POST', body: { files: files.value } }) })
// The text waits in the browser, not in the address: sign-in carries the address and refuses a long one.
function draw(p) {
  const id = Date.now().toString(36)
  try {
    localStorage.setItem(`${DESCRIBE_KEY}${id}`, p.moTaVe)
  } catch {
    toast({ title: 'Trình duyệt chặn lưu tạm. Hãy mở "Xem mô tả", sao chép rồi dán vào khung vẽ.' })
    return
  }
  window.open(routeOf('canvas', {}, { 'mo-ta': id }), '_blank', 'noopener')
}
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
  <UiPanel id="pack" title="Cài gói ngành" :description="`Dựng ${t('donVi')}, nhân sự, định mức và ${t('quyTrinh')} của tổ chức từ các tệp. Xem trước rồi mới ghi; tệp cài lại chỉ thêm hoặc cập nhật, không xóa gì.`">
    <div class="flex flex-col gap-4">
      <UiField id="pack-files" label="Các tệp của gói" hint="Bắt buộc don-vi.csv (ma_dv, ten, truong) và nhan-vien.csv (ma, ho_ten, don_vi, chuc_vu, có thể thêm vai_tro, email). Không bắt buộc: dinh-muc.csv (don_vi, han_muc, nguong_truong_phong), goi.json, mo-ta.txt, tệp BPMN và DMN. CSV lưu dạng UTF-8.">
        <input id="pack-files" type="file" multiple accept=".csv,.json,.txt,.xml,.dmn" :disabled="!!busy" @change="choose" />
      </UiField>

      <template v-if="preview && !result?.ok">
        <UiAlert v-if="preview.problems.length" tone="error">
          <p class="font-semibold">Cần sửa {{ preview.problems.length }} lỗi trước khi cài:</p>
          <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.problems" :key="p">{{ p }}</li></ul>
        </UiAlert>
        <UiAlert v-if="preview.warnings.length" tone="wait">
          <p class="font-semibold">Nên xem lại:</p>
          <ul class="mt-1 list-disc pl-5"><li v-for="p in preview.warnings" :key="p">{{ p }}</li></ul>
        </UiAlert>
        <p class="text-body">
          <template v-if="preview.org">Tổ chức: <strong>{{ preview.org.orgName }}</strong> (đang là {{ preview.org.current }}). </template>{{ summary }}.
        </p>
        <div class="flex flex-col gap-1.5">
          <h4 class="font-semibold">{{ capitalize(t('donVi')) }}</h4>
          <UiTable :columns="unitColumns" :rows="preview.units" row-key="ma">
            <template #cell-status="{ row }"><UiBadge>{{ statusText[row.status] }}</UiBadge></template>
          </UiTable>
        </div>
        <div class="flex flex-col gap-1.5">
          <h4 class="font-semibold">Nhân sự</h4>
          <UiTable :columns="peopleColumns" :rows="preview.people" row-key="ma">
            <template #cell-status="{ row }"><UiBadge>{{ statusText[row.status] }}</UiBadge></template>
          </UiTable>
        </div>
        <div v-if="preview.budgets.length" class="flex flex-col gap-1.5">
          <h4 class="font-semibold">Định mức năm nay</h4>
          <UiTable :columns="budgetColumns" :rows="preview.budgets" row-key="donVi">
            <template #cell-donVi="{ row }">{{ preview.units.find((u) => u.ma === row.donVi)?.ten ?? row.donVi }}</template>
            <template #cell-hanMuc="{ row }">{{ money(row.hanMuc) }}</template>
            <template #cell-nguong="{ row }">{{ money(row.nguong) }}</template>
          </UiTable>
        </div>
        <ul v-if="preview.processes.length" class="list-disc pl-5">
          <li v-for="p in preview.processes" :key="p.key">{{ p.name }} ({{ statusText[p.status] }})</li>
        </ul>
      </template>

      <template v-if="result">
        <UiAlert v-if="!result.ok" tone="error">
          {{ result.message }}. Phần đã làm được giữ nguyên; sửa rồi bấm Cài lại, các bước không lặp thêm dữ liệu.
        </UiAlert>
        <UiAlert v-else>Đã cài xong.</UiAlert>
        <ul class="list-disc pl-5"><li v-for="d in result.done" :key="d">{{ d }}</li></ul>
        <div v-if="result.accounts.length" class="flex flex-col gap-1.5">
          <UiAlert tone="wait">Mật khẩu chỉ hiện một lần ở đây. Hãy lưu lại và gửi riêng cho từng người; họ phải đổi mật khẩu khi đăng nhập lần đầu.</UiAlert>
          <UiTable :columns="accountColumns" :rows="result.accounts" row-key="ma" :page-size="50" />
          <div><UiButton id="pack-save" @click="saveAccounts">Lưu danh sách mật khẩu</UiButton></div>
        </div>
      </template>

      <template v-if="suggestion">
        <UiAlert v-if="suggestion.notes.length" tone="wait">
          <p class="font-semibold">AI nhận xét về cách bố trí:</p>
          <ul class="mt-1 list-disc pl-5"><li v-for="n in suggestion.notes" :key="n">{{ n }}</li></ul>
        </UiAlert>
        <div class="flex flex-col gap-3">
          <h4 class="font-semibold">{{ capitalize(t('quyTrinh')) }} AI đề xuất làm trước</h4>
          <div v-for="p in suggestion.processes" :key="p.ten" class="flex flex-col gap-1 rounded-card border border-ash p-3.5">
            <strong>{{ p.ten }}</strong>
            <p>{{ p.lyDo }}</p>
            <p class="text-small text-fog">Duyệt: {{ p.nguoiDuyet }}</p>
            <details class="text-small"><summary class="cursor-pointer text-fog">Xem mô tả</summary><p class="mt-1">{{ p.moTaVe }}</p></details>
            <div class="mt-1"><UiButton @click="draw(p)">Vẽ {{ t('quyTrinh') }} này</UiButton></div>
          </div>
          <p class="text-small text-fog">AI chỉ đề xuất, chưa có bài đo chất lượng riêng. Bạn xem lại bản vẽ trên khung vẽ rồi mới triển khai.</p>
        </div>
      </template>
    </div>
    <template v-if="preview" #footer>
      <UiButton id="pack-ai" :disabled="!!busy || !preview.ok || !result?.ok" @click="askAi">✦ AI đề xuất {{ t('quyTrinh') }}</UiButton>
      <UiButton id="pack-install" variant="primary" :disabled="!!busy || !preview.ok" @click="confirming = true">{{ result ? 'Cài lại' : 'Cài gói' }}</UiButton>
    </template>
  </UiPanel>
  <UiDialog :open="confirming" title="Cài gói này?" :description="`Sẽ ghi ${summary}. Người đã có được cập nhật và giữ vai trò cũ; không xóa gì.`" confirm-label="Cài gói"
    :busy="!!busy" @close="confirming = false" @confirm="install" />
</template>
