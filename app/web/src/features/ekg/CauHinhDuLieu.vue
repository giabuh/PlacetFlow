<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Dữ liệu tổ chức › Cấu hình dữ liệu, for the system administrator: the sources and what they mean, where changes are sent, and three things to look
     up now and then (do the budgets agree, how the departments' data overlap, the dictionary). -->
<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import type { AdminLienThongNguonResponse, LienThongPhieuResponse, PhieuSourceGroup } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { money } from '../../core/format.ts'
import { RELOAD } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiTable from '../../ui/UiTable.vue'
import type { BanDoMapData } from './ban-do.ts'
import BanDoMap from './BanDoMap.vue'
import DangKyNguon from './DangKyNguon.vue'
import GuiTuDong from './GuiTuDong.vue'
import TuDien from './TuDien.vue'
import { tuDienView } from './tu-dien.ts'

defineProps<{ busy?: string }>()
const registry = ref<AdminLienThongNguonResponse | null>(null)
const map = ref<BanDoMapData | null>(null)
const groups = ref<PhieuSourceGroup[]>([])
const failed = ref<string[]>([])
let turn = 0
async function load() {
  const at = ++turn, why: string[] = []
  const read = <T,>(path: string, name: string) => api<T>(path).catch((e: Error) => { why.push(`Chưa tải được ${name}: ${e.message}`); return null })
  const [r, m, p] = await Promise.all([read<AdminLienThongNguonResponse>('/admin/lien-thong/nguon', 'danh sách nguồn'), read<BanDoMapData>('/lien-thong/ban-do', 'bản đồ'), read<LienThongPhieuResponse>('/lien-thong/phieu', 'phần gửi tự động')])
  if (at !== turn) return
  if (r) registry.value = r
  if (m) map.value = m
  if (p) groups.value = p.nguon
  failed.value = why
}
onMounted(load)
const reload = inject(RELOAD, undefined)
if (reload) watch(reload, load)

const records = computed(() => Object.fromEntries((map.value?.sources ?? []).map((s) => [s.view, s.records])))
const budget = computed(() => tuDienView(registry.value?.tuDien).nganSach)
const off = computed(() => budget.value.rows.filter((r) => !r.khop).length)
const rows = computed(() => [...budget.value.rows].sort((a, b) => Number(a.khop) - Number(b.khop)))
const columns = computed(() => [{ key: 'tenDonVi', label: T('donVi'), primary: true }, { key: 'soGhi', label: 'Theo sổ ngân sách' }, { key: 'doThi', label: 'Theo dữ liệu tổ chức' }, { key: 'badge', label: 'So sánh' }])
const figure = (n: number | null | undefined) => (n == null ? '—' : money(n))
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiAlert v-for="why in failed" :key="why" tone="error">{{ why }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-if="!registry && !failed.length" role="status" class="text-steel">Đang tải…</p>
    <template v-if="registry">
      <DangKyNguon :registry="registry" :records="records" :busy="busy" @changed="load" />
      <GuiTuDong :sources="groups.filter((s) => s.muc !== 'tep')" @changed="load" />
      <UiDisclosure id="doi-soat" framed :open="budget.coLech">
        <template #summary><span class="flex flex-wrap items-center gap-x-2">Tiền đã duyệt có khớp nhau không? <UiBadge v-if="budget.state === 'ok'" :tone="off ? 'bad' : 'good'">{{ off ? `${off} ${t('donVi')} lệch` : 'Khớp' }}</UiBadge></span></template>
        <p v-if="budget.state === 'loi'" class="text-fog">Chưa đọc được số ngân sách.</p>
        <p v-else-if="budget.state === 'chua-dong-bo'" class="text-fog">Dữ liệu tổ chức chưa cập nhật lần nào nên chưa so được.</p>
        <UiTable v-else :columns="columns" :rows="rows" row-key="donVi" :page-size="20">
          <template #cell-soGhi="{ row }">{{ figure(row.soGhi) }}</template>
          <template #cell-doThi="{ row }">{{ figure(row.doThi) }}</template>
          <template #cell-badge="{ row }"><UiBadge v-if="row.badge" :tone="row.khop ? 'good' : 'bad'">{{ row.badge }}</UiBadge></template>
        </UiTable>
      </UiDisclosure>
    </template>
    <UiDisclosure v-if="map" id="ban-do-phong" framed :summary="`Dữ liệu các ${t('phongBan')} trùng nhau ở đâu`"><BanDoMap :map="map" :ghi="groups.filter((s) => s.muc === 'ghi').map((s) => s.view)" /></UiDisclosure>
    <TuDien v-if="registry" :tu-dien="registry.tuDien" />
  </div>
</template>
