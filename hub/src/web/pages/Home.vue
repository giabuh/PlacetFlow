<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../lib/api.ts'
import type { ItemSummary, Tag } from '../../worker/types.ts'

const route = useRoute(), router = useRouter()
const q = ref(String(route.query.q ?? ''))
const kind = ref<string>(['plugin', 'pack'].includes(route.query.kind as string) ? route.query.kind as string : '')
const tag = ref(String(route.query.tag ?? ''))
const tags = ref<Tag[]>([])
const items = ref<ItemSummary[]>([])
const counts = ref<{ all: number; plugin: number; pack: number } | null>(null) // { all, plugin, pack } from unfiltered catalog
const state = ref('loading') // loading | ok | error
const error = ref('')
const searchEl = ref<HTMLInputElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined, seq = 0

function setCounts(rows: ItemSummary[]) {
  let plugin = 0, pack = 0
  for (const r of rows) {
    if (r.kind === 'plugin') plugin++
    else if (r.kind === 'pack') pack++
  }
  counts.value = { all: rows.length, plugin, pack }
}

async function load() {
  const my = ++seq
  state.value = 'loading'
  const p = new URLSearchParams()
  if (q.value.trim()) p.set('q', q.value.trim())
  if (kind.value) p.set('kind', kind.value)
  if (tag.value) p.set('tag', tag.value)
  try {
    const rows = await api.get<ItemSummary[]>('/api/items' + (p.size ? '?' + p : ''))
    if (my !== seq) return // a newer search already started
    items.value = rows
    if (!p.size) setCounts(rows)
    state.value = 'ok'
  } catch (e) {
    if (my !== seq) return
    error.value = (e as Error).message; state.value = 'error'
  }
}

function sync() {
  router.replace({
    query: {
      ...(q.value.trim() && { q: q.value.trim() }),
      ...(kind.value && { kind: kind.value }),
      ...(tag.value && { tag: tag.value }),
    },
  })
}
function onInput() { clearTimeout(timer); timer = setTimeout(() => { sync(); load() }, 220) }
function pick(setter: () => void) { setter(); clearTimeout(timer); sync(); load() }
function clearSearch() { pick(() => { q.value = '' }); searchEl.value?.focus() }
function resetAll() { pick(() => { q.value = ''; kind.value = ''; tag.value = '' }) }

function onKeydown(e: KeyboardEvent) {
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName as string)) {
    e.preventDefault()
    searchEl.value?.focus()
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  load()
  if (q.value.trim() || kind.value || tag.value) {
    api.get<ItemSummary[]>('/api/items').then(setCounts).catch(() => {})
  }
  try { tags.value = await api.get<Tag[]>('/api/tags') } catch { tags.value = [] }
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  window.removeEventListener('keydown', onKeydown)
})

const hasFilters = computed(() => Boolean(q.value.trim() || kind.value || tag.value))
const KINDS: readonly (readonly [string, string, 'all' | 'plugin' | 'pack'])[] = [
  ['', 'Tất cả', 'all'],
  ['plugin', 'Plugin', 'plugin'],
  ['pack', 'Gói quy trình', 'pack'],
]
const to = (it: ItemSummary) => (it.kind === 'plugin' ? '/plugin/' : '/goi/') + encodeURIComponent(it.slug)
const tagLabel = (id: string) => tags.value.find((t) => t.id === id)?.label ?? id
</script>

