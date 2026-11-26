<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, onMounted } from 'vue'
import { api } from '../lib/api.js'
import { statusLabel } from '../lib/files.js'
import SignIn from '../components/SignIn.vue'

const state = ref('loading') // loading | signedout | ok | error
const rows = ref([])
const error = ref('')
async function load() {
  state.value = 'loading'
  try {
    if (!(await api.get('/api/me')).user) { state.value = 'signedout'; return }
    rows.value = await api.get('/api/me/entries'); state.value = 'ok'
  } catch (e) { error.value = e.message; state.value = 'error' }
}
onMounted(load)
const TONE = { amber: 'bg-amber-tint text-amber', green: 'bg-green-tint text-green', red: 'bg-red-tint text-red-deep' }
const th = 'bg-paper px-3 py-2 text-left font-semibold text-slate whitespace-nowrap'
const td = 'border-b border-ash px-3 py-2 align-top'
const date = (s) => new Date(s).toLocaleDateString('vi-VN')
</script>

<template>
  <div>
    <h1 class="font-display text-page font-bold">Của tôi</h1>
    <p class="text-fog">Những gì bạn đã đăng lên.</p>
    <p v-if="state === 'loading'" class="py-6 text-fog" role="status">Đang tải…</p>
    <SignIn v-else-if="state === 'signedout'" />
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>
    <p v-else-if="!rows.length" class="rounded-card border border-ash bg-canvas px-4 py-10 text-center text-fog">
      Bạn chưa đăng gì. <RouterLink to="/dang-len" class="text-blue hover:underline">Đăng lên kho</RouterLink>
    </p>
    <div v-else class="overflow-x-auto rounded-card border border-ash bg-canvas">
      <table class="w-full border-collapse">
        <thead><tr><th :class="th">Mục</th><th :class="th">Loại</th><th :class="th">Phiên bản</th><th :class="th">Ngày gửi</th><th :class="th">Trạng thái</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td :class="td" class="min-w-48 break-words font-semibold">{{ r.title || r.slug }}</td>
            <td :class="td">{{ r.kind === 'plugin' ? 'Plugin' : 'Gói quy trình' }}</td>
            <td :class="td" class="whitespace-nowrap">{{ r.version }}</td>
            <td :class="td" class="whitespace-nowrap">{{ date(r.created_at) }}</td>
            <td :class="td" class="min-w-40">
              <span class="rounded-pill px-2.5 py-0.5 text-small font-semibold" :class="TONE[statusLabel(r.status).tone]">{{ statusLabel(r.status).text }}</span>
              <div v-if="r.reason" class="mt-1 break-words text-small text-fog">Lý do: {{ r.reason }}</div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
