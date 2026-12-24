<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import UiAlert from '@core-ui/UiAlert.vue'
import UiBadge from '@core-ui/UiBadge.vue'
import UiDisclosure from '@core-ui/UiDisclosure.vue'
import UiField from '@core-ui/UiField.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import UiPanel from '@core-ui/UiPanel.vue'
import { input } from '../../../../app/web/src/ui/classes.ts'
import { permissionGroups } from '../../../../app/web/src/features/system/plugin-admin.ts'
import { api } from '../lib/api.ts'
import { readyLabel } from '../lib/browse.ts'
import { canInstall, pluginUse } from '../lib/use.ts'
import { listAddress, setTitle } from '../router.ts'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import UseSteps from '../components/UseSteps.vue'
import type { PluginContract, PluginManifest } from '../../../../app/server/plugins/types.ts'
import type { PluginDetailResponse } from '../../worker/types.ts'

const props = defineProps<{ id: string }>()
const back = listAddress()
const d = ref<PluginDetailResponse | null>(null)
const m = ref<PluginManifest | null>(null)
const version = ref('')
const at = ref(LOADING)
const verError = ref('')
let seq = 0

async function load() {
  const my = ++seq
  at.value = LOADING; d.value = null
  try {
    const item = await api.get<PluginDetailResponse>('/api/items/plugin/' + encodeURIComponent(props.id))
    if (my !== seq) return
    d.value = item; m.value = item.manifest; version.value = item.version; verError.value = ''
    at.value = OK
    setTitle(item.title)
  } catch (e) { if (my === seq) at.value = failed(e) }
}
watch(() => props.id, load, { immediate: true })

// An older version: its manifest comes from the catalog path the core itself reads.
async function pickVersion() {
  const my = ++seq, item = d.value!
  verError.value = ''
  if (version.value === item.version) { m.value = item.manifest; return }
  try {
    const older = await api.get<PluginManifest>(`/catalog/plugins/${encodeURIComponent(props.id)}/${encodeURIComponent(version.value)}/plugin.json`)
    if (my === seq) m.value = older
  } catch (e) { if (my === seq) { verError.value = (e as Error).message; version.value = item.version; m.value = item.manifest } }
}

