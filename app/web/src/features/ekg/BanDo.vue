<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map page (spec 2, C9; App.vue opens it for whoever GET /api/lien-thong/quyen lets see it): the map for
     every viewer, the registration for the system administrator. -->
<script setup>
import { ref, inject, watch, onMounted, nextTick } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD, ROUTE } from '../../core/run.js'
import BanDoMap from './BanDoMap.vue'
import DangKyNguon from './DangKyNguon.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiPanel from '../../ui/UiPanel.vue'

const props = defineProps({ busy: String, quanTri: Boolean })
const run = inject(RUN)
const map = ref(null)
const registry = ref(null)
const registryError = ref('')

const load = () => run('Đang tải…', async () => {
  // allSettled: a failing registry must not hide the map that loaded; its error is kept apart and shown in the registry's place.
  registryError.value = ''
  const [m, r] = await Promise.allSettled([api('/lien-thong/ban-do'), props.quanTri ? api('/admin/lien-thong/nguon') : null])
  if (m.status === 'rejected') throw m.reason
  map.value = m.value
  if (r.status === 'rejected') registryError.value = r.reason?.message || 'Chưa tải được danh sách nguồn dữ liệu.'
  else registry.value = r.value
  if (toConfirm) { toConfirm = false; await nextTick(); document.getElementById('viec-cho-xac-nhan')?.scrollIntoView({ block: 'start' }) }
})
// A bulletin item about a data conflict opens here with ?muc=xac-nhan: the page scrolls to the confirmations once.
let toConfirm = inject(ROUTE, null)?.value.query?.muc === 'xac-nhan'
onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <BanDoMap v-if="map" :map="map" />
    <UiPanel v-else><p class="text-body text-fog">{{ busy ? 'Đang tải…' : 'Chưa tải được bản đồ liên thông.' }}</p></UiPanel>
    <UiAlert v-if="quanTri && registryError" tone="error">{{ registryError }}</UiAlert>
    <DangKyNguon v-else-if="quanTri && registry" :registry="registry" :busy="busy" @changed="load" />
  </div>
</template>
