<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import UiAlert from '@core-ui/UiAlert.vue'
import UiBadge from '@core-ui/UiBadge.vue'
import UiDisclosure from '@core-ui/UiDisclosure.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import UiPanel from '@core-ui/UiPanel.vue'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import { readyLabel } from '../lib/browse.ts'
import { packUse } from '../lib/use.ts'
import { listAddress, setTitle } from '../router.ts'
import AppPages from '../components/AppPages.vue'
import BlockOutline from '../components/BlockOutline.vue'
import PackDiagrams from '../components/PackDiagrams.vue'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import UseSteps from '../components/UseSteps.vue'
import { types } from '../../../../app/server/registers/model.ts'
import type { PackDetailResponse } from '../../worker/types.ts'

const props = defineProps<{ slug: string }>()
const back = listAddress()
const d = ref<PackDetailResponse | null>(null)
const at = ref(LOADING)
let seq = 0

async function load() {
  const my = ++seq
  at.value = LOADING; d.value = null
  try {
    const r = await api.get<PackDetailResponse>('/api/items/pack/' + encodeURIComponent(props.slug))
    if (my !== seq) return
    d.value = r; at.value = OK
    setTitle(r.title)
  } catch (e) { if (my === seq) at.value = failed(e) }
}
watch(() => props.slug, load, { immediate: true })

