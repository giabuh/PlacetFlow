<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Lý do hay bị trả lại": the reasons reviewers sent requests back for, grouped per process by fixed rules, one block each: how often,
     where most, and the cases behind it. Whoever reviews the process reads them; its administrator opens one dialog to keep a reason from
     coming back (SuaLyDo.vue). `initial` is a loaded answer to show first (the tests feed it). -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, watch, type PropType } from 'vue'
import type { BaiHocHoSoResponse, BaiHocListResponse, Lesson } from '../../../../server/ekg/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { RELOAD } from '../../core/run.ts'
import { date } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { countLine, ruleState } from './lessons.ts'
import SuaLyDo from './SuaLyDo.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ busy: String, initial: Object as PropType<BaiHocListResponse | null>, username: String, callApi: { type: Function as PropType<CallApi>, default: api } })
const data = ref<BaiHocListResponse | null>(props.initial ?? null)
const failed = ref('')
const loading = ref(false)
const said = ref('')
let wanted: string | undefined

async function load(key?: string) {
  wanted = key
  loading.value = true
  failed.value = ''
  try {
    const answer = await props.callApi<BaiHocListResponse>(`/bai-hoc${key ? `?quyTrinh=${encodeURIComponent(key)}` : ''}`)
    if (wanted === key) data.value = answer
  } catch (e) {
    if (wanted === key) failed.value = (e as Error).message
  } finally {
    if (wanted === key) loading.value = false
  }
}
const choose = (key: string | number) => { said.value = ''; return load(String(key)) }
onMounted(() => { if (!data.value) load() })
const reloads = inject(RELOAD, null)
if (reloads) watch(reloads, () => load(data.value?.quyTrinh ?? undefined))
const change = (item: Lesson | undefined) => { if (item) data.value = { ...data.value!, items: data.value!.items.map((x) => (x.ma === item.ma ? item : x)) } }

// The cases behind one reason: those this person may open, and how many there are in all.
const cases = ref<{ of: Lesson; found: BaiHocHoSoResponse | null; failed: string } | null>(null)
async function openCases(l: Lesson) {
  cases.value = { of: l, found: null, failed: '' }
  const still = () => cases.value?.of.ma === l.ma
  try {
    const found = await props.callApi<BaiHocHoSoResponse>(`/bai-hoc/ho-so?quyTrinh=${encodeURIComponent(data.value!.quyTrinh!)}&ma=${encodeURIComponent(l.ma)}`)
    if (still()) cases.value!.found = found
  } catch (e) {
    if (still()) cases.value!.failed = (e as Error).message
  }
}
const others = computed(() => { const f = cases.value?.found; return f ? f.total - f.rows.length : 0 })

const fixing = ref<Lesson | null>(null)
async function fixed(text: string) {
  fixing.value = null
  said.value = text
  await nextTick()
  globalThis.document?.getElementById?.('ly-do-xong')?.focus()
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiAlert v-if="failed" tone="error">
      <p>Chưa tải được các lý do: {{ failed }}</p>
      <template #action><UiButton size="sm" :disabled="loading" @click="load(wanted)">Thử lại</UiButton></template>
    </UiAlert>
    <UiAlert v-if="said" tone="good"><p id="ly-do-xong" tabindex="-1" class="focus:outline-none">{{ said }}</p></UiAlert>

    <UiSelect v-if="data && data.processes.length > 1" id="ly-do-quy-trinh" class="w-full sm:w-72" :aria-label="T('quyTrinh')" :model-value="data.quyTrinh ?? ''" :disabled="loading"
      :options="data.processes.map((p) => ({ value: p.key, label: p.name || p.key }))" @update:model-value="choose" />

    <UiPanel v-if="data || !failed" id="ly-do" flush>
      <div v-if="!data || loading" role="status" class="flex flex-col gap-3 p-4.5"><span class="sr-only">Đang tải…</span><div v-for="n in 3" :key="n" class="h-10 rounded-input bg-paper"></div></div>
      <UiEmpty v-else-if="!data.processes.length" :title="`Bạn chưa phụ trách ${t('quyTrinh')} nào.`" />
      <UiEmpty v-else-if="!data.items.length" icon="circle-check" title="Chưa có lý do nào lặp lại." :text="`Một lý do hiện ở đây khi ít nhất 3 ${t('deNghi')} trong 12 tháng bị trả lại vì nó.`" />
      <ul v-else class="divide-y divide-ash">
        <li v-for="(l, i) in data.items" :key="l.ma" class="flex flex-wrap items-start gap-x-6 gap-y-3 px-4.5 py-4">
          <div class="min-w-0 flex-1 basis-60">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1"><h2 class="text-title font-semibold wrap-anywhere">{{ l.text }}</h2><UiBadge v-if="ruleState(l) && (data.quanTri || l.rule)" :tone="ruleState(l)!.tone">{{ ruleState(l)!.text }}</UiBadge></div>
            <p class="mt-1 text-steel wrap-anywhere">{{ countLine(l) }}</p>
            <p class="mt-0.5 text-small text-fog">Gần nhất {{ date(l.last) }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton :id="`xem-ly-do-${i}`" size="sm" @click="openCases(l)">Xem {{ t('hoSo') }}<span class="sr-only"> bị trả vì “{{ l.text }}”</span></UiButton>
            <UiButton v-if="data.quanTri" :id="`sua-ly-do-${i}`" size="sm" :disabled="!!busy" @click="fixing = l">Sửa để không lặp lại<span class="sr-only">: “{{ l.text }}”</span></UiButton>
          </div>
        </li>
      </ul>
    </UiPanel>

    <UiSheet :open="!!cases" :title="cases ? `Bị trả lại vì “${cases.of.text}”` : ''" full @close="cases = null">
      <template v-if="cases">
        <UiAlert v-if="cases.failed" tone="error"><p>Chưa tải được {{ t('hoSo') }}: {{ cases.failed }}</p><template #action><UiButton size="sm" @click="openCases(cases.of)">Thử lại</UiButton></template></UiAlert>
        <p v-else-if="!cases.found" role="status" class="text-fog">Đang tải…</p>
        <template v-else>
          <ul v-if="cases.found.rows.length" class="-mx-5 divide-y divide-ash border-b border-ash">
            <UiRow v-for="c in cases.found.rows" :key="c.id" :title="c.title || T('hoSo')" :href="c.href" :meta="[c.at && `Gửi ${date(c.at)}`, c.state].filter(Boolean).join(' · ')" />
          </ul>
          <p v-if="others > 0" class="text-small text-steel">{{ cases.found.rows.length ? `Còn ${others} ${t('hoSo')} khác` : `Không mở được ${t('hoSo')} nào ở đây: cả ${others} ${t('hoSo')}` }} đã cũ hoặc không thuộc phần bạn được xem.</p>
        </template>
      </template>
    </UiSheet>

    <SuaLyDo v-if="data" :lesson="fixing" :quy-trinh="data.quyTrinh ?? ''" :reasons-table="data.reasonsTable" :username="username" :call-api="callApi" @close="fixing = null" @change="change" @done="fixed" />
  </div>
</template>
