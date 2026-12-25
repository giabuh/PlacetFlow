<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The rows a unit put in, as they are used now: read only. Who can see them and what they are used for stand first, because nobody else
     says it. A cell is corrected in the file and the file sent again; what a unit's own software gave (phanMem) is corrected there. -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { TepDuLieuResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { t, T } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import { readAgo, usesOf } from './tep.ts'

const props = defineProps<{ slug: string; phanMem?: boolean }>()
const back = { label: 'Dữ liệu của phòng', href: routeOf('lienThong') }
const file = ref<TepDuLieuResponse | null>(null)
const failed = ref('')
const refused = ref(false) // not for this person: trying again does not help
async function load() {
  failed.value = ''
  try { file.value = await api<TepDuLieuResponse>(`/lien-thong/${props.phanMem ? 'nguon' : 'tep'}/${encodeURIComponent(props.slug)}/du-lieu`) } catch (e) {
    refused.value = [400, 403, 404].includes((e as ApiError).status)
    failed.value = (e as Error).message
  }
}
onMounted(load)

// The column a row is known by comes first and heads it on a phone.
const columns = computed(() => {
  const by = file.value?.cotNhanRa
  const all = (file.value?.columns ?? []).map((c, i) => ({ key: `c${i}`, label: c.label, primary: by ? c.name === by : i === 0, class: 'max-w-md min-w-28 wrap-anywhere' }))
  return [...all.filter((c) => c.primary), ...all.filter((c) => !c.primary)]
})
const rows = computed(() => (file.value?.rows ?? []).map((r, i) => ({ id: String(i), ...Object.fromEntries(r.map((v, j) => [`c${j}`, v])) }) as Record<string, unknown>))
const about = computed(() => (file.value ? [`${number(file.value.rows.length, 0)} dòng`, file.value.docLuc && `${props.phanMem ? 'đọc' : 'cập nhật'} ${readAgo(file.value.docLuc)}`].filter(Boolean).join(' · ') : ''))
const seenBy = computed(() => { const { laTruong, phongBan, nguoiTai } = file.value!; return !laTruong ? `trưởng ${phongBan} và bạn, người đã tải bản này` : `bạn, trưởng ${phongBan}${nguoiTai ? `, và ${nguoiTai}, người đã tải bản này` : ''}` })
const uses = computed(() => (file.value!.dangKy === 'hoat-dong' ? usesOf(Object.values(file.value!.entry?.khai_niem ?? {}), props.phanMem) : []))
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="file?.ten ?? 'Dữ liệu của phòng'" :description="about" :back="back">
      <template v-if="file && !phanMem && file.dangKy !== 'chua-dang-ky'" #actions><UiButton id="tai-ban-moi" icon="upload" :href="routeOf('napTep', {}, { nguon: slug })">Tải bản mới</UiButton></template>
    </UiPageHeader>
    <UiPanel v-if="refused"><UiEmpty icon="lock" title="Bạn không xem được dữ liệu này" :text="failed"><template #action><UiButton :href="back.href">Về Dữ liệu của phòng</UiButton></template></UiEmpty></UiPanel>
    <UiAlert v-else-if="failed" tone="error">Chưa tải được dữ liệu: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!file" role="status" class="text-steel">Đang tải dữ liệu…</p>
    <template v-else>
      <UiPanel>
        <dl class="flex flex-col gap-3">
          <div class="grid gap-x-6 gap-y-0.5 md:grid-cols-4">
            <dt class="font-semibold text-charcoal">Ai xem được bảng này</dt>
            <dd id="ai-xem" class="wrap-anywhere md:col-span-3">Chỉ {{ seenBy }}.</dd>
          </div>
          <div class="grid gap-x-6 gap-y-0.5 md:grid-cols-4">
            <dt class="font-semibold text-charcoal">Dùng để làm gì</dt>
            <dd class="flex flex-col gap-1 wrap-anywhere md:col-span-3">
              <p v-for="u in uses" :key="u">{{ u }}</p>
              <p v-for="q in file.quyTrinh ?? []" :key="q">{{ T('quyTrinh') }} “{{ q }}” tra dữ liệu này: {{ t('nguoiDuyet') }} thấy dòng khớp với {{ t('deNghi') }}.</p>
              <p v-if="!uses.length && !file.quyTrinh?.length">{{ file.dangKy === 'hoat-dong' ? `Hiện chỉ để xem lại ở đây, chưa dùng để kiểm tra ${t('deNghi')} nào.` : 'Chưa dùng được: còn thiếu một bước cho biết tệp nói về gì.' }}</p>
              <p v-if="!file.quyTrinh" class="text-small text-fog">Chưa kiểm tra được {{ t('quyTrinh') }} nào đang tra dữ liệu này.</p>
            </dd>
          </div>
          <div class="grid gap-x-6 gap-y-0.5 md:grid-cols-4">
            <dt class="font-semibold text-charcoal">Sửa một con số</dt>
            <dd class="wrap-anywhere md:col-span-3">{{ phanMem ? `Sửa trong phần mềm của ${file.phongBan}, nơi giữ dữ liệu này. Ở đây chỉ để xem; giá trị mới hiện ra sau lần đọc tới.` : 'Sửa trong tệp của bạn, rồi tải bản mới.' }}</dd>
          </div>
        </dl>
      </UiPanel>
      <UiPanel flush>
        <UiTable :columns="columns" :rows="rows" :page-size="20" :search="rows.length > 10 ? (r) => Object.values(r) : undefined" search-label="Tìm trong bảng" empty="Chưa có dòng nào." />
      </UiPanel>
    </template>
  </div>
</template>
