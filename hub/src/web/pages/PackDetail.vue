<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import OpenInPlacetFlow from '../components/OpenInPlacetFlow.vue'
import PackDiagrams from '../components/PackDiagrams.vue'
import type { PackDetailResponse } from '../../worker/types.ts'

const props = defineProps({ slug: { type: String, required: true } })
const d = ref<PackDetailResponse>(null as unknown as PackDetailResponse)
const state = ref('loading')
const error = ref('')
let seq = 0

async function load() {
  const my = ++seq
  state.value = 'loading'; d.value = null as unknown as PackDetailResponse
  try { const r = await api.get<PackDetailResponse>('/api/items/pack/' + encodeURIComponent(props.slug)); if (my === seq) { d.value = r; state.value = 'ok' } }
  catch (e) { if (my === seq) { error.value = (e as Error).message; state.value = 'error' } }
}
watch(() => props.slug, load, { immediate: true })

const download = computed(() => d.value && `/api/packs/${encodeURIComponent(d.value.slug)}/${encodeURIComponent(d.value.version)}/download`)
const missing = computed(() => (d.value?.needs ?? []).filter((n) => !n.onHub))
const th = 'bg-paper px-2.5 py-2 text-left font-semibold text-slate'
const td = 'border-b border-ash px-2.5 py-2 align-top'
</script>

<template>
  <div>
    <p class="mb-2.5 text-small"><RouterLink to="/" class="text-blue hover:underline">Khám phá</RouterLink> / Gói</p>
    <p v-if="state === 'loading'" class="py-10 text-center text-fog" role="status">Đang tải…</p>
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>
    <div v-else class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div class="min-w-0">
        <span class="rounded-md bg-green-tint px-2 py-0.5 text-micro font-semibold text-green">{{ resources[d.resource] }}</span>
        <h1 class="mt-2 break-words font-display text-page font-bold">{{ d.title }}</h1>
        <p class="m-0 break-words text-fog">{{ d.slug }} · v{{ d.version }} · {{ d.graphs?.length ?? 0 }} quy trình</p>
        <p class="whitespace-pre-wrap break-words">{{ d.description }}</p>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Quy trình trong gói</h2>
        <p v-if="!d.graphs?.length" class="text-fog">Gói này chưa có quy trình nào.</p>
        <ul v-else class="m-0 list-disc space-y-1 pl-5">
          <li v-for="g in d.graphs" :key="g.key" class="break-words">{{ g.name }}</li>
        </ul>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Xem trước sơ đồ</h2>
        <div id="xem-truoc"><PackDiagrams :graphs="d.graphs ?? []" /></div>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Plugin cần có</h2>
        <p v-if="!d.needs.length" class="text-fog">Gói này không cần plugin nào.</p>
        <div v-else class="overflow-x-auto rounded-card border border-ash bg-canvas">
          <table class="w-full border-collapse">
            <thead><tr><th :class="th">Plugin</th><th :class="th">Tối thiểu</th><th :class="th">Trên kho</th></tr></thead>
            <tbody>
              <tr v-for="n in d.needs" :key="n.id">
                <td :class="td"><RouterLink v-if="n.onHub" :to="'/plugin/' + encodeURIComponent(n.id)" class="text-blue hover:underline">{{ n.title }}</RouterLink><code v-else class="break-all font-mono text-small">{{ n.id }}</code></td>
                <td :class="td">{{ n.minVersion || '—' }}</td>
                <td :class="td"><span class="rounded-pill px-2.5 py-0.5 text-small font-semibold" :class="n.onHub ? 'bg-green-tint text-green' : 'bg-amber-tint text-amber'">{{ n.onHub ? 'Có trên kho' : 'Chưa có trên kho' }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Tệp trong gói</h2>
        <p class="m-0 break-all font-mono text-small text-fog">{{ d.files.join(' · ') }}</p>
      </div>

      <aside class="min-w-0 rounded-card border border-ash bg-canvas p-4 lg:sticky lg:top-20">
        <h2 class="mb-2 font-display text-title font-semibold">Dùng gói này</h2>
        <a :href="download" download class="mb-2 flex w-full items-center justify-center rounded-button bg-blue px-3.5 py-2 font-semibold text-canvas shadow-press hover:bg-blue-deep">Tải về (.zip)</a>
        <OpenInPlacetFlow v-if="!d.files.includes('resource.json') && !d.files.includes('application.json')" kind="pack" />
        <p v-if="missing.length" class="mt-3 rounded-input border border-[#fde68a] bg-amber-tint px-3 py-2 text-small text-amber">Cần {{ missing.length }} plugin chưa có trên kho: {{ missing.map((n) => n.id).join(', ') }}.</p>
        <p v-if="d.resource === 'register' || d.resource === 'automation'" class="mt-3 text-small">Trong Sổ dữ liệu, chọn Nhập mẫu Hub rồi mở tệp ZIP. Kiểm tra cột trước khi tạo sổ riêng. Lịch nhắc mặc định tắt.</p>
        <p v-else-if="d.files.includes('application.json')" class="mt-3 text-small">Mở Trang và xuất bản trên khung vẽ. Chọn tệp ZIP rồi liên kết các nhóm của bạn trước khi xuất bản.</p>
        <p v-else-if="d.files.includes('resource.json')" class="mt-3 text-small">Tệp resource.json chứa thiết lập giao diện. Kiểm tra trước khi áp dụng vào bản nháp.</p>
        <ol v-else class="mb-0 mt-3 list-decimal space-y-1 pl-5 text-small text-slate">
          <li>Giải nén tệp vừa tải</li>
          <li>Vào Quản trị → Cài gói</li>
          <li>Chọn tất cả tệp, xem trước rồi bấm Cài</li>
        </ol>
      </aside>
    </div>
  </div>
</template>
