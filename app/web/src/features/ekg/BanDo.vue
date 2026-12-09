<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map page (spec 2, C9; App.vue opens it for whoever GET /api/lien-thong/quyen lets see it). Two sub-tabs for
     the system administrator: "Tình hình" (the files of the viewer's unit, the summary strip, the pending confirmations, the
     map and the data change tickets) and "Cấu hình nguồn" (registration, CSV links, dictionary); everyone else sees Tình hình
     alone. Both panels stay mounted (v-show): the Mức counts come from what DuLieuPhong and PhieuDuLieu load. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, nextTick } from 'vue'
import type { AdminLienThongNguonResponse, LienThongCuaToiResponse, PhieuSourceGroup } from '../../../../server/ekg/types.ts'
import { showTarget } from '../../core/target.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import BanDoMap from './BanDoMap.vue'
import ViecCho from './ViecCho.vue'
import DangKyNguon from './DangKyNguon.vue'
import TuDien from './TuDien.vue'
import TomTat from './TomTat.vue'
import DuLieuPhong from './DuLieuPhong.vue'
import PhieuDuLieu from './PhieuDuLieu.vue'
import { levelCount, readCount } from './phieu.ts'
import { tuDienView } from './tu-dien.ts'
import { isCsv, type BanDoMapData } from './ban-do.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiPanel from '../../ui/UiPanel.vue'

const props = defineProps({ busy: String, quanTri: Boolean, banDo: { type: Boolean, default: true } })
const run = inject(RUN)!
const map = ref<BanDoMapData | null>(null)
const registry = ref<AdminLienThongNguonResponse | null>(null)
const registryError = ref('')

// Any of these query keys names something on Tình hình, so that tab opens first (synchronously, before the children land).
const LANDING = ['muc', 'xung-dot', 'phieu', 'nguon']
const tab = ref<'tinh-hinh' | 'cau-hinh'>('tinh-hinh')
const TABS = [{ key: 'tinh-hinh', label: 'Tình hình' }, { key: 'cau-hinh', label: 'Cấu hình nguồn' }] as const
// A bulletin item about a data conflict opens here with ?muc=xac-nhan or ?xung-dot=<id>: the page scrolls to it once the map is there.
let toConfirm = false
let conflict: unknown
const land = async () => {
  toConfirm = false
  await nextTick()
  if (!showTarget(`xung-dot-${conflict}`)) document.getElementById('viec-cho-xac-nhan')?.scrollIntoView({ block: 'start' })
}
const route = inject(ROUTE, null)
watch(() => route?.value.query, (q) => {
  const query = q ?? {}
  if (LANDING.some((k) => query[k] != null)) tab.value = 'tinh-hinh'
  if (query.muc === 'xac-nhan' || query['xung-dot']) {
    conflict = query['xung-dot']
    toConfirm = true
    if (map.value) land()
  }
}, { immediate: true })

const load = () => run('Đang tải…', async () => {
  // allSettled: a failing registry must not hide the map that loaded; its error is kept apart and shown in the registry's place.
  registryError.value = ''
  const [m, r] = await Promise.allSettled([props.banDo ? api<BanDoMapData>('/lien-thong/ban-do') : null, props.quanTri ? api<AdminLienThongNguonResponse>('/admin/lien-thong/nguon') : null])
  if (m.status === 'rejected') throw m.reason
  map.value = m.value
  if (r.status === 'rejected') registryError.value = r.reason?.message || 'Chưa tải được danh sách nguồn dữ liệu.'
  else registry.value = r.value
  if (toConfirm) await land()
})
onMounted(load)
const mine = ref<LienThongCuaToiResponse | null>(null)
// Files count from the files this viewer answers for (all of them for the administrator); read sources from the map.
const tickets = ref<PhieuSourceGroup[] | null>(null)
const counts = computed(() => ({ tep: mine.value?.nguon.length ?? 0,
  tuDoc: map.value ? readCount([...map.value.sources.filter((s) => !isCsv(s.view)).map((s) => s.view),
    ...(registry.value?.links ?? []).filter((l) => l.kieu !== 'tep').map((l) => l.view)], tickets.value ?? []) : null,
  ghi: tickets.value ? levelCount(tickets.value, 'ghi') : null }))
const ghiViews = computed(() => (tickets.value ?? []).filter((s) => s.muc === 'ghi').map((s) => s.view))
const records = computed(() => Object.fromEntries((map.value?.sources ?? []).map((s) => [s.view, s.records])))
const nganSach = computed(() => (props.quanTri && registry.value ? tuDienView(registry.value.tuDien).nganSach : null))
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="quanTri" role="tablist" aria-label="Liên thông dữ liệu" class="flex flex-wrap items-center gap-1.5">
      <button v-for="item in TABS" :id="`lt-tab-${item.key}`" :key="item.key" type="button" role="tab" :aria-selected="tab === item.key"
        :aria-controls="`lt-panel-${item.key}`"
        class="inline-flex h-9 cursor-pointer items-center rounded-button border px-3 text-body transition-colors"
        :class="tab === item.key ? 'border-ash bg-canvas font-semibold text-charcoal' : 'border-canvas text-slate hover:bg-paper'"
        @click="tab = item.key">{{ item.label }}</button>
    </div>

    <div v-show="tab === 'tinh-hinh'" id="lt-panel-tinh-hinh" role="tabpanel" aria-labelledby="lt-tab-tinh-hinh" class="flex flex-col gap-4">
      <DuLieuPhong :busy="busy" @loaded="(m) => (mine = m)" />
      <TomTat :tep="counts.tep" :tu-doc="counts.tuDoc" :ghi="counts.ghi" :open="map?.open ?? null" :sources="map?.sources ?? null" :ngan-sach="nganSach" />
      <ViecCho v-if="map" :map="map" />
      <BanDoMap v-if="map" :map="map" :ghi="ghiViews" />
      <UiPanel v-else-if="banDo"><p class="text-body text-fog">{{ busy ? 'Đang tải…' : 'Chưa tải được bản đồ liên thông.' }}</p></UiPanel>
      <PhieuDuLieu v-if="banDo" :busy="busy" :quan-tri="quanTri" @loaded="(n) => (tickets = n)" />
    </div>

    <div v-if="quanTri" v-show="tab === 'cau-hinh'" id="lt-panel-cau-hinh" role="tabpanel" aria-labelledby="lt-tab-cau-hinh" class="flex flex-col gap-4">
      <UiAlert v-if="registryError" tone="error">{{ registryError }}</UiAlert>
      <DangKyNguon v-else-if="registry" :registry="registry" :records="records" :busy="busy" @changed="load" />
      <TuDien v-if="registry" :tu-dien="registry.tuDien" />
    </div>
  </div>
</template>
