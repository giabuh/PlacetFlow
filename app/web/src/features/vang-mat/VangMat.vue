<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Thử vắng mặt (spec 8, C4): who holds each review role alone, and what would wait if chosen people were away for some
     days. GET /api/vang-mat fills the first table and the picker, GET /api/vang-mat/thu answers one try. Nothing is stored. -->
<script setup>
import { ref, computed, inject, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { dateTime } from '../../core/format.js'
import { T, t } from '../../core/terms.js'
import { input } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { summary, summaryTone, noteLines, mucBadge, needsHolder, validInput, MAX_PEOPLE, MAX_DAYS } from './vang-mat.js'

defineProps({ busy: String })
const run = inject(RUN)

const overview = ref(null)
const loadFailed = ref(false)
const picked = ref([])
const soNgay = ref(5)
const result = ref(null)
const formError = ref('')
let lastQuery = ''
const fieldsetEl = ref(null)
const daysEl = ref(null)
let alive = true
let seenOverview = 0
let seenTry = 0
onBeforeUnmount(() => { alive = false })

// The latest request wins: a slower answer for an earlier call is dropped.
function sendTry(query) {
  lastQuery = query
  const mine = ++seenTry
  return run('Đang thử…', async () => {
    try {
      const found = await api(`/vang-mat/thu?${query}`)
      if (mine === seenTry) result.value = found
    } catch (e) {
      // An old answer must not stay under the error of the new one.
      if (alive && mine === seenTry) { result.value = null; throw e }
    }
  })
}
function load() {
  const mine = ++seenOverview
  run('Đang tải…', async () => {
    try {
      const found = await api('/vang-mat')
      if (mine !== seenOverview) return
      overview.value = found
      loadFailed.value = false
      const known = new Set(found.nguoi.map((p) => p.username))
      picked.value = picked.value.filter((u) => known.has(u))
    } catch (e) {
      if (alive && mine === seenOverview) { loadFailed.value = true; throw e }
    }
  })
  // "Làm mới" also asks the last try again, so the list of stalled work is as fresh as the table above it.
  if (lastQuery) sendTry(lastQuery)
}
onMounted(load)
watch(inject(RELOAD), load)

function tryIt() {
  formError.value = validInput({ nguoi: picked.value, soNgay: soNgay.value }) ?? ''
  if (formError.value) {
    // The first invalid control takes focus, and the message (role=alert) is read out.
    nextTick(() => (peopleBad.value ? fieldsetEl.value : daysEl.value)?.focus())
    return
  }
  const query = `nguoi=${encodeURIComponent(picked.value.join(','))}&soNgay=${Number(soNgay.value)}`
  sendTry(query)
}
watch([picked, soNgay], () => { formError.value = '' })
const peopleBad = computed(() => !!formError.value && (picked.value.length < 1 || picked.value.length > MAX_PEOPLE))

const roles = computed(() => overview.value?.vaiTro ?? [])
const people = computed(() => overview.value?.nguoi ?? [])
const label = computed(() => Object.fromEntries(roles.value.map((r) => [r.ma, r.ten])))
const processName = computed(() => Object.fromEntries((overview.value?.processes ?? []).map((p) => [p.key, p.name])))
const roleNames = (p) => p.vaiTro.map((ma) => label.value[ma] ?? ma).join(', ')
const full = computed(() => picked.value.length >= MAX_PEOPLE)
const names = (list) => list.map((p) => p.name).join(', ') || '—'

const roleColumns = [
  { key: 'ten', label: 'Vai trò', primary: true },
  { key: 'muc', label: 'Mức' },
  { key: 'nguoi', label: 'Người giữ', class: 'min-w-40 whitespace-normal' },
  { key: 'dangCho', label: 'Đang chờ' },
  { key: 'quyetDinh90', label: 'Quyết định 90 ngày' },
  { key: 'buoc', label: 'Bước', class: 'min-w-40 whitespace-normal' },
]
const stalledColumns = computed(() => [
  { key: 'title', label: T('hoSo'), primary: true },
  { key: 'quyTrinhTen', label: T('quyTrinh') },
  { key: 'buoc', label: 'Bước' },
  { key: 'initiator', label: T('nguoiGui') },
  { key: 'since', label: 'Chờ từ' },
  { key: 'lyDo', label: 'Vì sao tắc', class: 'min-w-60 whitespace-normal' },
])
const forecastColumns = [
  { key: 'name', label: 'Người vắng', primary: true },
  { key: 'quyetDinh90', label: 'Quyết định 90 ngày' },
  { key: 'duKien', label: 'Dự kiến phải chờ' },
  { key: 'motMinh', label: 'Giữ một mình', class: 'min-w-40 whitespace-normal' },
  { key: 'thay', label: 'Người thay', class: 'min-w-40 whitespace-normal' },
]
const rolesOf = (list) => list.map((r) => r.ten).join(', ') || '—'
const stalled = computed(() => result.value?.tac ?? [])
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="overview?.limited" tone="wait">Chỉ đọc được một phần dữ liệu vì có quá nhiều việc đang mở; số liệu có thể thấp hơn thực tế.</UiAlert>

    <UiPanel flush title="Người then chốt" description="Mỗi vai trò duyệt do ai giữ, và bao nhiêu việc dựa vào họ.">
      <UiTable :columns="roleColumns" :rows="roles" row-key="ma" :page-size="20" :empty="overview ? 'Chưa có vai trò duyệt nào.' : loadFailed ? 'Không đọc được dữ liệu, hãy làm mới.' : 'Đang tải…'">
        <template #cell-ten="{ row }">
          <span class="block font-medium">{{ row.ten }}</span>
          <span v-if="needsHolder(row.muc)" class="block text-micro text-amber">Giao thêm người giữ vai trò này để không bị tắc khi vắng</span>
        </template>
        <template #cell-muc="{ row }"><UiBadge :tone="mucBadge(row.muc).tone">{{ mucBadge(row.muc).text }}</UiBadge></template>
        <template #cell-nguoi="{ row }">{{ names(row.nguoi) }}</template>
        <template #cell-buoc="{ row }">{{ row.buoc.map((b) => `${b.ten} (${processName[b.quyTrinh] ?? b.quyTrinh})`).join(', ') || '—' }}</template>
      </UiTable>
    </UiPanel>

    <UiPanel title="Thử vắng mặt" description="Chọn người và số ngày; kết quả chỉ để xem, không lưu lại.">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="tryIt">
        <fieldset ref="fieldsetEl" tabindex="-1" class="min-w-0" :aria-describedby="peopleBad ? 'vm-form-error' : undefined">
          <legend class="mb-2 text-small font-medium">Người vắng (chọn tối đa {{ MAX_PEOPLE }})</legend>
          <ul class="grid gap-2 sm:grid-cols-2">
            <li v-for="p in people" :key="p.username">
              <label class="flex items-start gap-2">
                <input v-model="picked" type="checkbox" :value="p.username" :disabled="full && !picked.includes(p.username)" class="mt-1" />
                <span class="min-w-0"><span class="block font-medium">{{ p.name }}</span><span class="block text-small text-fog">{{ roleNames(p) }}</span></span>
              </label>
            </li>
          </ul>
          <p v-if="overview && !people.length" class="text-fog">Chưa có ai giữ vai trò duyệt.</p>
          <p v-if="formError && peopleBad" id="vm-form-error" role="alert" class="mt-2 text-small text-red-deep">{{ formError }}</p>
        </fieldset>
        <UiField id="vm-days" label="Số ngày vắng" class="max-w-xs">
          <input id="vm-days" ref="daysEl" v-model.number="soNgay" type="number" inputmode="numeric" min="1" :max="MAX_DAYS" step="1" :class="input"
            :aria-invalid="formError && !peopleBad ? 'true' : undefined" :aria-describedby="formError && !peopleBad ? 'vm-form-error' : undefined" />
        </UiField>
        <p v-if="formError && !peopleBad" id="vm-form-error" role="alert" class="text-small text-red-deep">{{ formError }}</p>
        <div><UiButton type="submit" variant="primary" :disabled="!!busy || !people.length">Thử</UiButton></div>
      </form>
    </UiPanel>

    <!-- One persistent live region holding only the summary: it is in the page before the first answer, so a screen reader
         hears each new one without reading the tables. -->
    <div aria-live="polite">
      <UiAlert v-if="result" :tone="summaryTone(result)">{{ summary(result) }}</UiAlert>
    </div>
    <template v-if="result">
      <UiAlert v-if="result.limited" tone="wait">Chỉ đọc được một phần dữ liệu vì có quá nhiều việc đang mở; kết quả có thể thấp hơn thực tế.</UiAlert>
      <p v-for="line in noteLines(result)" :key="line">{{ line }}</p>

        <UiPanel flush title="Việc sẽ tắc">
          <UiTable :columns="stalledColumns" :rows="stalled" row-key="processInstanceId" :page-size="10" empty="Không có việc nào bị tắc.">
            <template #cell-title="{ row }"><span class="font-medium">{{ row.title }}</span></template>
            <template #cell-since="{ row }">{{ dateTime(row.since) }}</template>
          </UiTable>
        </UiPanel>

        <UiPanel v-if="result.coNguoiThay.length" title="Việc chuyển sang người khác">
          <ul class="flex flex-col gap-1.5">
            <li v-for="c in result.coNguoiThay" :key="c.ma">Vai trò {{ c.ten }}: {{ c.count }} việc, {{ c.thay.join(', ') }} thay</li>
          </ul>
        </UiPanel>

        <UiPanel flush title="Dự báo quyết định phải chờ" description="Ước tính từ 90 ngày gần nhất.">
          <UiTable :columns="forecastColumns" :rows="result.duBao" row-key="username" :page-size="10" empty="Không có dự báo.">
            <template #cell-name="{ row }"><span class="font-medium">{{ row.name }}</span></template>
            <template #cell-motMinh="{ row }">{{ rolesOf(row.motMinh) }}</template>
            <template #cell-thay="{ row }">{{ row.thay.join(', ') || '—' }}</template>
          </UiTable>
        </UiPanel>
    </template>
  </div>
</template>