// Manifest links are author input: only http(s) becomes a link.
const web = (u: string | undefined): string | undefined => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : undefined)
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString('vi-VN') : '')
const facts = (c: PluginContract) => [
  ...c.config.map((x) => ({ ...x, part: 'Thiết lập' })), ...c.reads.map((x) => ({ ...x, part: 'Đọc' })),
  ...c.writes.map((x) => ({ ...x, part: 'Ghi' })), ...c.ports.map((x) => ({ ...x, part: 'Kết quả', type: '' })),
]
const tables = computed(() => (!m.value ? [] : m.value.schema === 2 ? m.value.operations.map((o) => ({ title: o.title, rows: facts(o) })) : [{ title: '', rows: facts(m.value) }]))
const th = 'px-3 py-2 text-left font-semibold'
const td = 'border-t border-ash px-3 py-2 align-top wrap-anywhere'
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader v-if="d && m" :title="d.title" :description="d.description" :back="{ label: 'Tìm mẫu', href: back }">
      <template #status><UiBadge :tone="canInstall(m) ? 'good' : 'wait'">{{ readyLabel({ kind: 'plugin', ready: canInstall(m) }) }}</UiBadge></template>
    </UiPageHeader>
    <UiPageHeader v-else title="Tiện ích mở rộng" :back="{ label: 'Tìm mẫu', href: back }" />
    <PageState :at="at" @retry="load" />

    <div v-if="d && m" class="grid gap-5 lg:grid-cols-3 lg:items-start">
      <aside class="min-w-0 lg:col-start-3 lg:row-start-1">
        <UseSteps v-if="canInstall(m)" :key="m.id + m.version" title="Cài tiện ích này" :use="pluginUse(m)" />
        <UiAlert v-else tone="wait">
          <p class="font-semibold">Người đăng chưa kèm bản chạy</p>
          <p class="mt-1 text-small">Hiện chỉ xem được tiện ích này làm gì. Khi có bản chạy, cách cài sẽ hiện ở đây.</p>
        </UiAlert>
      </aside>

      <div class="flex min-w-0 flex-col gap-5 lg:col-span-2 lg:row-start-1">
        <UiPanel title="Tiện ích này làm gì với hồ sơ" :description="`Theo khai báo của người đăng${d.author ? ` (${d.author})` : ''}. Người kiểm duyệt đã đọc khai báo này, không đọc mã nguồn.`">
          <div v-for="(group, i) in permissionGroups(m)" :key="i" class="mb-3 last:mb-0">
            <h3 v-if="group.title" class="mb-1.5 font-semibold">{{ group.title }}</h3>
            <ul class="flex list-disc flex-col gap-1.5 pl-5"><li v-for="line in group.lines" :key="line">{{ line }}</li></ul>
          </div>
          <p class="mt-3 text-small text-steel">Giấy phép: {{ m.license }}</p>
        </UiPanel>

        <UiPanel v-if="d.usedBy.length" title="Mẫu có dùng tiện ích này">
          <ul class="flex flex-col gap-1.5"><li v-for="p in d.usedBy" :key="p.slug"><a :href="'/goi/' + encodeURIComponent(p.slug)" class="text-blue underline">{{ p.title }}</a></li></ul>
        </UiPanel>

        <UiDisclosure summary="Chi tiết kỹ thuật" framed>
          <div class="flex flex-col gap-4">
            <UiField v-if="d.versions.length > 1" id="ver" label="Phiên bản" :error="verError" class="max-w-xs">
              <select id="ver" v-model="version" :class="input" @change="pickVersion">
                <option v-for="v in d.versions" :key="v.version" :value="v.version">{{ v.version }}{{ v.version === d.version ? ' (mới nhất)' : '' }} · {{ date(v.decided_at) }}</option>
              </select>
            </UiField>
            <ul class="flex flex-col gap-1 text-small">
              <li>Mã: <code class="font-mono">{{ d.slug }}</code></li>
              <li v-if="d.versions.length < 2">Phiên bản {{ d.version }}, duyệt ngày {{ date(d.versions[0].decided_at) }}</li>
              <li v-if="m.author?.name">Tác giả: {{ m.author.name }}</li>
              <li v-if="m.runtime?.image">Ảnh container: <code class="font-mono break-all">{{ m.runtime.image }}</code></li>
              <li v-if="web(m.repository)">Mã nguồn: <a :href="web(m.repository)" target="_blank" rel="noopener" class="break-all text-blue underline">{{ m.repository }}</a></li>
              <li v-if="web(m.homepage)">Trang chủ: <a :href="web(m.homepage)" target="_blank" rel="noopener" class="break-all text-blue underline">{{ m.homepage }}</a></li>
            </ul>
            <div v-for="t in tables" :key="t.title" class="overflow-x-auto rounded-card border border-ash">
              <table class="w-full text-small">
                <caption v-if="t.title" class="px-3 py-2 text-left font-semibold">{{ t.title }}</caption>
                <thead class="bg-paper"><tr><th :class="th" scope="col">Phần</th><th :class="th" scope="col">Tên</th><th :class="th" scope="col">Mã</th><th :class="th" scope="col">Kiểu</th></tr></thead>
                <tbody><tr v-for="r in t.rows" :key="r.part + r.id"><td :class="td">{{ r.part }}</td><td :class="td">{{ r.label }}{{ 'required' in r && r.required ? ' (bắt buộc)' : '' }}</td><td :class="td"><code class="font-mono">{{ r.id }}</code></td><td :class="td">{{ r.type }}</td></tr></tbody>
              </table>
            </div>
          </div>
        </UiDisclosure>
      </div>
    </div>
  </div>
</template>