<template>
  <div>
    <!-- Architectural light discovery hero -->
    <section class="hub-hero relative overflow-hidden rounded-lg border border-ash bg-canvas p-5 shadow-subtle sm:px-7 sm:py-6">
      <div class="hub-hero-grid pointer-events-none absolute inset-0" aria-hidden="true"></div>

      <div class="relative z-10 grid grid-cols-1 items-end gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <div class="mb-3 inline-flex items-center gap-1.5 rounded-pill border border-[#bfdbfe] bg-blue-tint px-2.5 py-1 text-micro font-semibold text-blue-deep">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Kiểm duyệt &amp; ký số Ed25519 · Mã nguồn mở Apache-2.0</span>
          </div>
          <h1 class="m-0 font-display text-heading font-extrabold tracking-page text-ink sm:text-[28px] sm:leading-[1.2]">Plugin và gói quy trình cho PlacetFlow</h1>
          <p class="mb-0 mt-2 max-w-2xl text-body text-steel">
            Cộng đồng xây dựng và chia sẻ. Doanh nghiệp tìm, xem trước sơ đồ BPMN/DMN và tải về cài đặt ngoại tuyến. Mọi mục đều được kiểm duyệt và ký số trước khi lên danh mục.
          </p>
        </div>

        <div v-if="counts" class="flex w-fit items-center gap-5 rounded-md border border-ash bg-paper-soft px-4 py-3" aria-label="Thống kê kho">
          <div class="flex flex-col">
            <span class="font-display text-heading font-extrabold tracking-stat text-ink tabular-nums">{{ counts.plugin }}</span>
            <span class="text-micro text-fog whitespace-nowrap">Plugin ngoại tuyến</span>
          </div>
          <span class="h-7 w-px bg-ash" aria-hidden="true"></span>
          <div class="flex flex-col">
            <span class="font-display text-heading font-extrabold tracking-stat text-ink tabular-nums">{{ counts.pack }}</span>
            <span class="text-micro text-fog whitespace-nowrap">Gói quy trình</span>
          </div>
          <span class="h-7 w-px bg-ash" aria-hidden="true"></span>
          <div class="flex flex-col">
            <span class="font-display text-heading font-extrabold tracking-stat text-ink tabular-nums">100%</span>
            <span class="text-micro text-fog whitespace-nowrap">Đã ký số</span>
          </div>
        </div>
      </div>

      <!-- Command-bar search -->
      <div class="relative z-10 mt-5 max-w-[680px]">
        <div class="group flex h-12 items-center gap-2.5 rounded-md border border-smoke bg-canvas pl-4 pr-3 shadow-[0_2px_6px_rgba(15,23,42,0.05),0_10px_24px_-10px_rgba(15,23,42,0.09)] transition hover:border-smoke-hover focus-within:border-blue focus-within:shadow-focus">
          <span class="flex shrink-0 text-fog transition group-focus-within:text-blue" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="7.5" />
              <path d="m20 20-3.8-3.8" />
            </svg>
          </span>
          <label for="tim" class="sr-only">Tìm plugin hoặc gói quy trình</label>
          <input
            id="tim"
            ref="searchEl"
            v-model="q"
            type="text"
            autocomplete="off"
            placeholder="Tìm: hoá đơn, tạm ứng, khấu hao, kiểm tra email, nghỉ phép…"
            class="min-w-0 flex-1 border-0 bg-transparent text-body text-ink placeholder:text-silver focus:outline-none focus-visible:shadow-none"
            @input="onInput"
            @keydown.escape="q ? clearSearch() : searchEl?.blur()"
          />
          <button
            v-if="q"
            type="button"
            aria-label="Xoá từ khoá tìm kiếm"
            title="Xoá từ khoá"
            class="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] bg-paper text-steel transition hover:bg-ash hover:text-ink"
            @click="clearSearch"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
          <kbd class="hidden h-6 min-w-6 shrink-0 items-center justify-center rounded-[6px] border border-ash bg-paper-soft px-1.5 font-mono text-micro font-semibold text-fog sm:inline-flex" title="Nhấn phím / để tìm nhanh">/</kbd>
        </div>
      </div>
    </section>

    <!-- Filter bar -->
    <div class="mb-3.5 mt-5 flex flex-wrap items-center gap-2.5">
      <div role="group" aria-label="Loại" class="inline-flex gap-0.5 rounded-[10px] border border-ash bg-paper p-[3px]">
        <button
          v-for="[v, label, key] in KINDS"
          :key="v"
          type="button"
          :aria-pressed="kind === v"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-small font-semibold transition whitespace-nowrap"
          :class="kind === v ? 'bg-canvas text-ink shadow-subtle' : 'text-steel hover:text-ink'"
          @click="pick(() => (kind = v))"
        >
          <span>{{ label }}</span>
          <span v-if="counts" class="text-micro tabular-nums" :class="kind === v ? 'text-blue' : 'text-fog'">{{ counts[key] }}</span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="t in tags"
          :key="t.id"
          type="button"
          :aria-pressed="tag === t.id"
          class="cursor-pointer rounded-pill border px-2.5 py-1 text-small transition"
          :class="tag === t.id ? 'border-[#bfdbfe] bg-blue-tint font-semibold text-blue-deep' : 'border-ash bg-canvas font-medium text-slate hover:border-smoke-hover hover:bg-row-hover'"
          @click="pick(() => (tag = tag === t.id ? '' : t.id))"
        >
          {{ t.label }}
        </button>
      </div>
    </div>

    <div role="status" aria-live="polite">
      <p v-if="state === 'loading'" class="py-12 text-center text-fog">Đang tải…</p>
      <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep">
        {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
      </div>
      <div v-else-if="!items.length" class="rounded-card border border-ash bg-canvas px-4 py-12 text-center text-fog">
        <p class="m-0">{{ hasFilters ? 'Không có mục nào khớp. Thử bớt từ khoá hoặc bỏ bộ lọc.' : 'Kho chưa có mục nào được duyệt.' }}</p>
        <button v-if="hasFilters" type="button" class="mt-3 cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-1.5 text-small font-semibold text-slate hover:bg-paper" @click="resetAll">Xoá toàn bộ bộ lọc</button>
      </div>
      <div v-else class="mb-3.5 flex items-center justify-between gap-2 text-small text-fog">
        <span class="tabular-nums">{{ items.length }} kết quả</span>
        <button v-if="hasFilters" type="button" class="cursor-pointer rounded-[6px] px-2 py-0.5 text-small font-semibold text-blue hover:bg-blue-tint" @click="resetAll">Xoá bộ lọc</button>
      </div>
    </div>

    <ul v-if="state === 'ok' && items.length" class="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 lg:grid-cols-3">
      <li v-for="it in items" :key="it.kind + it.slug" class="min-w-0">
        <RouterLink
          :to="to(it)"
          class="group flex h-full flex-col rounded-card border border-ash bg-canvas p-[18px] text-ink shadow-subtle transition hover:-translate-y-px hover:border-[#93c5fd] hover:no-underline hover:shadow-lift"
        >
          <div class="mb-3 flex items-center justify-between gap-2">
            <span
              class="inline-flex items-center gap-1.5 rounded-[7px] border px-2 py-0.5 text-micro font-semibold whitespace-nowrap"
              :class="it.kind === 'plugin' ? 'border-[#ddd6fe] bg-[#f5f3ff] text-violet' : 'border-[#99f6e4] bg-green-tint text-green'"
            >
              <svg v-if="it.kind === 'plugin'" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              </svg>
              <svg v-else width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="6" height="6" rx="1" />
                <rect x="15" y="3" width="6" height="6" rx="1" />
                <rect x="9" y="15" width="6" height="6" rx="1" />
                <path d="M6 9v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9" />
              </svg>
              {{ it.kind === 'plugin' ? 'Plugin' : 'Gói quy trình' }}
            </span>
            <span class="rounded-[6px] border border-ash bg-paper-soft px-1.5 py-0.5 font-mono text-micro text-fog">v{{ it.version }}</span>
          </div>

          <h2 class="m-0 break-words font-display text-[15.5px] font-bold leading-snug text-ink transition group-hover:text-blue-deep">{{ it.title }}</h2>
          <p class="mb-3.5 mt-1.5 line-clamp-2 break-words text-small leading-relaxed text-steel">{{ it.description }}</p>

          <div class="mt-auto flex flex-wrap gap-1.5 pb-3">
            <span v-for="t in it.tags" :key="t" class="rounded-pill bg-paper px-2.5 py-0.5 text-micro text-steel">{{ tagLabel(t) }}</span>
          </div>

          <div class="flex items-center justify-between border-t border-paper pt-2.5 text-micro text-fog">
            <span class="truncate">{{ it.author ? '@' + it.author : 'Cộng đồng' }}</span>
            <span class="inline-flex shrink-0 items-center gap-1 font-semibold text-fog transition group-hover:translate-x-0.5 group-hover:text-blue">
              Xem chi tiết
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="m13 6 6 6-6 6" />
              </svg>
            </span>
          </div>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.hub-hero-grid {
  background-image:
    radial-gradient(640px 260px at 92% -10%, rgba(37, 99, 235, 0.085), transparent 65%),
    radial-gradient(circle, rgba(15, 23, 42, 0.06) 1px, transparent 1px);
  background-size: 100% 100%, 22px 22px;
  mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0.15) 100%);
}
</style>