const missing = computed(() => (d.value?.needs ?? []).filter((n) => !n.ready))
const use = computed(() => packUse({ files: d.value!.files, resource: d.value!.resource, oldFormat: !d.value!.application }))
const download = computed(() => `/api/packs/${encodeURIComponent(d.value!.slug)}/${encodeURIComponent(d.value!.version)}/download`)
const graphs = computed(() => d.value?.graphs ?? [])
const th = 'px-3 py-2 text-left font-semibold'
const td = 'border-t border-ash px-3 py-2 align-top wrap-anywhere'
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader v-if="d" :title="d.title" :description="d.description || (graphs.length ? `Gồm ${graphs.length} quy trình, tải về một lần.` : undefined)" :back="{ label: 'Tìm mẫu', href: back }">
      <template #status><UiBadge :tone="missing.length ? 'wait' : 'good'">{{ readyLabel({ kind: 'pack', ready: !missing.length }) }}</UiBadge></template>
    </UiPageHeader>
    <UiPageHeader v-else title="Mẫu" :back="{ label: 'Tìm mẫu', href: back }" />
    <PageState :at="at" @retry="load" />

    <div v-if="d" class="grid gap-5 lg:grid-cols-3 lg:items-start">
      <aside class="min-w-0 lg:col-start-3 lg:row-start-1">
        <UseSteps title="Dùng mẫu này" :use="use" :download="download">
          <UiAlert v-if="missing.length" tone="wait" class="mb-5">Mẫu cần {{ missing.length }} tiện ích chưa cài được: {{ missing.map((n) => n.title ?? n.id).join(', ') }}. Bước dùng tiện ích đó sẽ chưa chạy.</UiAlert>
        </UseSteps>
      </aside>

      <div class="flex min-w-0 flex-col gap-5 lg:col-span-2 lg:row-start-1">
        <UiPanel v-if="d.layout" title="Mẫu trông như thế nào" description="Bố cục các khối, không kèm dữ liệu. Mục chưa có nhãn hiện bằng mã.">
          <BlockOutline :blocks="d.layout" :registers="[]" />
        </UiPanel>
        <UiPanel v-if="graphs.length" :title="graphs.length > 1 ? `${graphs.length} quy trình trong mẫu` : 'Các bước của quy trình'"><PackDiagrams :graphs="graphs" /></UiPanel>

        <template v-if="d.application">
          <UiPanel title="Trang người dùng sẽ thấy" description="Bố cục, không kèm dữ liệu. Trang tạo từ quy trình tự đổi khi bạn sửa quy trình.">
            <UiAlert v-if="d.application.cut" tone="wait" class="mb-3">Ứng dụng quá lớn nên ở đây chỉ hiện một phần. Bạn xem được đủ khi mở tệp trong PlacetFlow, trước khi cài.</UiAlert>
            <AppPages :app="d.application" />
          </UiPanel>
          <UiPanel v-if="d.application.effects.length" title="Khi chạy, ứng dụng này">
            <ul class="flex list-disc flex-col gap-1.5 pl-5"><li v-for="(e, i) in d.application.effects" :key="i" :class="e.ask && 'font-semibold text-amber'">{{ e.text }}</li></ul>
          </UiPanel>
          <UiPanel v-if="d.application.slots.length" title="Nhóm bạn sẽ chọn khi cài" description="Tên do người làm mẫu đặt, kèm việc nhóm được làm.">
            <ul class="divide-y divide-ash">
              <li v-for="s in d.application.slots" :key="s.id" class="py-2.5 first:pt-0 last:pb-0">
                <p class="font-semibold">{{ s.label }}</p>
                <p v-for="u in s.uses" :key="u" class="text-small text-steel">{{ u }}</p>
                <p v-if="s.more" class="text-small text-fog">và {{ s.more }} việc nữa</p>
              </li>
            </ul>
          </UiPanel>
          <UiPanel v-if="d.application.registers.length" title="Sổ dữ liệu cần có" description="Mẫu chỉ có tên cột. Khi cài, bạn tạo sổ mới hoặc chọn sổ có cùng cột.">
            <div class="flex flex-col gap-3">
              <div v-for="r in d.application.registers" :key="r.id" class="overflow-x-auto rounded-card border border-ash">
                <table class="w-full text-small">
                  <caption class="px-3 py-2 text-left text-body font-semibold">{{ r.name }}</caption>
                  <thead class="bg-paper"><tr><th :class="th" scope="col">Cột</th><th :class="th" scope="col">Loại</th><th :class="th" scope="col">Bắt buộc</th></tr></thead>
                  <tbody><tr v-for="f in r.fields" :key="f.name"><td :class="td">{{ f.name }}</td><td :class="td">{{ types[f.type] }}</td><td :class="td">{{ f.required ? 'Có' : 'Không' }}</td></tr></tbody>
                </table>
              </div>
            </div>
          </UiPanel>
          <UiPanel v-if="d.application.links.length" title="Việc cần nối sau khi cài">
            <ul class="flex list-disc flex-col gap-1.5 pl-5">
              <li v-for="l in d.application.links" :key="l.kind + l.id">{{ l.kind === 'source' ? `${l.name}, gồm cột ${l.columns.join(', ')}` : `${l.name}, quy trình được mở từ một nút` }}</li>
            </ul>
          </UiPanel>
        </template>

        <UiPanel v-if="d.needs.length" title="Tiện ích cần có">
          <ul class="divide-y divide-ash">
            <li v-for="n in d.needs" :key="n.id" class="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <a v-if="n.onHub" :href="'/plugin/' + encodeURIComponent(n.id)" class="min-w-0 text-blue underline">{{ n.title }}</a><span v-else class="min-w-0">{{ n.id }}</span>
              <UiBadge :tone="n.ready ? 'good' : 'wait'">{{ n.onHub ? readyLabel({ kind: 'plugin', ready: n.ready }) : 'Kho chưa có' }}</UiBadge>
            </li>
          </ul>
        </UiPanel>

        <UiDisclosure summary="Chi tiết kỹ thuật" framed>
          <ul class="flex flex-col gap-1 text-small wrap-anywhere">
            <li v-if="d.author">Người đăng: {{ d.author }}</li>
            <li>Loại: {{ resources[d.resource] }}</li>
            <li>Mã: <code class="font-mono">{{ d.slug }}</code></li>
            <li>Phiên bản {{ d.version }}</li>
            <li v-for="n in d.needs" :key="n.id">Cần <code class="font-mono">{{ n.id }}</code> từ phiên bản {{ n.minVersion }}</li>
            <li>Tệp trong mẫu: <span class="font-mono">{{ d.files.join(' · ') }}</span></li>
          </ul>
        </UiDisclosure>
      </div>
    </div>
  </div>
</template>
