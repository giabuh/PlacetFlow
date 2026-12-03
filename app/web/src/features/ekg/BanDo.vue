<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map page (spec 2, C9; App.vue opens it for whoever GET /api/lien-thong/quyen lets see it): the three
     connection levels, the files of the viewer's unit, the data change tickets and the map for whoever may see it, the registration for the system
     administrator. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, nextTick } from 'vue'
import type { AdminLienThongNguonResponse, LienThongCuaToiResponse, PhieuSourceGroup } from '../../../../server/ekg/types.ts'
import { showTarget } from '../../core/target.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import BanDoMap from './BanDoMap.vue'
import DangKyNguon from './DangKyNguon.vue'
import TuDien from './TuDien.vue'
import MucKetNoi from './MucKetNoi.vue'
import DuLieuPhong from './DuLieuPhong.vue'
import PhieuDuLieu from './PhieuDuLieu.vue'
import { levelCount, readCount } from './phieu.ts'
import { isCsv, type BanDoMapData } from './ban-do.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiPanel from '../../ui/UiPanel.vue'

const props = defineProps({ busy: String, quanTri: Boolean, banDo: { type: Boolean, default: true } })
const run = inject(RUN)!
const map = ref<BanDoMapData | null>(null)
const registry = ref<AdminLienThongNguonResponse | null>(null)
const registryError = ref('')

const load = () => run('Đang tải…', async () => {
  // allSettled: a failing registry must not hide the map that loaded; its error is kept apart and shown in the registry's place.
  registryError.value = ''
  const [m, r] = await Promise.allSettled([props.banDo ? api<BanDoMapData>('/lien-thong/ban-do') : null, props.quanTri ? api<AdminLienThongNguonResponse>('/admin/lien-thong/nguon') : null])
  if (m.status === 'rejected') throw m.reason
  map.value = m.value
  if (r.status === 'rejected') registryError.value = r.reason?.message || 'Chưa tải được danh sách nguồn dữ liệu.'
  else registry.value = r.value
  if (toConfirm) {
    toConfirm = false
    await nextTick()
    // ?xung-dot=<id> names the conflict: land on its row, else on the list.
    if (!showTarget(`xung-dot-${conflict}`)) document.getElementById('viec-cho-xac-nhan')?.scrollIntoView({ block: 'start' })
  }
})
// A bulletin item about a data conflict opens here with ?muc=xac-nhan: the page scrolls to the confirmations once.
const linkQuery = inject(ROUTE, null)?.value.query ?? {}
let toConfirm = linkQuery.muc === 'xac-nhan'
const conflict = linkQuery['xung-dot']
onMounted(load)
const mine = ref<LienThongCuaToiResponse | null>(null)
// Files count from the files this viewer answers for (all of them for the administrator); read sources from the map.
const tickets = ref<PhieuSourceGroup[] | null>(null)
const counts = computed(() => ({ tep: mine.value?.nguon.length ?? 0,
  tuDoc: readCount([...(map.value?.sources ?? []).filter((s) => !isCsv(s.view)).map((s) => s.view),
    ...(registry.value?.links ?? []).filter((l) => l.kieu !== 'tep').map((l) => l.view)], tickets.value ?? []),
  ghi: tickets.value ? levelCount(tickets.value, 'ghi') : null }))
const ghiViews = computed(() => (tickets.value ?? []).filter((s) => s.muc === 'ghi').map((s) => s.view))
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <MucKetNoi :tep="counts.tep" :tu-doc="counts.tuDoc" :ghi="counts.ghi" />
    <DuLieuPhong :busy="busy" @loaded="(m) => (mine = m)" />
    <PhieuDuLieu v-if="banDo" :busy="busy" :quan-tri="quanTri" @loaded="(n) => (tickets = n)" />
    <BanDoMap v-if="map" :map="map" :ghi="ghiViews" />
    <UiPanel v-else-if="banDo"><p class="text-body text-fog">{{ busy ? 'Đang tải…' : 'Chưa tải được bản đồ liên thông.' }}</p></UiPanel>
    <UiAlert v-if="quanTri && registryError" tone="error">{{ registryError }}</UiAlert>
    <DangKyNguon v-else-if="quanTri && registry" :registry="registry" :busy="busy" @changed="load" />
    <TuDien v-if="quanTri && registry" :tu-dien="registry.tuDien" />
  </div>
</template>
