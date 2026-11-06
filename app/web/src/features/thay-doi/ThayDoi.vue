<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tác động thay đổi (spec 6, C4): what a change of a process touches (steps, decision rows, regulation clauses, open
     requests and their units), for the canvas draft kept in this browser or for two deployed versions; and, on demand,
     the paths the requests of a version really took beside its design. GET/POST /api/thay-doi/... answer both.
     `start` ({ processes, key, result, paths }) is shown before any request (the render tests feed it). -->
<script setup>
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { routeOf } from '../../core/router.js'
import { T, t } from '../../core/terms.js'
import { input } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBarList from '../../ui/UiBarList.vue'
import { summary, pathSummary, changeBadge, linkBadge, draftOf, stepDetail, reloadQuery } from './thay-doi.js'

const props = defineProps({ userRoles: { type: Array, default: () => [] }, username: { type: String, default: '' }, startKey: String, busy: String, start: Object })
const run = inject(RUN)
const isAdmin = computed(() => props.userRoles.includes('quan-tri-quy-trinh'))
let alive = true
onBeforeUnmount(() => { alive = false })

const processes = ref(props.start?.processes ?? null)
const key = ref(props.start?.key ?? '')
const mode = ref('phien-ban') // 'phien-ban' | 'nhap'
const tu = ref('')
const den = ref('')
const result = ref(props.start?.result ?? null)
const paths = ref(props.start?.paths ?? null)
const pathVersion = ref('')
const draft = ref(null)
let last = null // the last comparison and the last paths query, so Làm mới asks them again
let lastPaths = null
const gone = ref(false) // the draft vanished (deployed from the canvas elsewhere) before it was read
let seen = 0
let seenPaths = 0
let seenList = 0

const current = computed(() => processes.value?.find((p) => p.key === key.value) ?? null)
const versions = computed(() => (current.value ? [current.value.phienBan, ...current.value.phienBanCu] : []))
const canCompare = computed(() => versions.value.length > 1)
const pickable = computed(() => mode.value === 'nhap' ? !!draft.value : canCompare.value && Number(tu.value) < Number(den.value))

// Reading localStorage throws where the browser blocks it; a blocked one acts as an empty one.
const readDraft = () => {
  try { return isAdmin.value && key.value ? draftOf(window.localStorage, props.username, key.value) : null } catch { return null }
}
function reset() {
  const p = current.value
  den.value = p ? String(p.phienBan) : ''
  tu.value = p?.phienBanCu.length ? String(p.phienBanCu[0]) : ''
  pathVersion.value = den.value
  draft.value = readDraft()
  mode.value = draft.value ? 'nhap' : 'phien-ban'
  result.value = null
  paths.value = null
  last = null
  lastPaths = null
  gone.value = false
  seen++
  seenPaths++
}
watch(key, reset)

// The latest request wins: a slower answer for an earlier choice is dropped.
function ask(q) {
  last = q
  const mine = ++seen
  run('Đang tải…', async () => {
    try {
      const base = `/thay-doi/${encodeURIComponent(q.key)}`
      const found = q.mode === 'nhap' ? await api(`${base}/nhap`, { method: 'POST', body: q.body }) : await api(`${base}?tu=${q.tu}&den=${q.den}`)
      if (mine === seen) result.value = found
    } catch (e) {
      if (alive && mine === seen) throw e
    }
  })
}
function submit() {
  if (!pickable.value) return
  if (mode.value === 'nhap') {
    draft.value = readDraft() // the canvas may have saved a newer draft since this page opened
    if (!draft.value) { gone.value = true; mode.value = 'phien-ban'; return }
    gone.value = false
    ask({ key: key.value, mode: 'nhap', body: draft.value })
  } else {
    gone.value = false
    ask({ key: key.value, mode: 'phien-ban', tu: tu.value, den: den.value })
  }
}
function loadPaths(asked = { key: key.value, v: pathVersion.value }) {
  lastPaths = asked
  const mine = ++seenPaths
  run('Đang tải…', async () => {
    try {
      const found = await api(`/thay-doi/${encodeURIComponent(asked.key)}/duong-di?phienBan=${asked.v}`)
      if (mine === seenPaths) paths.value = found
    } catch (e) {
      if (alive && mine === seenPaths) throw e
    }
  })
}
function loadList() {
  const mine = ++seenList // the latest list answer wins
  run('Đang tải…', async () => {
    try {
      const found = await api('/thay-doi')
      if (mine !== seenList) return
      processes.value = found.processes
      const wanted = found.processes.some((p) => p.key === key.value) ? key.value : found.processes.some((p) => p.key === props.startKey) ? props.startKey : found.processes[0]?.key ?? ''
      if (wanted !== key.value) key.value = wanted
      else if (!result.value && !last) reset() // a query already asked is not dropped by a list answer
    } catch (e) {
      if (alive) throw e
    }
  })
}
onMounted(() => { if (!processes.value) loadList() })
watch(inject(RELOAD), () => {
  loadList() // a version deployed meanwhile shows in the selects
  // A draft query reads the draft again, so Làm mới sees a newer canvas save; a vanished draft falls back as submit does.
  if (last) {
    const q = reloadQuery(last, readDraft(), processes.value?.find((p) => p.key === last.key))
    if (q?.mode === 'phien-ban' && last.mode === 'nhap') { gone.value = true; mode.value = 'phien-ban'; draft.value = null; tu.value = q.tu; den.value = q.den }
    if (q) ask(q)
  }
  if (lastPaths) loadPaths(lastPaths)
})

