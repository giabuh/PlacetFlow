<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The integration map page (spec 2, C9; App.vue opens it for whoever GET /api/lien-thong/quyen lets see it): the map for
     every viewer, the registration for the system administrator. -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import BanDoMap from './BanDoMap.vue'
import DangKyNguon from './DangKyNguon.vue'
import UiPanel from '../../ui/UiPanel.vue'

const props = defineProps({ busy: String, quanTri: Boolean })
const run = inject(RUN)
const map = ref(null)
const registry = ref(null)

const load = () => run('Đang tải…', async () => {
  // allSettled: a failing registry must not hide the map that loaded; its own error shows in the registry's place.
  const [m, r] = await Promise.allSettled([api('/lien-thong/ban-do'), props.quanTri ? api('/admin/lien-thong/nguon') : null])
  if (m.status === 'rejected') throw m.reason
  map.value = m.value
  if (r.status === 'rejected') throw r.reason
  registry.value = r.value
})
onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <BanDoMap v-if="map" :map="map" />
    <UiPanel v-else><p class="text-body text-fog">{{ busy ? 'Đang tải…' : 'Chưa tải được bản đồ liên thông.' }}</p></UiPanel>
    <DangKyNguon v-if="quanTri && registry" :registry="registry" :busy="busy" @changed="load" />
  </div>
</template>
