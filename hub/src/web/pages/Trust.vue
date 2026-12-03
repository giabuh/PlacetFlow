<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { api } from '../lib/api.ts'
import CopyLine from '../components/CopyLine.vue'
import type { TrustResponse } from '../../worker/types.ts'

const t = ref<TrustResponse>(null as unknown as TrustResponse)
const state = ref('loading')
const error = ref('')
async function load() {
  state.value = 'loading'
  try { t.value = await api.get<TrustResponse>('/api/trust'); state.value = 'ok' } catch (e) { error.value = (e as Error).message; state.value = 'error' }
}
onMounted(load)
const th = 'bg-paper px-3 py-2 text-left font-semibold text-slate'
const td = 'border-b border-ash px-3 py-2'
</script>

<template>
  <div class="max-w-3xl">
    <h1 class="font-display text-page font-bold">Tin cậy và khoá ký</h1>
    <p>Danh mục của kho được ký bằng <b>khoá cộng đồng</b>, khác với khoá chính thức của PlacetFlow. PlacetFlow chỉ hiện danh mục khi chữ ký khớp một khoá bạn đã khai báo trong <code class="font-mono">PLUGIN_TRUSTED_KEYS</code>.</p>

    <p v-if="state === 'loading'" class="py-6 text-fog" role="status">Đang tải…</p>
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>
    <template v-else>
      <div class="rounded-card border border-ash bg-canvas p-4">
        <p class="m-0 text-small font-semibold text-fog">Mã khoá</p>
        <p class="mb-3 mt-0 break-all font-mono text-small">{{ t.keyId }}</p>
        <p class="m-0 text-small font-semibold text-fog">Dòng khai báo (khoá công khai)</p>
        <CopyLine :text="t.keyId + ':' + t.publicKey" label="Chép dòng PLUGIN_TRUSTED_KEYS" />
        <p class="m-0 mt-3 text-small font-semibold text-fog">Địa chỉ danh mục</p>
        <CopyLine :text="t.url" label="Chép địa chỉ danh mục" />
      </div>
    </template>

    <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Mức tin cậy trong PlacetFlow</h2>
    <div class="overflow-x-auto rounded-card border border-ash bg-canvas">
      <table class="w-full border-collapse">
        <thead><tr><th :class="th">Mức</th><th :class="th">Ý nghĩa</th></tr></thead>
        <tbody>
          <tr><td :class="td">Chính thức</td><td :class="td">Do nhóm PlacetFlow phát hành, khoá giữ ngoại tuyến</td></tr>
          <tr><td :class="td">Đã kiểm</td><td :class="td">Được nhóm PlacetFlow rà soát mã nguồn</td></tr>
          <tr><td :class="td"><b>Cộng đồng</b></td><td :class="td">Kho này: người kiểm duyệt xem nội dung, không rà soát mã nguồn</td></tr>
        </tbody>
      </table>
    </div>

    <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Ngừng tin kho này</h2>
    <p>Xoá dòng khoá của kho khỏi <code class="font-mono">PLUGIN_TRUSTED_KEYS</code> và khởi động lại PlacetFlow. Plugin đã cài vẫn chạy; danh mục của kho không hiện nữa.</p>

    <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Dùng ngoại tuyến</h2>
    <p>Máy chủ không ra được internet? <a href="/catalog/bundle.json" download class="text-blue hover:underline">Tải gói ngoại tuyến</a> rồi nhập trong Quản trị → Plugin → Danh mục.</p>
  </div>
</template>
