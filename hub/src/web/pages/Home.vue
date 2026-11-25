<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api } from '../lib/api.js'

const route = useRoute(), router = useRouter()
const q = ref(String(route.query.q ?? ''))
const kind = ref(['plugin', 'pack'].includes(route.query.kind) ? route.query.kind : '')
const tag = ref(String(route.query.tag ?? ''))
const tags = ref([])
const items = ref([])
const state = ref('loading') // loading | ok | error
const error = ref('')
let timer, seq = 0

async function load() {
  const my = ++seq
  state.value = 'loading'
  const p = new URLSearchParams()
  if (q.value.trim()) p.set('q', q.value.trim())
  if (kind.value) p.set('kind', kind.value)
  if (tag.value) p.set('tag', tag.value)
  try {
    const rows = await api.get('/api/items' + (p.size ? '?' + p : ''))
    if (my !== seq) return // a newer search already started
    items.value = rows; state.value = 'ok'
  } catch (e) {
    if (my !== seq) return
    error.value = e.message; state.value = 'error'
  }
}
function sync() { router.replace({ query: { ...(q.value.trim() && { q: q.value.trim() }), ...(kind.value && { kind: kind.value }), ...(tag.value && { tag: tag.value }) } }) }
function onInput() { clearTimeout(timer); timer = setTimeout(() => { sync(); load() }, 250) }
function pick(setter) { setter(); clearTimeout(timer); sync(); load() }

onMounted(async () => {
  load()
  try { tags.value = await api.get('/api/tags') } catch { tags.value = [] }
})
onBeforeUnmount(() => clearTimeout(timer))

const KINDS = [['', 'Tất cả'], ['plugin', 'Plugin'], ['pack', 'Gói quy trình']]
const to = (it) => (it.kind === 'plugin' ? '/plugin/' : '/goi/') + encodeURIComponent(it.slug)
const tagLabel = (id) => tags.value.find((t) => t.id === id)?.label ?? id
</script>

<template>
  <div>
    <section class="rounded-lg bg-gradient-to-br from-blue-deep via-blue to-brand-500 p-5 text-canvas sm:p-8">
      <h1 class="font-display text-heading font-bold sm:text-page">Plugin và gói quy trình cho PlacetFlow</h1>
      <p class="mb-4 mt-1 max-w-2xl opacity-90">Cộng đồng xây dựng và chia sẻ. Doanh nghiệp tìm, xem sơ đồ và tải về đúng thứ mình cần. Mọi mục đều được kiểm duyệt và ký số trước khi lên danh mục.</p>
      <label for="tim" class="sr-only">Tìm plugin hoặc gói quy trình</label>
      <input id="tim" v-model="q" type="search" autocomplete="off" placeholder="Tìm: hoá đơn, tạm ứng, nghỉ phép, công văn…" class="w-full max-w-2xl rounded-md border-0 bg-canvas px-3.5 py-2.5 text-body text-ink" @input="onInput" />
    </section>

    <div class="my-4 flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Loại" class="inline-flex overflow-hidden rounded-input border border-smoke bg-canvas">
        <button v-for="[v, label] in KINDS" :key="v" type="button" :aria-pressed="kind === v"
          class="cursor-pointer px-3 py-1.5 font-medium" :class="kind === v ? 'bg-blue text-canvas' : 'text-slate hover:bg-paper'" @click="pick(() => (kind = v))">{{ label }}</button>
      </div>
      <button v-for="t in tags" :key="t.id" type="button" :aria-pressed="tag === t.id"
        class="cursor-pointer rounded-pill border px-2.5 py-0.5 text-small" :class="tag === t.id ? 'border-[#bfdbfe] bg-blue-tint text-blue-deep' : 'border-transparent bg-paper text-slate hover:border-smoke'"
        @click="pick(() => (tag = tag === t.id ? '' : t.id))">{{ t.label }}</button>
    </div>

    <div role="status" aria-live="polite">
      <p v-if="state === 'loading'" class="py-10 text-center text-fog">Đang tải…</p>
      <div v-else-if="state === 'error'" class="rounded-card border border-[#fecaca] bg-red-tint p-4 text-red-deep">
        {{ error }} <button type="button" class="ml-2 cursor-pointer font-semibold underline" @click="load">Thử lại</button>
      </div>
      <p v-else-if="!items.length" class="rounded-card border border-ash bg-canvas px-4 py-10 text-center text-fog">
        {{ q || kind || tag ? 'Không có mục nào khớp. Thử bớt từ khoá hoặc bỏ bộ lọc.' : 'Kho chưa có mục nào được duyệt.' }}
      </p>
      <p v-else class="mb-3 text-small text-fog">{{ items.length }} kết quả</p>
    </div>

    <ul v-if="state === 'ok' && items.length" class="grid list-none grid-cols-1 gap-3.5 p-0 md:grid-cols-2 lg:grid-cols-3">
      <li v-for="it in items" :key="it.kind + it.slug" class="min-w-0">
        <RouterLink :to="to(it)" class="flex h-full flex-col gap-2 rounded-card border border-ash bg-canvas p-4 text-ink shadow-subtle hover:border-blue hover:no-underline hover:shadow-lift">
          <div class="flex items-center justify-between">
            <span class="rounded-md px-2 py-0.5 text-micro font-semibold" :class="it.kind === 'plugin' ? 'bg-[#f3e8ff] text-violet' : 'bg-green-tint text-green'">{{ it.kind === 'plugin' ? 'Plugin' : 'Gói quy trình' }}</span>
            <span class="text-small text-fog">v{{ it.version }}</span>
          </div>
          <h2 class="break-words font-display text-title font-semibold">{{ it.title }}</h2>
          <p class="m-0 break-words text-slate">{{ it.description }}</p>
          <div class="mt-auto flex flex-wrap gap-1.5 pt-1">
            <span v-for="t in it.tags" :key="t" class="rounded-pill bg-paper px-2.5 py-0.5 text-small text-slate">{{ tagLabel(t) }}</span>
          </div>
          <div v-if="it.author" class="text-small text-fog">@{{ it.author }}</div>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>
