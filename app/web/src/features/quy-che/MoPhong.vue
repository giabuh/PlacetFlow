<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A regulation change tried on this year's requests: each unit's head threshold and yearly limit, in millions, the
     clause's changed amount filled in; the server runs the deployed table twice per request and answers how many change
     level. Nothing is written. `start` and `result` skip the calls (the page's tests). -->
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { MoPhongFormResponse, MoPhongRunResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { money } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiTable from '../../ui/UiTable.vue'
import { simForm, simChanges, simHeadline, levelLabel, monthLabel, SIM_NOTE, type SimRow } from './quy-che.ts'

const props = defineProps({ ma: { type: String, required: true }, dieuRef: { type: String, required: true }, start: Object as PropType<MoPhongFormResponse | null>, result: Object as PropType<MoPhongRunResponse | null> })
const emit = defineEmits(['close'])
const enc = encodeURIComponent
const path = computed(() => `/quy-che/${enc(props.ma)}/mo-phong`)

const info = ref<MoPhongFormResponse | null>(props.start ?? null)
const rows = ref<SimRow[]>(props.start ? simForm(props.start) : [])
const out = ref<MoPhongRunResponse | null>(props.result ?? null)
const error = ref('')
const running = ref(false)
let alive = true
onBeforeUnmount(() => { alive = false })
onMounted(async () => {
  if (info.value) return
  try {
    const found = await api<MoPhongFormResponse>(`${path.value}?ref=${enc(props.dieuRef)}`)
    if (!alive) return
    info.value = found
    rows.value = simForm(found)
  } catch (e) { if (alive) error.value = (e as Error).message }
})
const changes = computed(() => simChanges(rows.value))
const canRun = computed(() => !running.value && Array.isArray(changes.value) && changes.value.length > 0)
async function run() {
  running.value = true
  error.value = ''
  try {
    const found = await api<MoPhongRunResponse>(path.value, { method: 'POST', body: { ref: props.dieuRef, thayDoi: changes.value } })
    if (alive) out.value = found
  } catch (e) { if (alive) error.value = (e as Error).message } finally { if (alive) running.value = false }
}
const day = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const columns = [
  { key: 'ngay', label: 'Ngày gửi' },
  { key: 'noiDung', label: 'Nội dung', primary: true },
  { key: 'donVi', label: T('donVi') },
  { key: 'soTien', label: 'Số tiền' },
  { key: 'cap', label: 'Cấp duyệt' },
  { key: 'lyDo', label: 'Lý do của bảng luật' },
]
</script>

<template>
  <section class="flex flex-col gap-3 rounded-card border border-smoke p-4" :aria-label="`Mô phỏng thay đổi ${dieuRef}`">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-body font-medium">Nếu áp dụng cho các {{ t('deNghi') }} năm {{ info?.nam ?? '…' }}</h3>
      <UiButton variant="link" aria-label="Đóng mô phỏng" @click="emit('close')"><span aria-hidden="true">✕</span> Đóng</UiButton>
    </div>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <p v-if="!info && !error" class="text-small text-fog">Đang tải giá trị hiện tại…</p>
    <p v-if="info?.goiY" class="text-small text-fog">
      Điền từ {{ dieuRef }} bản {{ info.goiY.tuPhienBan }}: {{ money(info.goiY.cu) }} thành {{ money(info.goiY.moi) }}. Bạn sửa được mọi ô.
    </p>
    <!-- A row per unit on a wide screen; on a phone the name above its two boxes, each box with its own caption. -->
    <div v-if="rows.length" class="text-small">
      <div class="hidden gap-3 pb-1.5 font-medium text-fog sm:grid sm:grid-cols-4" aria-hidden="true">
        <span class="sm:col-span-2">{{ T('donVi') }}</span><span>Ngưỡng trưởng phòng (triệu đồng)</span><span>Hạn mức năm (triệu đồng)</span>
      </div>
      <ul class="flex flex-col">
        <li v-for="r in rows" :key="r.donVi" class="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-smoke py-2 sm:grid-cols-4 sm:items-center">
          <span class="col-span-2 wrap-anywhere">{{ r.ten }}<span v-if="r.goiY" class="text-fog"> · đã điền sẵn</span></span>
          <label class="flex flex-col justify-end gap-1">
            <span class="text-fog sm:hidden">Ngưỡng trưởng phòng (triệu)</span>
            <input v-model="r.nguongTrieu" type="number" min="0" step="any" :class="input" :aria-label="`Ngưỡng trưởng phòng của ${r.ten} (triệu đồng)`" />
          </label>
          <label class="flex flex-col justify-end gap-1">
            <span class="text-fog sm:hidden">Hạn mức năm (triệu)</span>
            <input v-model="r.hanMucTrieu" type="number" min="0" step="any" :class="input" :aria-label="`Hạn mức năm của ${r.ten} (triệu đồng)`" />
          </label>
        </li>
      </ul>
    </div>
    <p class="text-small text-fog">{{ SIM_NOTE }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <UiButton variant="primary" :disabled="!canRun" @click="run">{{ running ? 'Đang chạy lại bảng luật…' : 'Chạy mô phỏng' }}</UiButton>
      <small v-if="changes === null" class="text-small text-fog">Mỗi ô là một số từ 0 trở lên.</small>
      <small v-else-if="info && !changes.length" class="text-small text-fog">Hãy đổi ít nhất một ô.</small>
    </div>

    <div role="status" aria-live="polite">
      <div v-if="out" class="flex flex-col gap-3">
        <p class="text-body font-medium">{{ simHeadline(out) }}</p>
        <p v-if="out.vuotDinhMuc" class="text-small">{{ out.vuotDinhMuc }} {{ t('deNghi') }} sẽ vượt định mức còn lại theo hạn mức mới.</p>
        <ul v-if="out.theoThang.length" class="flex flex-wrap gap-x-4 gap-y-1 text-small" aria-label="Việc của Ban Giám đốc theo tháng">
          <li v-for="m in out.theoThang" :key="m.thang">{{ monthLabel(m.thang) }}: thêm {{ m.len }}<template v-if="m.ve">, bớt {{ m.ve }}</template></li>
        </ul>
        <UiTable v-if="out.danhSach.length" :columns="columns" :rows="out.danhSach" row-key="key" :page-size="10" empty="">
          <template #cell-ngay="{ row }">{{ day(row.ngay) }}</template>
          <template #cell-soTien="{ row }">{{ money(row.soTien) }}</template>
          <template #cell-cap="{ row }">{{ levelLabel(row.tu) }} → {{ levelLabel(row.den) }}</template>
        </UiTable>
        <p v-if="out.doiCap > out.danhSach.length" class="text-small text-fog">Hiện {{ out.danhSach.length }} trên {{ out.doiCap }} dòng.</p>
      </div>
    </div>
  </section>
</template>
