<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Bản sao số (spec 10, C4): the knowledge graph as the organization's digital twin. A dagre-laid skeleton, search, a panel
     for the selected node, an as-of date, downloads in open formats, and a list (the only view on a phone). -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { showTarget } from '../../core/target.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD, ROUTE } from '../../core/run.ts'
import { debounce } from '../../core/debounce.ts'
import { date } from '../../core/format.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import GraphView from './GraphView.vue'
import ToChucTaiNgay from '../ekg/ToChucTaiNgay.vue'
import { GROUPS, DEFAULT_GROUPS, MAX_DRAWN, PERMISSION_LINE, FULL_MESSAGE, NOTHING_NEW, addLinks, kindLabel, propLabel, formatPropValue, sourceLabel, linkGroupTitle, nodeInsights, summaryLine, exportName, groupCounts, visibleGraph, compactGraph, kindCounts, type TwinDrawnNode, type TwinEdge, type TwinFoundItem, type TwinKhungResponse, type TwinLink, type TwinNutResponse, type TwinTimResponse } from './ban-sao.ts'

defineProps({ busy: String })
const run = inject(RUN)!

// Vietnam's calendar day, as yyyy-mm-dd.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
// '' = today. ?ngay= opens a past day (the old #/theo-ngay address and links bring it).
const route = inject(ROUTE, null)
const ngay = ref(/^\d{4}-\d{2}-\d{2}$/.test(route?.value.query?.ngay ?? '') && route!.value.query.ngay < today ? route!.value.query.ngay : '')
const skeleton = ref<TwinKhungResponse>({ ngay: null, nodes: [], edges: [], limited: false })
const added = ref<{ nodes: TwinDrawnNode[]; edges: TwinEdge[] }>({ nodes: [], edges: [] })
const loaded = ref(false)
const selected = ref<string | null>(null)
const panel = ref<TwinNutResponse | null>(null)
const notice = ref('')
const showList = ref(false)
const q = ref('')
const found = ref<TwinFoundItem[]>([])
const searched = ref('') // the text of the last search of 2+ characters that answered
let alive = true
let seen = 0
let seenNode = 0
let seenFind = 0
onBeforeUnmount(() => { alive = false; finder.cancel() })

const valid = computed(() => ngay.value === '' || (/^\d{4}-\d{2}-\d{2}$/.test(ngay.value) && ngay.value <= today && ngay.value >= '2000-01-01'))
const asOf = () => (ngay.value ? `ngay=${encodeURIComponent(ngay.value)}` : '')
const shown = computed(() => ({ nodes: [...skeleton.value.nodes, ...added.value.nodes], edges: [...skeleton.value.edges, ...added.value.edges] }))

// The latest request wins: a slower answer for an earlier date is dropped.
function load() {
  if (!valid.value) { seen++; return }
  const mine = ++seen
  run('Đang tải…', async () => {
    try {
      const a = await api<TwinKhungResponse>(`/ban-sao/khung${asOf() && `?${asOf()}`}`)
      if (mine !== seen) return
      skeleton.value = { ngay: a.ngay, nodes: a.nodes, edges: a.edges, limited: a.limited }
      loaded.value = true
    } catch (e) {
      if (alive && mine === seen) throw e
    }
  })
}
const compact = ref(true)
const expanded = ref(new Set<string>())
const offKinds = ref(new Set<string>())
const openGroups = ref(new Set<string>())

function reset() {
  seenNode++
  added.value = { nodes: [], edges: [] }
  expanded.value = new Set()
  offKinds.value = new Set()
  openGroups.value = new Set()
  on.value = new Set(DEFAULT_GROUPS)
  compact.value = true
  selected.value = null
  panel.value = null
  notice.value = ''
}

function expandAllGraph() {
  compact.value = false
  offKinds.value = new Set()
  on.value = new Set(GROUPS.map((g) => g.name))
  expanded.value = new Set(shown.value.nodes.map((n) => n.key))
}

function collapseGraph() {
  reset()
}
// A bulletin item opens here with ?nut=<node key>: its card opens with the skeleton.
const linked = route?.value.query?.nut
let landed = false
onMounted(() => { load(); if (linked) open(linked) })
watch(ngay, () => { reset(); load() })
watch(inject(RELOAD)!, load)

