<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onActivated, onBeforeUnmount, onDeactivated, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import UiAlert from '@core-ui/UiAlert.vue'
import UiBadge from '@core-ui/UiBadge.vue'
import UiButton from '@core-ui/UiButton.vue'
import UiEmpty from '@core-ui/UiEmpty.vue'
import UiFilterTabs from '@core-ui/UiFilterTabs.vue'
import UiIcon from '@core-ui/UiIcon.vue'
import UiIconButton from '@core-ui/UiIconButton.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import { resources } from '../../resources.ts'
import { api } from '../lib/api.ts'
import { firstSentence, groupChips, narrow, queryOf, readFilter, readyLabel, tagChips } from '../lib/browse.ts'
import type { ItemSummary, Tag } from '../../worker/types.ts'

const route = useRoute(), router = useRouter()
const start = readFilter(route.query)
const q = ref(start.q), group = ref(start.group), tag = ref(start.tag)
const tags = ref<Tag[]>([])
const all = ref<ItemSummary[] | null>(null) // the whole hub: decides which filters are offered
const found = ref<ItemSummary[] | null>(null) // what the search left; the two rows of filters narrow it here
const error = ref('')
const searchEl = ref<HTMLInputElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined, seq = 0

async function load() {
  const my = ++seq, find = q.value.trim()
  error.value = ''
  try {
    const rows = await api.get<ItemSummary[]>('/api/items' + (find ? '?q=' + encodeURIComponent(find) : ''))
    if (my !== seq) return // a newer search already started
    found.value = rows
    if (!find) all.value = rows
  } catch (e) { if (my === seq) error.value = (e as Error).message }
}
async function loadRest() {
  if (q.value.trim() && !all.value) api.get<ItemSummary[]>('/api/items').then((rows) => { all.value = rows }).catch(() => {}) // the filters then follow the search
  if (!tags.value.length) try { tags.value = await api.get<Tag[]>('/api/tags') } catch { /* the row of subjects stays away */ }
}
const retry = () => { load(); loadRest() }

const filter = computed(() => ({ q: q.value, group: group.value, tag: tag.value }))
const same = (a: Record<string, unknown>, b: Record<string, unknown>) => new URLSearchParams(a as Record<string, string>).toString() === new URLSearchParams(b as Record<string, string>).toString()
const sync = () => { if (route.path === '/' && !same(queryOf(filter.value), route.query)) router.replace({ query: queryOf(filter.value) }) }
watch([group, tag], sync)
function onInput() { clearTimeout(timer); timer = setTimeout(() => { sync(); load() }, 220) }
function clearSearch() { q.value = ''; clearTimeout(timer); sync(); load(); searchEl.value?.focus() }
function reset() { group.value = ''; tag.value = ''; clearSearch() }
// The address changed without us: the browser's back button, or "Tìm mẫu" pressed again.
watch(() => route.query, (query) => {
  if (route.path !== '/' || same(queryOf(filter.value), query)) return
  const f = readFilter(query), again = f.q !== q.value.trim()
  q.value = f.q; group.value = f.group; tag.value = f.tag
  if (again) { clearTimeout(timer); load() }
})

function onKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')) return
  e.preventDefault()
  searchEl.value?.focus()
}
onMounted(retry)
onActivated(() => window.addEventListener('keydown', onKeydown))
onDeactivated(() => window.removeEventListener('keydown', onKeydown))
onBeforeUnmount(() => { clearTimeout(timer); window.removeEventListener('keydown', onKeydown) })

const known = computed(() => all.value ?? found.value ?? [])
const kinds = computed(() => groupChips(known.value, found.value ?? [], tag.value))
const subjects = computed(() => tagChips(known.value, found.value ?? [], group.value, tags.value))
const items = computed(() => narrow(found.value ?? [], filter.value))
const filtered = computed(() => Object.keys(queryOf(filter.value)).length > 0)
const to = (it: ItemSummary) => (it.kind === 'plugin' ? '/plugin/' : '/goi/') + encodeURIComponent(it.slug)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Tìm mẫu" description="Quy trình, sổ và tiện ích người khác đã làm. Xem trước, tải về rồi sửa theo cách của bạn." />

    <div class="focus-frame flex h-12 max-w-2xl items-center gap-2.5 rounded-input border border-field pr-1.5 pl-3.5">
      <UiIcon name="search" class="text-fog" />
      <label for="tim" class="sr-only">Tìm mẫu</label>
      <input id="tim" ref="searchEl" v-model="q" type="text" enterkeyhint="search" autocomplete="off" placeholder="Ví dụ: mua sắm, nghỉ phép, mã số thuế"
        class="min-w-0 flex-1 bg-transparent text-title placeholder:text-fog" @input="onInput" @keydown.escape="q ? clearSearch() : searchEl?.blur()" />
      <UiIconButton v-if="q" icon="x" label="Xóa từ khóa" @click="clearSearch" />
    </div>

    <div v-if="known.length" class="flex flex-col gap-2.5">
      <UiFilterTabs v-model="group" label="Loại mẫu" :items="kinds" />
      <label v-if="subjects.length > 2" class="flex items-center gap-2 self-start text-small text-fog">Chủ đề
        <select id="chu-de" v-model="tag" class="h-9 rounded-input border border-field bg-canvas px-2.5 text-small text-charcoal hover:border-steel pointer-coarse:h-10">
          <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.label }} ({{ s.count }})</option>
        </select>
      </label>
    </div>

    <UiAlert v-if="error" tone="error">{{ error }}<template #action><UiButton size="sm" @click="retry">Thử lại</UiButton></template></UiAlert>
    <template v-else>
      <p role="status" class="text-small text-fog" :class="found ? '' : 'py-10 text-center'">{{ found ? `${items.length} mẫu` : 'Đang tải…' }}</p>
      <UiEmpty v-if="found && !items.length && filtered" icon="search" title="Không có mẫu nào khớp" text="Thử từ ngắn hơn, hoặc bỏ bớt lựa chọn ở trên.">
        <template #action><UiButton @click="reset">Xem tất cả mẫu</UiButton></template>
      </UiEmpty>
      <UiEmpty v-else-if="found && !items.length" icon="package" title="Kho chưa có mẫu nào" text="Mẫu hiện ở đây sau khi người kiểm duyệt duyệt.">
        <template #action><UiButton href="/dang-len">Đăng mẫu đầu tiên</UiButton></template>
      </UiEmpty>
      <ul v-else-if="found" class="grid list-none gap-4 md:grid-cols-2 lg:grid-cols-3">
        <li v-for="it in items" :key="it.kind + it.slug" class="min-w-0">
          <RouterLink :to="to(it)" class="group flex h-full flex-col gap-1.5 rounded-card border border-ash p-4.5 hover:border-blue">
            <h2 class="font-display text-title font-bold wrap-anywhere group-hover:text-blue-deep">{{ it.title }}</h2>
            <p class="line-clamp-3 text-small text-steel wrap-anywhere">{{ firstSentence(it.description) }}</p>
            <p class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-micro text-fog">
              <UiBadge :tone="it.ready ? 'good' : 'neutral'">{{ readyLabel(it) }}</UiBadge>{{ resources[it.resource] }}
            </p>
          </RouterLink>
        </li>
      </ul>
    </template>
  </div>
</template>
