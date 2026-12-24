<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tra cứu tổ chức: find a unit, a person, a vendor or a budget and open its page (MucToChuc.vue); without a search, the units and their
     money. ?ngay= shows a past day beside today, ?q= keeps the search for whoever comes back. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../../core/api.ts'
import { debounce } from '../../core/debounce.ts'
import { date, money } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { NAVIGATE, RELOAD, ROUTE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import { dateError } from '../../ui/date.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import ToChucTaiNgay from '../ekg/ToChucTaiNgay.vue'
import type { TheoNgayData } from '../ekg/hop-den.ts'
import { exportName, kindLabel, type TwinFoundItem, type TwinTimResponse } from './ban-sao.ts'

const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const FIRST = '2000-01-01'
const real = (d: string) => !!d && d !== today && !dateError(d, { min: FIRST, max: today })
const query = computed(() => (route.value.name === 'banSao' ? route.value.query : {}))
const ngay = computed(() => (real(query.value.ngay ?? '') ? query.value.ngay! : '')) // '' = today
const asked = computed(() => (query.value.q ?? '').trim())
const show = (q: string, day: string) => location.replace(routeOf('banSao', {}, { ...(q && { q }), ...(day && { ngay: day }) }))

// A box that holds no such day says so itself, and the page stays at the day it names.
const pickDay = (day: string) => { if (!dateError(day, { min: FIRST, max: today })) show(typed.value.trim(), real(day) ? day : '') }

const typed = ref(asked.value)
const typing = debounce(() => show(typed.value.trim(), ngay.value), 300)
onBeforeUnmount(typing.cancel)
const found = ref<TwinFoundItem[] | null>(null)
const units = ref<TheoNgayData | null>(null)
const failed = ref('')
let turn = 0
async function load() {
  const mine = ++turn
  failed.value = ''
  try {
    if (asked.value.length > 1) {
      const answer = await api<TwinTimResponse>(`/ban-sao/tim?q=${encodeURIComponent(asked.value)}`)
      if (mine === turn) found.value = answer.items
    } else {
      found.value = null
      if (ngay.value) return
      const answer = await api<TheoNgayData>(`/theo-ngay?ngay=${today}`)
      if (mine === turn) units.value = answer
    }
  } catch (e) { if (mine === turn) { failed.value = (e as Error).message; found.value = null } }
}
watch([asked, ngay], ([q]) => { if (q !== typed.value.trim()) typed.value = q; load() }, { immediate: true })
const reload = inject(RELOAD, undefined)
if (reload) watch(reload, load)

const card = (key: string) => routeOf('mucToChuc', { key }, ngay.value ? { ngay: ngay.value } : {})
type Unit = NonNullable<TheoNgayData['homNay']['don_vi']>[number]
const rows = computed(() => units.value?.homNay.don_vi ?? [])
const about = (u: Unit) => [u.head_label ? `Đứng đầu: ${u.head_label}` : 'Chưa có người đứng đầu', u.han_muc != null && `đã duyệt ${money(Number(u.da_duyet ?? 0))} trong hạn mức ${money(Number(u.han_muc))}`].filter(Boolean).join(' · ')

const MENU = [{ id: 'jsonld', label: 'Tải dữ liệu JSON-LD' }, { id: 'ngsi', label: 'Tải dữ liệu NGSI-LD' }, { id: 'xem', label: 'Xem tệp đã xuất' }, { id: 'chieu', label: 'Màn hình trình chiếu' }]
const saving = ref(false)
async function choose(id: string) {
  if (id === 'xem') return navigate('xemTep')
  if (id === 'chieu') return navigate('trinhDien')
  saving.value = true
  try {
    const url = URL.createObjectURL(await api<Blob>(`/ban-sao/xuat?dang=${id}${ngay.value && `&ngay=${ngay.value}`}`, { raw: true }))
    Object.assign(document.createElement('a'), { href: url, download: exportName(id, ngay.value, today) }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch (e) { toast({ title: (e as Error).message, tone: 'bad' }) } finally { saving.value = false }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <form class="flex flex-wrap items-start gap-3" role="search" @submit.prevent="typing.cancel(); show(typed.trim(), ngay)">
      <UiField id="tim-to-chuc" label="Tìm trong tổ chức" class="flex-1 basis-64">
        <input id="tim-to-chuc" v-model="typed" type="search" :class="input" maxlength="100" :placeholder="`Tên ${t('donVi')}, người, nhà cung cấp, ngân sách`" @input="typing.schedule()">
      </UiField>
      <UiField id="xem-ngay" label="Xem tại ngày" class="max-sm:flex-1 max-sm:basis-40 sm:w-48">
        <UiDate id="xem-ngay" :model-value="ngay || today" :max="today" :min="FIRST" @change="pickDay" />
      </UiField>
      <!-- Beside the boxes, below the height of their labels: a message under a box moves nothing. -->
      <div class="pt-6.5"><UiMenu id="khac" label="Xuất dữ liệu và màn hình khác" :items="MENU" :disabled="saving" @pick="choose" /></div>
    </form>
    <UiAlert v-if="ngay" tone="wait">Đang xem tổ chức như ngày {{ date(ngay + 'T12:00:00+07:00') }}.<template #action><UiButton id="ve-hom-nay" size="sm" @click="show(typed.trim(), '')">Về hôm nay</UiButton></template></UiAlert>
    <UiAlert v-if="failed" tone="error">{{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>

    <template v-if="asked.length > 1">
      <p v-if="!found && !failed" role="status" class="text-steel">Đang tìm…</p>
      <UiPanel v-else-if="found" id="ket-qua" flush :title="found.length ? `${found.length} kết quả cho “${asked}”` : undefined">
        <UiEmpty v-if="!found.length" icon="search" :title="`Không tìm thấy “${asked}”`" text="Thử một phần của tên. Bạn chỉ tìm được những gì mình được xem." />
        <ul v-else class="divide-y divide-ash"><UiRow v-for="f in found" :key="f.key" :title="f.label" :href="card(f.key)" :meta="kindLabel(f.kind)" /></ul>
      </UiPanel>
    </template>
    <ToChucTaiNgay v-else-if="ngay" :ngay="ngay" />
    <template v-else-if="!failed">
      <p v-if="!units" role="status" class="text-steel">Đang tải…</p>
      <UiPanel v-else id="cac-don-vi" flush :title="`Các ${t('donVi')}`">
        <UiEmpty v-if="!rows.length" icon="building-2" :title="`Chưa có ${t('donVi')} nào`" :text="`${T('donVi')} được thêm ở phần Cơ cấu tổ chức.`" />
        <ul v-else class="divide-y divide-ash"><UiRow v-for="u in rows" :key="u.unit" :title="u.label" :href="card(`Unit:${u.unit}`)" :meta="about(u)" /></ul>
      </UiPanel>
    </template>
  </div>
</template>