function open(key: string) {
  if (selected.value === key && expanded.value.has(key)) {
    const next = new Set(expanded.value)
    next.delete(key)
    expanded.value = next
    return
  }
  selected.value = key
  openGroups.value = new Set()
  expanded.value = new Set([...expanded.value, key])
  notice.value = ''
  const mine = ++seenNode
  run('Đang tải…', async () => {
    try {
      const a = await api<TwinNutResponse>(`/ban-sao/nut?key=${encodeURIComponent(key)}${asOf() && `&${asOf()}`}`)
      if (mine !== seenNode) return
      panel.value = a
      if (key === linked && !landed) { landed = true; await nextTick(); showTarget('ban-sao-chi-tiet') }
      const hasLocalLinks = shown.value.edges.some((e) => e.src === key || e.dst === key)
      if (!hasLocalLinks && a.links?.length) {
        const r = addLinks(shown.value, a.node.key, a.links.slice(0, 10))
        if (!r.refused) {
          const have = new Set(skeleton.value.nodes.map((n) => n.key))
          added.value = { nodes: r.nodes.filter((n) => !have.has(n.key)), edges: r.edges.slice(skeleton.value.edges.length) }
        }
      }
    } catch (e) {
      if (alive && mine === seenNode) { panel.value = null; throw e }
    }
  })
}

const finder = debounce(() => {
  const text = q.value.trim()
  const mine = ++seenFind
  if (text.length < 2) { found.value = []; searched.value = ''; return }
  run('Đang tìm…', async () => {
    try {
      const a = await api<TwinTimResponse>(`/ban-sao/tim?q=${encodeURIComponent(text)}`)
      if (mine === seenFind) { found.value = a.items; searched.value = text }
    } catch (e) {
      if (alive && mine === seenFind) throw e
    }
  })
}, 300)

// A search result outside the drawing is drawn first, so the user sees what the panel is about.
function pickFound(item: TwinFoundItem) {
  if (!shown.value.nodes.some((n) => n.key === item.key)) {
    if (shown.value.nodes.length >= MAX_DRAWN) { notice.value = FULL_MESSAGE; return }
    added.value = { nodes: [...added.value.nodes, { ...item, an: 0 }], edges: added.value.edges }
  }
  found.value = []
  searched.value = ''
  q.value = ''
  open(item.key)
}

function addRelated() {
  const p = panel.value!
  const r = addLinks(shown.value, p.node.key, p.links)
  if (r.refused) { notice.value = FULL_MESSAGE; return }
  if (r.nodes.length === shown.value.nodes.length && r.edges.length === shown.value.edges.length) { notice.value = NOTHING_NEW; return }
  notice.value = ''
  const have = new Set(skeleton.value.nodes.map((n) => n.key))
  added.value = { nodes: r.nodes.filter((n) => !have.has(n.key)), edges: r.edges.slice(skeleton.value.edges.length) }
}

function download(dang: string) {
  run('Đang chuẩn bị tệp…', async () => {
    const file = await api<Blob>(`/ban-sao/xuat?dang=${dang}${asOf() && `&${asOf()}`}`, { raw: true })
    const url = URL.createObjectURL(file)
    const a = Object.assign(document.createElement('a'), { href: url, download: exportName(dang, ngay.value, today) })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  })
}

