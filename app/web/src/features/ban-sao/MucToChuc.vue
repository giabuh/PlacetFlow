<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The page of one thing of the organization, at an address of its own: a few facts, what belongs to it, and a small drawing of the same.
     Codes and where the data comes from are folded away. -->
<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { date } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { NAVIGATE, RELOAD, ROUTE } from '../../core/run.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import type { TheoNgayData } from '../ekg/hop-den.ts'
import { aroundOf, factsOf, groupsOf, kindLabel, propLabel, propValue, sourceLabel, type Figures, type TwinNutResponse } from './ban-sao.ts'
import QuanHe from './QuanHe.vue'

const props = defineProps<{ id: string }>()
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
const ngay = computed(() => { const d = route.value.query.ngay ?? ''; return /^\d{4}-\d{2}-\d{2}$/.test(d) && d < today ? d : '' })
const kept = computed(() => (ngay.value ? { ngay: ngay.value } : {}))
const back = computed(() => ({ label: 'Tra cứu tổ chức', href: routeOf('banSao', {}, kept.value) }))

const item = ref<TwinNutResponse | null>(null)
const figures = ref<Figures | null>(null)
const failed = ref('')
const gone = ref(false)
let turn = 0
async function load() {
  const mine = ++turn
  failed.value = ''
  gone.value = false
  try {
    const found = await api<TwinNutResponse>(`/ban-sao/nut?key=${encodeURIComponent(props.id)}${ngay.value && `&ngay=${ngay.value}`}`)
    if (mine !== turn) return
    item.value = found
    // The money of a unit is not on the thing itself. A page without it is still a page.
    const [kind, unit, year] = props.id.split(':')
    if (kind !== 'Unit' && kind !== 'Budget') return
    const all = await api<TheoNgayData>(`/theo-ngay?ngay=${ngay.value || today}`).catch(() => null)
    const row = (ngay.value ? all?.ngay : all?.homNay)?.don_vi?.find((u) => u.unit === unit), nam = (ngay.value || today).slice(0, 4)
    if (mine === turn && row && (kind === 'Unit' || year === nam)) figures.value = { ...row, nam: Number(nam) } as Figures
  } catch (e) {
    if (mine !== turn) return
    gone.value = [400, 404].includes((e as ApiError).status)
    failed.value = (e as Error).message
  }
}
onMounted(load)
watch(ngay, load)
const reload = inject(RELOAD, undefined)
if (reload) watch(reload, load)

const facts = computed(() => (item.value ? factsOf(item.value.node, figures.value) : []))
const groups = computed(() => groupsOf(item.value?.links ?? []))
const around = computed(() => aroundOf(item.value?.links ?? []))
const technical = computed(() => Object.entries(item.value?.node.props ?? {}))
const FEW = 6
const opened = ref<string[]>([])
const card = (key: string) => routeOf('mucToChuc', { key }, kept.value)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="item?.node.label ?? 'Tra cứu tổ chức'" :description="item ? kindLabel(item.node.kind) : undefined" :back="back" />
    <UiAlert v-if="ngay && item" tone="wait">Đang xem như ngày {{ date(ngay + 'T12:00:00+07:00') }}.<template #action><UiButton size="sm" :href="routeOf('mucToChuc', { key: id })">Về hôm nay</UiButton></template></UiAlert>
    <UiPanel v-if="gone"><UiEmpty icon="search" title="Không tìm thấy mục này" :text="ngay ? 'Có thể ngày đó chưa có mục này, hoặc bạn không được xem.' : 'Mục này không còn, hoặc bạn không được xem.'"><template #action><UiButton :href="back.href">Tìm mục khác</UiButton></template></UiEmpty></UiPanel>
    <UiAlert v-else-if="failed" tone="error">{{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!item" role="status" class="text-steel">Đang tải…</p>

    <template v-if="item && !gone">
      <dl v-if="facts.length" id="so-lieu" class="grid gap-x-6 gap-y-4 rounded-card border border-ash bg-canvas p-4.5 sm:grid-cols-2 lg:grid-cols-4">
        <div v-for="f in facts" :key="f.label" class="min-w-0"><dt class="text-small text-fog">{{ f.label }}</dt><dd class="mt-0.5 text-title font-bold wrap-anywhere">{{ f.value }}</dd></div>
      </dl>
      <UiPanel title="Liên quan">
        <p v-if="!groups.length" class="text-fog">Chưa có mục nào liên quan mà bạn được xem.</p>
        <div v-else class="grid gap-x-8 gap-y-5 md:grid-cols-2">
          <section v-for="g in groups" :key="g.name" class="min-w-0">
            <h3 class="font-semibold">{{ g.name }} <span class="font-normal text-fog">({{ g.links.length }})</span></h3>
            <ul class="mt-1 flex flex-col">
              <li v-for="l in opened.includes(g.name) ? g.links : g.links.slice(0, FEW)" :key="l.key"><a :href="card(l.key)" class="block py-1.5 text-blue wrap-anywhere hover:underline">{{ l.label }}</a></li>
            </ul>
            <UiButton v-if="g.links.length > FEW && !opened.includes(g.name)" variant="quiet" @click="opened = [...opened, g.name]">Xem thêm {{ g.links.length - FEW }}</UiButton>
          </section>
        </div>
        <p v-if="item.limited" class="mt-4 text-small text-fog">Còn {{ item.total - item.links.length }} mục cũ hơn không hiện ở đây.</p>
      </UiPanel>
      <UiDisclosure v-if="around.length" id="so-do" framed summary="Xem dạng sơ đồ" class="max-md:hidden"><QuanHe :centre="item.node" :around="around" :more="Math.max(0, item.total - around.length)" @open="(key) => navigate('mucToChuc', { key }, kept)" /></UiDisclosure>
      <UiDisclosure id="ky-thuat" framed summary="Chi tiết kỹ thuật">
        <dl class="grid gap-x-6 gap-y-2 text-small sm:grid-cols-2">
          <div v-for="[name, v] in technical" :key="name"><dt class="text-fog">{{ propLabel(name) }}</dt><dd class="wrap-anywhere">{{ propValue(name, v) }}</dd></div>
          <div><dt class="text-fog">Lấy từ</dt><dd class="wrap-anywhere">{{ sourceLabel(item.node.nguon) }}<template v-if="item.node.nguon.ref"> ({{ item.node.nguon.ref }})</template></dd></div>
          <div v-if="item.node.tu"><dt class="text-fog">Ghi nhận từ</dt><dd>{{ date(item.node.tu) }}</dd></div>
          <div><dt class="text-fog">Mã trong hệ thống</dt><dd class="font-mono wrap-anywhere">{{ item.node.key }}</dd></div>
        </dl>
      </UiDisclosure>
    </template>
  </div>
</template>
