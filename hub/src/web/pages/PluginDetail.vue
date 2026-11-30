<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { api } from '../lib/api.ts'
import CopyLine from '../components/CopyLine.vue'
import OpenInPlacetFlow from '../components/OpenInPlacetFlow.vue'
import type { PluginManifest } from '../../../../app/server/plugins/types.ts'
import type { PluginDetailResponse, TrustResponse } from '../../worker/types.ts'

type ManifestRow = { id: string; label: string; type?: string; required?: boolean }
type ManifestView = Partial<Omit<PluginManifest, 'config' | 'reads' | 'writes' | 'ports'>> & {
  config?: ManifestRow[]
  reads?: ManifestRow[]
  writes?: ManifestRow[]
  ports?: ManifestRow[]
}

const props = defineProps({ id: { type: String, required: true } })
const d = ref<PluginDetailResponse>(null as unknown as PluginDetailResponse)
const manifest = ref<PluginManifest | null>(null)
const warnings = ref<string[]>([])
const version = ref('')
const trust = ref<TrustResponse | null>(null)
const state = ref('loading')
const error = ref('')
const verError = ref('')
let seq = 0

async function load() {
  const my = ++seq
  state.value = 'loading'; d.value = null as unknown as PluginDetailResponse
  try {
    const [item, t] = await Promise.all([api.get<PluginDetailResponse>('/api/items/plugin/' + encodeURIComponent(props.id)), api.get<TrustResponse>('/api/trust').catch(() => null)])
    if (my !== seq) return
    d.value = item; manifest.value = item.manifest; warnings.value = item.warnings ?? []; version.value = item.version; trust.value = t; verError.value = ''
    state.value = 'ok'
  } catch (e) { if (my !== seq) return; error.value = (e as Error).message; state.value = 'error' }
}
watch(() => props.id, load, { immediate: true })

// An older version: its manifest comes from the catalog path the core itself reads.
async function pickVersion() {
  const my = ++seq
  verError.value = ''
  if (version.value === d.value.version) { manifest.value = d.value.manifest; warnings.value = d.value.warnings ?? []; return }
  try {
    const m = await api.get<PluginManifest>(`/catalog/plugins/${encodeURIComponent(props.id)}/${encodeURIComponent(version.value)}/plugin.json`)
    if (my !== seq) return
    manifest.value = m; warnings.value = []
  } catch (e) { if (my === seq) { verError.value = (e as Error).message; version.value = d.value.version; manifest.value = d.value.manifest; warnings.value = d.value.warnings ?? [] } }
}

// Manifest links are author input: only http(s) becomes a link.
const web = (u: string | undefined): string | undefined => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null as unknown as undefined)
const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString('vi-VN') : '')
const m = computed<ManifestView>(() => manifest.value ?? {})
const lines = computed(() => trust.value && [`PLUGIN_CATALOGS=${trust.value.url}`, `PLUGIN_TRUSTED_KEYS=${trust.value.keyId}:${trust.value.publicKey}`])
const th = 'bg-paper px-2.5 py-2 text-left font-semibold text-slate'
const td = 'border-b border-ash px-2.5 py-2 align-top'
</script>

