<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The rows of a register as a table, by state, or on a calendar. The filter, the view and the page stand in the address, so Back and a
     bookmark find them again; what is searched does not, as everywhere. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import { controlled, lifecycle, showCell, statusOptions, type Entry, type Sheet } from '../../../../server/registers/model.ts'
import type { FlowField } from '../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../server/workspaces/types.ts'
import { NAVIGATE, ROUTE } from '../../core/run.ts'
import { number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { filterRows, pageOf } from '../../ui/table.ts'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPager from '../../ui/UiPager.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSegment from '../../ui/UiSegment.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiTable from '../../ui/UiTable.vue'
import RecordCalendar from '../workspace/blocks/RecordCalendar.vue'
import { PAGE, type PageContext } from '../workspace/context.ts'
import { stateTone } from './rows.ts'

const props = defineProps<{ sheet: Sheet; dues?: Notice[] }>()
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const query = computed(() => route.value.query)
const put = (change: Record<string, string | number | undefined>) => navigate(route.value.name, route.value.params, { ...query.value, trang: undefined, ...change })
const ALL = 'tat-ca'
const search = ref('')
const state = computed({ get: () => query.value.loc ?? ALL, set: (loc) => put({ loc: loc === ALL ? undefined : loc }) })
const page = computed({ get: () => Number(query.value.trang) || 1, set: (trang) => put({ trang: trang > 1 ? trang : undefined }) })

const shown = computed(() => props.sheet.fields.flatMap((field, i) => (field.hidden ? [] : [{ field, i }])))
const codes = computed(() => new Map(props.sheet.links.map((l) => [l.id, l.code])))
const text = (i: number, v: string | number) => (v === '' ? '' : showCell(props.sheet.fields[i]!, v, props.sheet.teams))
const words = (r: Entry) => [r.code, codes.value.get(r.linked ?? '') ?? '', ...shown.value.map(({ i }) => text(i, r.fields[i]!))]
const matched = computed(() => filterRows(props.sheet.rows, search.value, words))
// The one column whose few values divide the register.
const by = computed(() => shown.value.find(({ field }) => controlled(field)))
const states = computed(() => (!by.value ? [] : by.value.field.type === 'lifecycle' ? Object.values(lifecycle) as string[] : statusOptions))
const count = (s: string) => matched.value.filter((r) => r.fields[by.value!.i] === s).length
const chips = computed(() => [{ id: ALL, label: 'Tất cả', count: matched.value.length }, ...states.value.map((s) => ({ id: s, label: s, count: count(s) }))])
const rows = computed(() => (by.value && state.value !== ALL ? matched.value.filter((r) => r.fields[by.value!.i] === state.value) : matched.value))

const dates = computed(() => shown.value.filter(({ field }) => field.type === 'date'))
const views = computed(() => [{ id: 'bang', label: 'Bảng', icon: 'table' }, ...by.value ? [{ id: 'trang-thai', label: 'Theo trạng thái', icon: 'layout-grid' }] : [], ...dates.value.length ? [{ id: 'lich', label: 'Lịch', icon: 'calendar' }] : []])
const view = computed({ get: () => views.value.find((v) => v.id === query.value.xem)?.id ?? 'bang', set: (xem) => put({ xem: xem === 'bang' ? undefined : xem }) })
const href = (r: { id: string }) => routeOf('registerRow', { id: props.sheet.id, row: r.id }, query.value)

const SIZE = 20
const first = computed(() => shown.value.find(({ field }) => field.type === 'text'))
const columns = computed(() => [{ key: 'code', label: 'Mã', sticky: true, class: 'min-w-24 max-w-40 wrap-anywhere' }, ...props.sheet.parent ? [{ key: 'linked', label: 'Thuộc về', class: 'max-w-40 wrap-anywhere' }] : [],
  ...shown.value.map(({ field, i }) => ({ key: 'c' + i, label: field.name, class: field.type === 'number' ? 'text-right tabular-nums whitespace-nowrap' : field.type === 'text' ? 'min-w-40 max-w-xs wrap-anywhere' : field.type === 'date' ? 'tabular-nums whitespace-nowrap' : 'min-w-36' }))])
const table = computed(() => rows.value.map((r) => ({ id: r.id, code: r.code, linked: codes.value.get(r.linked ?? '') ?? 'Chưa được xem', row: r })))
const list = computed(() => pageOf(rows.value, page.value, SIZE))
const facts = (r: Entry) => shown.value.filter(({ field, i }) => !controlled(field) && i !== first.value?.i && r.fields[i] !== '').slice(0, 2).map(({ field, i }) => `${field.name}: ${text(i, r.fields[i]!)}`).join(' · ')
const main = (r: Entry) => (first.value ? String(r.fields[first.value.i]) : '')

const BOARD = 20
const board = computed(() => states.value.map((s) => ({ name: s, rows: matched.value.filter((r) => r.fields[by.value!.i] === s) })))

// The calendar of the applications, over rows instead of cases.
const wide = ref(true)
let media: MediaQueryList | undefined
const measure = () => { wide.value = media?.matches ?? true }
onMounted(() => { media = globalThis.matchMedia?.('(min-width: 760px)'); measure(); media?.addEventListener('change', measure) })
onBeforeUnmount(() => media?.removeEventListener('change', measure))
provide(PAGE, computed(() => ({ device: wide.value ? 'desktop' : 'phone' }) as PageContext))
const day = computed(() => dates.value.find(({ i }) => String(i) === query.value.ngay) ?? dates.value[0])
// A row that waits for this person says so on its day, as the reminder counts it.
const waits = (r: Entry, i: number) => !!props.dues?.some((n) => n.item === r.id && n.due === r.fields[i])
const calendar = computed(() => {
  const field = { id: 'ngay', name: day.value!.field.name, type: 'date' } as FlowField
  return { fields: [field], found: { rows: rows.value.map((r) => ({ id: r.id, title: [r.code, main(r)].filter(Boolean).join(' · '), startedAt: '', taskId: waits(r, day.value!.i) ? r.id : null, values: { ngay: String(r.fields[day.value!.i]) } })) } as unknown as RecordPage }
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">
    <div class="flex flex-wrap items-center gap-3">
      <label class="focus-frame flex h-10 w-full items-center gap-2 rounded-input border border-field bg-canvas px-3 hover:border-steel sm:w-75">
        <UiIcon name="search" class="text-fog" />
        <input id="register-search" v-model="search" type="search" placeholder="Tìm trong sổ" aria-label="Tìm trong sổ" maxlength="100" class="min-w-0 flex-1 border-0 bg-transparent text-body pointer-coarse:text-title" @input="query.trang && put({})">
      </label>
      <UiSegment v-if="views.length > 1" id="view" v-model="view" label="Cách xem" class="sm:ml-auto" :items="views" />
    </div>
    <UiFilterTabs v-if="by && view !== 'trang-thai'" v-model="state" :label="by.field.name" :items="chips" />
    <p class="sr-only" role="status">{{ number(rows.length) }} dòng</p>

    <UiPanel v-if="!rows.length && view !== 'trang-thai'"><UiEmpty icon="search" title="Không có dòng nào khớp" :text="search ? `Không thấy “${search}”. Thử từ ngắn hơn, có dấu hoặc không dấu đều được.` : 'Chưa có dòng nào ở trạng thái này.'"><template #action><UiButton @click="search = ''; put({ loc: undefined })">Xem tất cả các dòng</UiButton></template></UiEmpty></UiPanel>

    <UiPanel v-else-if="view === 'bang'" flush>
      <UiTable class="max-md:hidden" :columns="columns" :rows="table" :page="page" :page-size="SIZE" @update:page="page = $event">
        <template #cell-code="{ row }"><a :id="'row-link-' + row.id" :href="href(row)" class="font-semibold text-blue-deep hover:underline">{{ row.code }}</a></template>
        <template v-for="{ field, i } in shown" :key="i" #[`cell-c${i}`]="{ row }">
          <UiBadge v-if="controlled(field)" :tone="stateTone(row.row.fields[i]!)">{{ row.row.fields[i] }}</UiBadge>
          <span v-else class="line-clamp-3">{{ text(i, row.row.fields[i]!) || '—' }}</span>
        </template>
      </UiTable>
      <div class="md:hidden">
        <ul class="divide-y divide-ash">
          <UiRow v-for="r in list.rows" :key="r.id" :title="[r.code, main(r)].filter(Boolean).join(' · ')" :meta="facts(r)" :href="href(r)" short>
            <template v-if="by" #status><UiBadge :tone="stateTone(r.fields[by.i]!)">{{ r.fields[by.i] }}</UiBadge></template>
          </UiRow>
        </ul>
        <UiPager v-if="list.pages > 1" :model-value="list.page" :pages="list.pages" :note="`${list.from}–${list.to} trên ${list.total}`" @update:model-value="page = $event" />
      </div>
    </UiPanel>

    <div v-else-if="view === 'trang-thai'" tabindex="0" role="region" :aria-label="`Các dòng theo ${by!.field.name}`" class="flex snap-x items-start gap-3 overflow-x-auto pb-2">
      <section v-for="g in board" :key="g.name" :aria-label="`${g.name}, ${g.rows.length} dòng`" class="w-72 max-w-full shrink-0 grow snap-start rounded-card bg-paper p-3">
        <h2 class="mb-2 flex items-baseline justify-between gap-2 px-1 font-semibold"><span class="min-w-0 wrap-anywhere">{{ g.name }}</span><span class="font-normal text-steel tabular-nums">{{ number(g.rows.length) }}</span></h2>
        <ul v-if="g.rows.length" class="flex flex-col gap-2">
          <li v-for="r in g.rows.slice(0, BOARD)" :key="r.id"><a :href="href(r)" class="flex min-w-0 flex-col gap-0.5 rounded-md border border-ash bg-canvas p-3 wrap-anywhere hover:border-blue"><strong class="font-semibold">{{ [r.code, main(r)].filter(Boolean).join(' · ') }}</strong><span class="text-small text-steel">{{ facts(r) }}</span></a></li>
        </ul>
        <p v-else class="px-1 pb-1 text-small text-steel">Trống</p>
        <UiButton v-if="g.rows.length > BOARD" variant="quiet" class="mt-2 ml-1!" @click="put({ xem: undefined, loc: g.name })">Xem cả {{ number(g.rows.length) }} dòng</UiButton>
      </section>
    </div>

    <UiPanel v-else flush>
      <UiField v-if="dates.length > 1" id="calendar-day" label="Xem theo cột" class="max-w-xs px-4 pt-4"><UiSelect id="calendar-day" :model-value="String(day!.i)" :options="dates.map(({ field, i }) => ({ value: String(i), label: field.name }))" @update:model-value="put({ ngay: String($event) })" /></UiField>
      <RecordCalendar :key="day!.i" :found="calendar.found" :fields="calendar.fields" @open="(row) => navigate('registerRow', { id: sheet.id, row }, query)" />
    </UiPanel>
  </div>
</template>