const columns = [
  { key: 'label', label: 'Tên', primary: true },
  { key: 'kind', label: 'Loại', class: 'min-w-40' },
  { key: 'an', label: 'Còn ẩn', class: 'w-24' },
]
const rows = computed(() => shown.value.nodes.map((n) => ({ ...n, kindText: kindLabel(n.kind) })))
const grouped = computed(() => {
  const by = new Map<string, TwinLink[]>()
  for (const l of panel.value?.links ?? []) {
    const label = linkGroupTitle(l.canh, l.huong)
    by.set(label, [...(by.get(label) ?? []), l])
  }
  return [...by]
})
const insights = computed(() => nodeInsights(panel.value, shown.value))
function toggleGroup(name: string) {
  const next = new Set(openGroups.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  openGroups.value = next
}
const summary = computed(() => summaryLine(shown.value.nodes.length, shown.value.edges.length, skeleton.value.limited))
const hasAdded = computed(() => added.value.nodes.length > 0 || expanded.value.size > 0 || offKinds.value.size > 0 || !compact.value)
// The group filter: what the drawing shows. What the user opened (added nodes, the selected one) stays drawn whatever its group.
const on = ref(new Set(DEFAULT_GROUPS))
function toggle(name: string) {
  const next = new Set(on.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  on.value = next
}
function toggleKind(kind: string) {
  const next = new Set(offKinds.value)
  if (next.has(kind)) next.delete(kind)
  else next.add(kind)
  offKinds.value = next
}
const pinned = computed(() => new Set([...added.value.nodes.map((n) => n.key), ...(selected.value ? [selected.value] : [])]))
const groupFiltered = computed(() => visibleGraph(shown.value, on.value, pinned.value))
const kinds = computed(() => kindCounts(groupFiltered.value.nodes))
const kindFiltered = computed(() => {
  if (!offKinds.value.size) return groupFiltered.value
  const keep = groupFiltered.value.nodes.filter((n) => !offKinds.value.has(n.kind) || pinned.value.has(n.key))
  const keys = new Set(keep.map((n) => n.key))
  return { nodes: keep, edges: groupFiltered.value.edges.filter((e) => keys.has(e.src) && keys.has(e.dst)) }
})
const drawn = computed(() => (compact.value ? compactGraph(kindFiltered.value, expanded.value, pinned.value) : kindFiltered.value))
const counts = computed(() => groupCounts(shown.value.nodes))
// Closing the card gives the drawing the whole width again; an answer still on its way for it is dropped.
function closePanel() { seenNode++; selected.value = null; panel.value = null }
// The drawing fills the screen below the toolbar at 1440×900 (hidden on a phone, where the list shows).
const GRAPH_HEIGHT = 'height: max(440px, calc(100vh - 29rem))'
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel>
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex w-full flex-col gap-1.5 text-small font-medium sm:w-72">
          Tìm một mục
          <input v-model="q" type="search" :class="input" placeholder="Ví dụ: marketing" @input="finder.schedule()" />
        </label>
        <label class="flex flex-col gap-1.5 text-small font-medium">
          Xem tại ngày
          <input :value="ngay || today" type="date" :max="today" min="2000-01-01" :class="input" @change="ngay = ($event.target as HTMLInputElement).value === today ? '' : ($event.target as HTMLInputElement).value" />
        </label>
        <UiButton class="hidden md:inline-flex" @click="showList = !showList">{{ showList ? 'Xem dạng hình' : 'Xem dạng danh sách' }}</UiButton>
        <UiButton class="hidden md:inline-flex" :disabled="!compact && on.size === GROUPS.length" @click="expandAllGraph">Thấy tổng quan</UiButton>
        <UiButton class="hidden md:inline-flex" :disabled="compact && !hasAdded && !selected" @click="collapseGraph">Thu gọn đồ thị</UiButton>
        <UiButton :disabled="!ngay" @click="ngay = ''">Hôm nay</UiButton>
        <UiButton :disabled="!hasAdded && !selected" @click="reset">Thu gọn</UiButton>
        <UiButton :disabled="!valid || !!busy" @click="download('jsonld')">Tải JSON-LD</UiButton>
        <UiButton :disabled="!valid || !!busy" @click="download('ngsi')">Tải NGSI-LD</UiButton>
        <a :href="`#/xem-tep?xuat=jsonld${ngay ? `&ngay=${ngay}` : ''}`" class="text-small text-blue hover:underline">Xem trước tệp xuất</a>
        <a href="#/trinh-dien" class="text-small text-blue hover:underline">Mở màn hình trình chiếu</a>
      </div>
      <div role="status" aria-live="polite" class="mt-3">
        <p v-if="searched" class="text-small text-fog">{{ found.length ? `${found.length} kết quả cho “${searched}”` : `Không tìm thấy mục nào cho “${searched}”` }}</p>
        <p v-if="loaded" class="text-small text-fog">{{ summary }}<template v-if="skeleton.ngay"> Tại ngày {{ date(skeleton.ngay + 'T12:00:00+07:00') }}.</template></p>
      </div>
      <ul v-if="found.length" class="mt-3 flex flex-col gap-1" aria-label="Kết quả tìm">
        <li v-for="f in found" :key="f.key">
          <UiButton variant="link" @click="pickFound(f)"><b class="font-medium">{{ f.label }}</b> · {{ kindLabel(f.kind) }}</UiButton>
        </li>
      </ul>
      <UiAlert v-if="!valid" tone="error" class="mt-3">Ngày không hợp lệ</UiAlert>
      <UiAlert v-if="notice" :tone="notice === NOTHING_NEW ? 'info' : 'error'" class="mt-3">{{ notice }}</UiAlert>
      <p class="mt-3 text-small text-fog">{{ PERMISSION_LINE }}</p>
    </UiPanel>

    <div class="grid gap-4" :class="panel ? 'lg:grid-cols-3' : ''">
      <UiPanel flush :class="panel ? 'lg:col-span-2' : ''">
        <div v-if="kinds.length" class="flex flex-wrap items-center justify-between gap-2 border-b border-ash px-4.5 py-2.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="mr-1 text-micro font-medium text-fog">Loại thực thể:</span>
            <button v-for="k in kinds" :key="k.kind" type="button"
              class="flex items-center gap-1.5 rounded-full border border-ash px-2.5 py-0.5 text-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              :class="offKinds.has(k.kind) ? 'text-fog opacity-50' : 'bg-paper-soft text-charcoal'" @click="toggleKind(k.kind)">
              <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><circle cx="4" cy="4" r="3.5" :class="offKinds.has(k.kind) ? 'fill-silver' : k.group.bar" /></svg>
              {{ k.label }} ({{ k.count }})
            </button>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton size="sm" :disabled="!compact && on.size === GROUPS.length" @click="expandAllGraph">Thấy tổng quan</UiButton>
            <UiButton size="sm" :disabled="compact && !hasAdded && !selected" @click="collapseGraph">Thu gọn đồ thị</UiButton>
          </div>
        </div>
        <div :class="showList ? 'hidden' : 'hidden md:block'" :style="GRAPH_HEIGHT">
          <GraphView :nodes="drawn.nodes" :edges="drawn.edges" :selected="selected" @select="open" />
        </div>
        <div :class="showList ? '' : 'md:hidden'">
          <UiTable :columns="columns" :rows="rows" row-key="key" :page-size="20" :empty="loaded ? 'Chưa có mục nào.' : 'Đang tải…'">
            <template #cell-label="{ row }"><UiButton variant="link" @click="open(row.key)">{{ row.label }}</UiButton></template>
            <template #cell-kind="{ row }">{{ row.kindText }}</template>
            <template #cell-an="{ row }">{{ row.an > 0 ? `+${row.an}` : '0' }}</template>
          </UiTable>
        </div>
        <div class="flex flex-wrap gap-2 border-t border-ash px-4.5 py-3" role="group" aria-label="Lọc theo nhóm">
          <button v-for="g in counts" :key="g.name" type="button" :aria-pressed="on.has(g.name)"
            class="flex items-center gap-1.5 rounded-full border border-ash px-3 py-1 text-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            :class="on.has(g.name) ? 'text-charcoal' : 'text-fog'" @click="toggle(g.name)">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" stroke-width="1.5" :class="on.has(g.name) ? g.classes : 'fill-canvas stroke-smoke'" /></svg>
            {{ g.name }} {{ g.count }}
          </button>
        </div>
      </UiPanel>

      <UiPanel v-if="panel" id="ban-sao-chi-tiet" :title="panel.node.label">
        <template #actions><UiButton variant="link" aria-label="Đóng chi tiết" @click="closePanel"><span aria-hidden="true">✕</span> Đóng</UiButton></template>
        <div class="flex flex-wrap items-center gap-2">
          <UiBadge>{{ kindLabel(panel.node.kind) }}</UiBadge>
          <span v-if="panel.node.props?.position" class="rounded-full border border-ash bg-paper-soft px-2.5 py-0.5 text-micro font-medium text-charcoal">{{ panel.node.props.position }}</span>
        </div>

        <div v-if="insights.kpis.length" class="mt-3 grid grid-cols-2 gap-2">
          <div v-for="k in insights.kpis" :key="k.label" class="rounded-card border border-ash bg-paper-soft px-3 py-2">
            <p class="text-micro text-fog">{{ k.label }}</p>
            <p class="mt-0.5 text-heading font-semibold text-charcoal">{{ k.value }}</p>
            <p v-if="k.sub" class="mt-0.5 text-micro text-fog">{{ k.sub }}</p>
          </div>
        </div>

        <div v-if="insights.highlights.length" class="mt-3 flex flex-col gap-2">
          <div v-for="h in insights.highlights" :key="h.title"
            class="rounded-card border px-3 py-2 text-small"
            :class="h.tone === 'warn' ? 'border-amber bg-amber-tint text-charcoal' : 'border-ash bg-paper-soft text-charcoal'">
            <div class="flex items-center justify-between gap-2">
              <span class="text-micro font-semibold" :class="h.tone === 'warn' ? 'text-amber' : 'text-fog'">{{ h.title }}</span>
              <UiButton v-if="h.targetKey" variant="link" class="text-micro" @click="open(h.targetKey)">Mở mục này →</UiButton>
            </div>
            <p class="mt-0.5 text-small">{{ h.text }}</p>
          </div>
        </div>

        <dl v-if="Object.keys(panel.node.props).length" class="mt-3 flex flex-col gap-1.5 border-t border-ash pt-3 text-small">
          <div v-for="(v, name) in panel.node.props" :key="name" class="flex justify-between gap-3">
            <dt class="shrink-0 text-fog">{{ propLabel(name) }}</dt>
            <dd class="min-w-0 text-right font-medium text-charcoal wrap-anywhere">{{ formatPropValue(name, v, shown.nodes) }}</dd>
          </div>
        </dl>
        <div class="mt-2.5 flex flex-col gap-0.5 text-micro text-fog">
          <p><span class="font-medium text-charcoal">{{ sourceLabel(panel.node.nguon) }}</span> · Nguồn: {{ panel.node.nguon.kind }}<template v-if="panel.node.nguon.ref"> · {{ panel.node.nguon.ref }}</template></p>
          <p v-if="panel.node.tu">Có từ: {{ date(panel.node.tu) }}</p>
        </div>

        <section v-for="[name, links] in grouped" :key="name" class="mt-3.5 border-t border-ash pt-3">
          <div class="mb-1.5 flex items-center justify-between gap-2">
            <h4 class="text-small font-semibold text-charcoal">{{ name }}</h4>
            <span class="rounded-full bg-paper px-2 py-0.5 text-micro font-medium text-fog">{{ links.length }}</span>
          </div>
          <ul class="flex flex-col gap-1.5">
            <li v-for="l in (openGroups.has(name) ? links : links.slice(0, 6))" :key="`${l.key}|${l.canh}|${l.huong}`"
              class="flex items-baseline justify-between gap-2 rounded-input bg-paper-soft px-2.5 py-1.5 text-small">
              <UiButton variant="link" class="text-left font-medium" @click="open(l.key)">{{ l.label }}</UiButton>
              <span class="shrink-0 text-micro text-fog">{{ kindLabel(l.kind) }}</span>
            </li>
          </ul>
          <UiButton v-if="links.length > 6" variant="link" class="mt-1.5 text-micro" @click="toggleGroup(name)">
            {{ openGroups.has(name) ? 'Thu gọn danh sách' : `Xem thêm ${links.length - 6} mục nữa` }}
          </UiButton>
        </section>
        <p v-if="panel.limited" class="mt-2 text-micro text-fog">+ Còn {{ panel.total - panel.links.length }} liên kết lịch sử khác ngoài 60 mục gần nhất.</p>
        <UiButton v-if="panel.links.length" class="mt-3 w-full justify-center" @click="addRelated">Thêm các mục liên quan vào hình</UiButton>
      </UiPanel>
    </div>

    <!-- A past day: the units, heads and money of that day beside today (was the Theo ngày tab). -->
    <ToChucTaiNgay v-if="ngay && valid" :ngay="ngay" />
  </div>
</template>