<template>
  <div>
    <p class="mb-2.5 text-small"><RouterLink to="/" class="text-blue hover:underline">Khám phá</RouterLink> / Plugin</p>
    <p v-if="state === 'loading'" class="py-10 text-center text-fog" role="status">Đang tải…</p>
    <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep" role="alert">
      {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
    </div>
    <div v-else class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="rounded-md bg-[#f3e8ff] px-2 py-0.5 text-micro font-semibold text-violet">Plugin</span>
          <span class="rounded-pill bg-amber-tint px-2.5 py-0.5 text-small font-semibold text-amber">◆ Cộng đồng · đã kiểm duyệt</span>
        </div>
        <h1 class="mt-2 break-words font-display text-page font-bold">{{ d.title }}</h1>
        <p class="m-0 break-words text-fog">{{ d.slug }} · v{{ version }}<template v-if="m.author?.name"> · {{ m.author.name }}</template><template v-if="m.license"> · {{ m.license }}</template></p>
        <p class="whitespace-pre-wrap break-words">{{ d.description }}</p>

        <div v-if="warnings.length" class="rounded-input border border-[#fde68a] bg-amber-tint px-3 py-2 text-amber" role="note">
          <p v-for="w in warnings" :key="w" class="m-0">⚠ {{ w }}</p>
        </div>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Phiên bản</h2>
        <label for="ver" class="sr-only">Chọn phiên bản</label>
        <select id="ver" v-model="version" class="rounded-input border border-smoke bg-canvas px-3 py-2" @change="pickVersion">
          <option v-for="v in d.versions" :key="v.version" :value="v.version">{{ v.version }}{{ v.version === d.version ? ' (mới nhất)' : '' }} · {{ fmt(v.decided_at) }}</option>
        </select>
        <p v-if="verError" class="mt-1 text-small text-red" role="alert">{{ verError }}</p>

        <template v-for="[title, key, cols] in [['Cấu hình', 'config', true], ['Đọc từ hồ sơ', 'reads', false], ['Ghi vào hồ sơ', 'writes', false], ['Cổng ra', 'ports', false]]" :key="key">
          <template v-if="m[key]?.length">
            <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">{{ title }}</h2>
            <div class="overflow-x-auto rounded-card border border-ash bg-canvas">
              <table class="w-full border-collapse">
                <thead><tr><th :class="th">Tên</th><th :class="th">Mã</th><th v-if="key !== 'ports'" :class="th">Kiểu</th><th v-if="cols" :class="th">Bắt buộc</th></tr></thead>
                <tbody>
                  <tr v-for="r in m[key]" :key="r.id">
                    <td :class="td">{{ r.label }}</td><td :class="td"><code class="break-all font-mono text-small">{{ r.id }}</code></td>
                    <td v-if="key !== 'ports'" :class="td">{{ r.type }}</td><td v-if="cols" :class="td">{{ r.required ? 'Có' : 'Không' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </template>

        <template v-if="m.runtime?.image || m.repository || m.homepage">
          <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Liên kết</h2>
          <ul class="m-0 list-none space-y-1 p-0 text-slate">
            <li v-if="m.runtime?.image">Ảnh chạy: <code class="break-all font-mono text-small">{{ m.runtime.image }}</code></li>
            <li v-if="web(m.repository)">Mã nguồn: <a :href="web(m.repository)" target="_blank" rel="noopener" class="break-all text-blue hover:underline">{{ m.repository }}</a></li>
            <li v-if="web(m.homepage)">Trang chủ: <a :href="web(m.homepage)" target="_blank" rel="noopener" class="break-all text-blue hover:underline">{{ m.homepage }}</a></li>
          </ul>
        </template>

        <h2 class="mb-2.5 mt-7 font-display text-heading font-semibold">Gói quy trình dùng plugin này</h2>
        <p v-if="!d.usedBy.length" class="text-fog">Chưa có gói nào dùng plugin này.</p>
        <ul v-else class="m-0 flex list-none flex-wrap gap-2 p-0">
          <li v-for="p in d.usedBy" :key="p.slug"><RouterLink :to="'/goi/' + encodeURIComponent(p.slug)" class="rounded-pill bg-paper px-2.5 py-1 text-small text-blue hover:underline">{{ p.title }}</RouterLink></li>
        </ul>
      </div>

      <aside class="min-w-0 rounded-card border border-ash bg-canvas p-4 lg:sticky lg:top-20">
        <h2 class="mb-2 font-display text-title font-semibold">Cài vào PlacetFlow</h2>
        <OpenInPlacetFlow kind="plugin" :id="d.slug" />
        <p class="mb-1 mt-4 text-small text-fog">Lần đầu: thêm 2 dòng vào <code class="font-mono">.env</code> của máy chủ PlacetFlow rồi khởi động lại.</p>
        <template v-if="lines"><CopyLine v-for="l in lines" :key="l" :text="l" /></template>
        <p v-else class="text-small text-red">Chưa lấy được khoá ký của kho. Xem trang <RouterLink to="/tin-cay" class="underline">Tin cậy</RouterLink>.</p>
        <ol class="mb-0 mt-3 list-decimal space-y-1 pl-5 text-small text-slate">
          <li>Khởi động lại PlacetFlow sau khi sửa <code class="font-mono">.env</code></li>
          <li>Vào Quản trị → Plugin → Danh mục</li>
          <li>Bấm Cài ở “{{ d.title }}”</li>
          <li>Chạy container theo lệnh trang hiện ra</li>
        </ol>
        <p class="mb-0 mt-3 text-small"><RouterLink to="/tin-cay" class="text-blue hover:underline">Khoá cộng đồng là gì?</RouterLink> · <a href="/catalog/bundle.json" download class="text-blue hover:underline">Tải gói ngoại tuyến</a></p>
      </aside>
    </div>
  </div>
</template>
