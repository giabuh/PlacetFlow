<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import OpenInPlacetFlow from '../components/OpenInPlacetFlow.vue'
import BlockOutline from '../components/BlockOutline.vue'
import AppPages from '../components/AppPages.vue'
import PackDiagrams from '../components/PackDiagrams.vue'
import { types } from '../../../../app/server/registers/model.ts'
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
const h2 = 'mb-2.5 mt-7 font-display text-heading font-semibold'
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
        <p class="m-0 break-words text-fog">{{ d.slug }} · v{{ d.version }}<template v-if="!d.layout"> · {{ d.graphs?.length ?? 0 }} quy trình</template></p>
        <p class="whitespace-pre-wrap break-words">{{ d.description }}</p>

        <template v-if="d.layout">
          <h2 :class="h2">Bố cục của mẫu</h2>
          <p class="mb-2.5 mt-0 max-w-[70ch] text-slate">Các khối của mẫu, không kèm dữ liệu. Trường được ghi bằng mã khi mẫu không đặt nhãn.</p>
          <div class="rounded-card border border-ash bg-paper-soft p-3"><BlockOutline :blocks="d.layout" :registers="[]" /></div>
        </template>

        <template v-if="!d.application && !d.layout">
          <h2 :class="h2">Quy trình trong gói</h2>
          <p v-if="!d.graphs?.length" class="text-fog">Gói này chưa có quy trình nào.</p>
          <ul v-else class="m-0 list-disc space-y-1 pl-5">
            <li v-for="g in d.graphs" :key="g.key" class="break-words">{{ g.name }}</li>
          </ul>
        </template>

        <template v-if="!d.layout">
          <h2 :class="h2">Xem trước sơ đồ</h2>
          <div id="xem-truoc"><PackDiagrams :graphs="d.graphs ?? []" /></div>
        </template>

        <template v-if="d.application">
          <h2 :class="h2">Các trang của ứng dụng</h2>
          <p class="mb-2.5 mt-0 max-w-[70ch] text-slate">Bố cục người dùng sẽ thấy, không kèm dữ liệu. Trang tạo từ quy trình tự đổi theo khi bạn sửa quy trình.</p>
          <p v-if="d.application.cut" class="mb-2.5 mt-0 rounded-input border border-[#fde68a] bg-amber-tint px-3 py-2 text-small text-amber">Ứng dụng quá lớn nên trang này chỉ hiện một phần. Tải gói về và mở màn hình cài đặt để xem đủ trước khi dùng.</p>
          <AppPages :app="d.application" />

          <template v-if="d.application.effects.length">
            <h2 :class="h2">Khi chạy, ứng dụng này</h2>
            <ul class="m-0 list-disc space-y-1 pl-5">
              <li v-for="(e, i) in d.application.effects" :key="i" class="break-words" :class="e.ask && 'font-semibold text-amber'">{{ e.text }}</li>
            </ul>
          </template>

          <h2 :class="h2">Nhóm cần chọn khi cài</h2>
          <p class="mb-2.5 mt-0 max-w-[70ch] text-slate">Tên do người làm gói đặt. Cột bên cạnh là việc nhóm được làm, đọc từ quy trình.</p>
          <div class="overflow-x-auto rounded-card border border-ash bg-canvas">
            <table class="w-full border-collapse">
              <thead><tr><th :class="th" scope="col">Tên trong gói</th><th :class="th" scope="col">Nhóm được làm</th></tr></thead>
              <tbody>
                <tr v-for="s in d.application.slots" :key="s.id" class="last:*:border-b-0"><td :class="td" class="break-words">{{ s.label }}</td><td :class="td" class="break-words"><div v-for="u in s.uses" :key="u">{{ u }}</div><div v-if="s.more" class="text-fog">và {{ s.more }} việc nữa</div></td></tr>
              </tbody>
            </table>
          </div>

          <template v-if="d.application.registers.length">
            <h2 :class="h2">Sổ dữ liệu cần có</h2>
            <p class="mb-2.5 mt-0 text-slate">Gói chỉ chứa tên cột. Khi cài, bạn tạo sổ mới hoặc chọn sổ có cùng cột.</p>
            <div v-for="r in d.application.registers" :key="r.id" class="mb-3 overflow-x-auto rounded-card border border-ash bg-canvas">
              <table class="w-full border-collapse">
                <caption class="px-2.5 py-2 text-left font-semibold">{{ r.name }}</caption>
                <thead><tr><th :class="th" scope="col">Cột</th><th :class="th" scope="col">Loại</th><th :class="th" scope="col">Bắt buộc</th></tr></thead>
                <tbody>
                  <tr v-for="f in r.fields" :key="f.name" class="last:*:border-b-0"><td :class="td" class="break-words">{{ f.name }}</td><td :class="td">{{ types[f.type] }}</td><td :class="td">{{ f.required ? 'Có' : 'Không' }}</td></tr>
                </tbody>
              </table>
            </div>
          </template>

          <template v-if="d.application.links.length">
            <h2 :class="h2">Liên kết hoàn tất sau khi cài</h2>
            <ul class="m-0 list-disc space-y-1 pl-5">
              <li v-for="l in d.application.links" :key="l.kind + l.id" class="break-words">
                <template v-if="l.kind === 'source'">{{ l.name }}, gồm cột {{ l.columns.join(', ') }}</template>
                <template v-else>{{ l.name }}, quy trình được mở từ một nút</template>
              </li>
            </ul>
          </template>
        </template>

        <h2 :class="h2">Plugin cần có</h2>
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

        <h2 :class="h2">Tệp trong gói</h2>
        <p class="m-0 break-all font-mono text-small text-fog">{{ d.files.join(' · ') }}</p>
      </div>

      <aside class="min-w-0 rounded-card border border-ash bg-canvas p-4 lg:sticky lg:top-20">
        <h2 class="mb-2 font-display text-title font-semibold">Dùng gói này</h2>
        <a :href="download" download class="mb-2 flex w-full items-center justify-center rounded-button bg-blue px-3.5 py-2 font-semibold text-canvas shadow-press hover:bg-blue-deep">Tải về (.zip)</a>
        <OpenInPlacetFlow v-if="!d.files.includes('resource.json') && !d.files.includes('application.json')" kind="pack" />
        <p v-if="missing.length" class="mt-3 rounded-input border border-[#fde68a] bg-amber-tint px-3 py-2 text-small text-amber">Cần {{ missing.length }} plugin chưa có trên kho: {{ missing.map((n) => n.id).join(', ') }}.</p>
        <p v-if="d.resource === 'register' || d.resource === 'automation'" class="mt-3 text-small">Trong Sổ dữ liệu, chọn Nhập mẫu Hub rồi mở tệp ZIP. Kiểm tra cột trước khi tạo sổ riêng. Lịch nhắc mặc định tắt.</p>
        <p v-else-if="d.files.includes('application.json')" class="mt-3 text-small">Tệp ZIP chứa application.json. Khi cài vào PlacetFlow, bạn chọn nhóm cho từng vị trí rồi kiểm tra bản nháp. Ứng dụng chỉ chạy khi bạn xuất bản.</p>
        <p v-else-if="d.layout" class="mt-3 text-small">Tệp ZIP chứa resource.json. Mẫu chỉ có bố cục, không kèm dữ liệu, sổ hay quyền xem của nơi tạo.</p>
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