const sentence = computed(() => summary(result.value))
const afterNote = computed(() => (result.value?.sau.loai === 'nhap' ? `bản nháp trên khung vẽ (dựa trên phiên bản ${result.value.sau.baseVersion})` : `phiên bản ${result.value?.sau.phienBan}`))
const stepCols = [
  { key: 'ten', label: 'Bước', primary: true },
  { key: 'trangThai', label: 'Thay đổi' },
  { key: 'chiTiet', label: 'Chi tiết', class: 'min-w-60 whitespace-normal' },
  { key: 'dangCho', label: 'Đang chờ' },
]
const stepRows = computed(() => (result.value?.buoc ?? []).map((s) => ({ ...s, chiTiet: stepDetail(s) })))
const ruleCols = [
  { key: 'bang', label: 'Bảng luật', primary: true },
  { key: 'trangThai', label: 'Thay đổi' },
  { key: 'truoc', label: 'Trước', class: 'min-w-60 whitespace-normal' },
  { key: 'sau', label: 'Sau', class: 'min-w-60 whitespace-normal' },
]
const ruleRows = computed(() => (result.value?.luat ?? []).flatMap((table) => table.dong.map((d, i) => ({ id: `${table.key}-${i}`, bang: table.ten, trangThai: d.trangThai, truoc: d.truoc?.text ?? '—', sau: d.sau?.text ?? '—' }))))
const linkCols = [
  { key: 'dieu', label: 'Điều', primary: true },
  { key: 'dich', label: 'Nơi thực thi', class: 'min-w-60 whitespace-normal' },
  { key: 'truoc', label: 'Trước' },
  { key: 'sau', label: 'Sau' },
  { key: 'ghiChu', label: 'Ghi chú', class: 'min-w-48 whitespace-normal' },
]
const linkRows = computed(() => (result.value?.quyChe.lienKet ?? []).map((l, i) => ({ ...l, id: i })))
const unitCols = [
  { key: 'ten', label: T('donVi'), primary: true },
  { key: 'so', label: 'Đang chạy' },
  { key: 'taiBuocDoi', label: 'Chờ ở bước đổi' },
]
const pathCols = [
  { key: 'tuTen', label: 'Từ', primary: true },
  { key: 'denTen', label: 'Đến' },
  { key: 'so', label: 'Số lần' },
  { key: 'thietKe', label: 'So với thiết kế' },
]
const hours = computed(() => (paths.value?.thoiGian ?? []).map((s) => ({ key: s.buoc, label: `${s.ten} (${s.so} lượt)`, segments: [{ label: 'Giờ trung bình', value: s.gioTrungBinh, tone: 'info' }] })))
const edgeName = (e) => `${e.tuTen} → ${e.denTen}`
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="Chọn thay đổi cần xem" :description="`So một thay đổi của ${t('quyTrinh')} với bản đang chạy trước khi triển khai.`">
      <p v-if="processes && !processes.length" class="text-fog">Chưa có {{ t('quyTrinh') }} nào bạn được xem.</p>
      <form v-else class="flex max-w-3xl flex-col gap-4" @submit.prevent="submit">
        <label class="flex max-w-md flex-col gap-1.5 text-small font-medium">
          {{ T('quyTrinh') }}
          <select v-model="key" :class="input" :disabled="!!busy">
            <option v-for="p in processes ?? []" :key="p.key" :value="p.key">{{ p.name }}</option>
          </select>
        </label>
        <fieldset v-if="draft" class="flex flex-col gap-2">
          <legend class="text-small font-medium">So sánh</legend>
          <label class="flex items-center gap-2 text-body"><input v-model="mode" type="radio" value="nhap" /> Bản nháp trên khung vẽ</label>
          <label class="flex items-center gap-2 text-body"><input v-model="mode" type="radio" value="phien-ban" :disabled="!canCompare" /> So hai phiên bản</label>
        </fieldset>
        <div v-if="mode === 'phien-ban'" class="flex flex-wrap items-end gap-3">
          <label class="flex flex-col gap-1.5 text-small font-medium">
            Từ phiên bản
            <select v-model="tu" :class="input" :disabled="!!busy || !canCompare">
              <option v-for="v in versions" :key="v" :value="String(v)">{{ v }}</option>
            </select>
          </label>
          <label class="flex flex-col gap-1.5 text-small font-medium">
            Đến phiên bản
            <select v-model="den" :class="input" :disabled="!!busy || !canCompare">
              <option v-for="v in versions" :key="v" :value="String(v)">{{ v }}</option>
            </select>
          </label>
        </div>
        <UiAlert v-if="gone && canCompare" tone="wait">Bản nháp trên khung vẽ không còn nữa, hãy chọn hai phiên bản để so.</UiAlert>
        <UiAlert v-if="mode === 'phien-ban' && current && !canCompare">Chỉ có một phiên bản, chưa có gì để so.</UiAlert>
        <UiAlert v-else-if="mode === 'phien-ban' && canCompare && !pickable" tone="wait">Chọn phiên bản đầu nhỏ hơn phiên bản sau.</UiAlert>
        <p v-if="isAdmin && !draft && key" class="text-small text-fog">Chưa có bản nháp nào của bạn cho {{ t('quyTrinh') }} này trên khung vẽ.</p>
        <div><UiButton variant="primary" type="submit" :disabled="!!busy || !pickable">Xem tác động</UiButton></div>
      </form>
    </UiPanel>

    <!-- The announcing region is always there (a region that appears with its text is often not read); the visible copy is hidden from readers. -->
    <p class="sr-only" aria-live="polite">{{ sentence }}</p>
    <p v-if="sentence" class="text-body font-medium" aria-hidden="true">{{ sentence }}</p>

    <template v-if="result">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-fog">
        <span>{{ result.name }}: phiên bản {{ result.truoc.phienBan }} so với {{ afterNote }}</span>
        <a v-if="isAdmin" class="font-medium text-blue-deep underline" :href="routeOf('canvasOpen', { key: result.key })">Mở khung vẽ</a>
      </div>
      <UiAlert v-if="result.sau.cu" tone="wait">Bản nháp dựa trên phiên bản {{ result.sau.baseVersion }}, đã có phiên bản {{ result.truoc.phienBan }}</UiAlert>
      <UiAlert v-if="result.thayDoiKhac">Còn thay đổi khác (biểu mẫu, điều kiện trên mũi tên, nguồn dữ liệu) mà trang này chưa liệt kê.</UiAlert>
      <UiAlert v-if="result.limited" tone="wait">Danh sách quá dài nên số liệu mới chỉ tính một phần.</UiAlert>

      <UiPanel flush title="Bước">
        <UiTable :columns="stepCols" :rows="stepRows" row-key="id" :page-size="20" empty="Không có bước nào.">
          <template #cell-ten="{ row }"><span class="font-medium">{{ row.ten }}</span></template>
          <template #cell-trangThai="{ row }"><UiBadge :tone="changeBadge(row.trangThai).tone">{{ changeBadge(row.trangThai).text }}</UiBadge></template>
        </UiTable>
      </UiPanel>

      <UiPanel flush title="Luật">
        <UiTable :columns="ruleCols" :rows="ruleRows" row-key="id" :page-size="20" empty="Không có dòng luật nào thay đổi.">
          <template #cell-trangThai="{ row }"><UiBadge :tone="changeBadge(row.trangThai).tone">{{ changeBadge(row.trangThai).text }}</UiBadge></template>
        </UiTable>
      </UiPanel>

      <UiPanel flush title="Quy chế">
        <UiTable :columns="linkCols" :rows="linkRows" row-key="id" :page-size="20" empty="Không có điều nào cần xem lại.">
          <template #cell-dieu="{ row }">
            <span class="block font-medium">{{ row.ref }} · {{ row.tieuDe }}</span>
            <a class="block text-small text-blue-deep underline" :href="routeOf('quyChe')">Mở Quy chế: {{ row.ten }}</a>
          </template>
          <template #cell-dich="{ row }">{{ row.nhan }}</template>
          <template #cell-truoc="{ row }"><UiBadge :tone="linkBadge(row.truoc).tone">{{ linkBadge(row.truoc).text }}</UiBadge></template>
          <template #cell-sau="{ row }"><UiBadge :tone="linkBadge(row.sau).tone">{{ linkBadge(row.sau).text }}</UiBadge></template>
          <template #cell-ghiChu="{ row }">{{ row.dichMoi ? `Có thể chuyển sang: ${row.dichMoi}` : '' }}</template>
        </UiTable>
        <div v-if="result.quyChe.chuaCoDieu.length" class="border-t border-ash px-4.5 py-3.5">
          <p class="text-small font-medium">Mới thêm, chưa có điều nào trong quy chế</p>
          <ul class="mt-1 list-disc pl-5 text-body">
            <li v-for="(c, i) in result.quyChe.chuaCoDieu" :key="i" class="wrap-anywhere">{{ c.nhan }}</li>
          </ul>
        </div>
      </UiPanel>

      <UiPanel title="Đang chạy" :description="`${T('hoSo')} mở của ${t('quyTrinh')} này không tự chuyển sang bản mới: mỗi ${t('hoSo')} giữ phiên bản lúc gửi.`">
        <p class="text-body">{{ result.dangChay.tong }} {{ t('hoSo') }} đang chạy, {{ result.dangChay.taiBuocDoi }} đang chờ ở bước đổi.</p>
        <ul v-if="result.dangChay.theoPhienBan.length" class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-small text-fog">
          <li v-for="v in result.dangChay.theoPhienBan" :key="v.phienBan">Phiên bản {{ v.phienBan }}: {{ v.so }}</li>
        </ul>
        <UiTable v-if="result.donVi" class="mt-3" :columns="unitCols" :rows="result.donVi" row-key="ma" :page-size="10" :empty="`Không có ${t('donVi')} nào.`" />
        <p v-else class="mt-3 text-small text-fog">{{ T('quyTrinh') }} này không ghi {{ t('donVi') }} chịu chi phí nên không chia theo {{ t('donVi') }}.</p>
      </UiPanel>
    </template>

    <UiPanel v-if="current" title="Đường đi thực tế" :description="`So lối thiết kế của một phiên bản với lối các ${t('hoSo')} đã đi.`">
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1.5 text-small font-medium">
          Phiên bản
          <select v-model="pathVersion" :class="input" :disabled="!!busy">
            <option v-for="v in versions" :key="v" :value="String(v)">{{ v }}</option>
          </select>
        </label>
        <UiButton variant="secondary" :disabled="!!busy" @click="loadPaths()">Xem đường đi</UiButton>
      </div>
      <div v-if="paths" class="mt-4 flex flex-col gap-4">
        <p class="text-body font-medium">Phiên bản {{ paths.phienBan }}: {{ pathSummary(paths) }}</p>
        <UiAlert v-if="paths.limited" tone="wait">Lịch sử quá dài nên chỉ tính một phần.</UiAlert>
        <UiTable v-if="paths.canh.length" :columns="pathCols" :rows="paths.canh" :row-key="edgeName" :page-size="10">
          <template #cell-thietKe="{ row }"><UiBadge :tone="row.thietKe ? 'good' : 'wait'">{{ row.thietKe ? 'Theo thiết kế' : 'Ngoài thiết kế' }}</UiBadge></template>
        </UiTable>
        <div v-if="paths.chuaDi.length">
          <h4 class="text-small font-semibold">Chưa ai đi qua</h4>
          <ul class="mt-1 list-disc pl-5 text-body"><li v-for="e in paths.chuaDi" :key="edgeName(e)" class="wrap-anywhere">{{ edgeName(e) }}</li></ul>
        </div>
        <div v-if="paths.lapLai.length">
          <h4 class="text-small font-semibold">Lặp lại</h4>
          <ul class="mt-1 list-disc pl-5 text-body"><li v-for="s in paths.lapLai" :key="s.buoc" class="wrap-anywhere">{{ s.ten }}: {{ s.soHoSo }} {{ t('hoSo') }} vào bước này từ hai lần</li></ul>
        </div>
        <div v-if="hours.length">
          <h4 class="mb-2 text-small font-semibold">Giờ trung bình ở mỗi bước</h4>
          <UiBarList :rows="hours" :format="(v) => `${v} giờ`" />
        </div>
      </div>
    </UiPanel>
  </div>
</template>
