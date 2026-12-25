<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Quick search palette (Ctrl+K): searches only what the BFF already answered for the signed-in viewer. -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, Teleport, type PropType } from 'vue'
import type { WorkspaceView } from '../../../server/workspaces/types.ts'
import { api } from '../core/api.ts'
import { isShortCode, paperId, paperPath } from '../features/documents/paper-code.ts'
import { quickItems, quickSearch, type QuickAppInput, type QuickAppPageInput, type QuickDataInput, type QuickDocumentInput, type QuickHandledInput, type QuickItem, type QuickPageInput, type QuickProcessInput, type QuickRequestInput, type QuickRouteTarget, type QuickTaskInput } from '../ui/quick-search.ts'
import { useModal } from '../ui/modal.ts'
import { input } from '../ui/classes.ts'
import { t, T } from '../core/terms.ts'
import UiButton from '../ui/UiButton.vue'

defineOptions({ inheritAttrs: false })
type CallApi = <T = unknown>(path: string) => Promise<T>
const props = defineProps({
  open: Boolean,
  apps: Array as PropType<QuickAppInput[] | null>,
  callApi: { type: Function as PropType<CallApi>, default: api },
  inline: Boolean,
  pages: Array as PropType<QuickPageInput[] | null>,
  data: Array as PropType<QuickDataInput[] | null>,
  assistant: Boolean, // the assistant is on this page: a miss can be handed to it
  processes: Array as PropType<QuickProcessInput[] | null>,
  requests: Array as PropType<QuickRequestInput[] | null>,
  tasks: Array as PropType<QuickTaskInput[] | null>,
  handled: Array as PropType<QuickHandledInput[] | null>,
  documents: Array as PropType<QuickDocumentInput[] | null>,
  docsPage: { type: Boolean, default: true }, // whether this person has the page of the papers
  documentsError: Boolean,
})
const emit = defineEmits(['close', 'navigate', 'ask'])
const box = ref<HTMLElement | null>(null)
const query = ref('')
const active = ref(0)

const close = () => emit('close')
useModal(() => props.open, { box, close })

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  query.value = ''
  active.value = 0
})

// The pages each application shows in its own menu, read when the person first types. One that cannot be read adds nothing.
const appPages = ref<QuickAppPageInput[]>([])
const READS = 4
let read = new Set<string>()
watch(() => props.apps, () => { read = new Set(); appPages.value = [] })
async function loadAppPages() {
  const from = read
  const left = (props.apps ?? []).map((a) => a.key).filter((key) => !from.has(key))
  left.forEach((key) => from.add(key))
  for (let i = 0; i < left.length; i += READS) {
    const found = await Promise.all(left.slice(i, i + READS).map((app) => props.callApi<WorkspaceView>(`/workspaces/${encodeURIComponent(app)}`)
      .then((view) => view.pages.filter((p) => p.nav && ['step', 'custom'].includes(p.kind)).map((p) => ({ app, id: p.id, title: p.title })), () => [])))
    if (from !== read) return
    appPages.value = [...appPages.value, ...found.flat()]
  }
}

// shortcut: chỉ dựng nguồn từ danh sách của chính người đang xem (pages, processes, requests, tasks, handled, documents);
// Ban Giám đốc hay quản trị viên không tìm hồ sơ của người khác qua hộp này.
const items = computed(() => quickItems({
  apps: props.apps,
  appPages: appPages.value,
  pages: props.pages,
  data: props.data,
  processes: props.processes,
  requests: props.requests,
  tasks: props.tasks,
  handled: props.handled,
  documents: props.documents,
  docsPage: props.docsPage,
  assistant: props.assistant,
}))
// The long code of a paper however it was copied: with its address, without its dashes.
const paper = computed(() => paperId(query.value))
const groups = computed(() => quickSearch(items.value, paper.value ?? query.value))
const grouped = computed(() => {
  let idx = 0
  return groups.value.map((g) => ({
    group: g.group,
    entries: g.items.map((item) => {
      const index = idx++
      return { id: `quick-opt-${index}`, index, item }
    }),
  }))
})
const flat = computed(() => grouped.value.flatMap((g) => g.entries))
// A code that finds nothing does not make a paper a false one: this list holds only what the person may see.
const miss = computed(() => (flat.value.length || !props.documents || props.documentsError ? null : paper.value ? 'long' : isShortCode(query.value) && /[a-z]/i.test(query.value) ? 'short' : null))
const activeEntry = computed(() => flat.value[active.value] ?? flat.value[0] ?? null)
const statusText = computed(() => {
  if (!query.value.trim()) return `${flat.value.length} lối tắt`
  return flat.value.length ? `${flat.value.length} kết quả` : 'Không có kết quả'
})

watch(active, async () => {
  await nextTick()
  const id = activeEntry.value?.id
  if (id) box.value?.querySelector?.(`[id="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
})

function onInput(event: Event) {
  query.value = (event.target as HTMLInputElement).value
  active.value = 0
  if (query.value.trim()) loadAppPages()
}

function go(to: QuickRouteTarget | null | undefined) {
  if (!to) return
  emit('navigate', to)
  close()
}

const checkPaper = () => go({ name: 'verify', params: { id: paperPath(query.value)!.slice('/v/'.length) }, query: {} })

function ask(question = query.value.trim()) {
  emit('ask', question)
  close()
}

const canCreate = computed(() => !props.pages || props.pages.some((p) => p.id === 'catalog'))

function choose(item: QuickItem | null | undefined) {
  if (item?.to.name === 'assistant') return ask(item.to.query.q)
  if (item?.to) go(item.to)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault?.()
    if (flat.value.length) active.value = (active.value + 1) % flat.value.length
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault?.()
    if (flat.value.length) active.value = (active.value - 1 + flat.value.length) % flat.value.length
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault?.()
    if (activeEntry.value) choose(activeEntry.value.item)
    else if (miss.value) { if (miss.value === 'long') checkPaper() }
    else if (props.assistant && query.value.trim()) ask()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault?.()
    event.stopPropagation?.()
    close()
  }
}
</script>

<template>
  <component :is="inline ? 'div' : Teleport" v-bind="inline ? {} : { to: 'body' }">
    <template v-if="open">
      <div class="fixed inset-0 z-50 bg-ink/32 backdrop-blur-md" aria-hidden="true" @click="close"></div>
      <div ref="box" role="dialog" aria-modal="true" aria-label="Tìm nhanh"
        class="fixed inset-x-3.5 top-16 z-50 mx-auto max-w-verify rounded-lg border border-ash bg-canvas shadow-overlay md:top-24">
        <div class="flex items-center gap-2 border-b border-ash p-3">
          <input id="quick-search-input" type="text" role="combobox" aria-label="Tìm nhanh"
            :aria-expanded="flat.length > 0" aria-controls="quick-search-list" :aria-activedescendant="activeEntry?.id"
            autocomplete="off" :placeholder="`Tìm việc, ${t('deNghi')}, trang…`"
            :value="query" :class="input" @input="onInput" @keydown="onKeydown" />
          <button id="quick-search-close" type="button"
            class="h-9 shrink-0 cursor-pointer rounded-button border border-ash bg-canvas px-2.5 text-small font-medium text-slate hover:bg-paper"
            aria-label="Đóng tìm nhanh" @click="close"><span class="max-md:hidden">Esc</span><span class="md:hidden">Đóng</span></button>
        </div>

        <p class="sr-only" aria-live="polite">{{ statusText }}</p>

        <div id="quick-search-list" :role="flat.length ? 'listbox' : undefined"
          :aria-label="flat.length ? 'Kết quả tìm nhanh' : undefined" class="max-h-80 overflow-y-auto p-1.5">
          <template v-if="flat.length">
            <div v-for="g in grouped" :key="g.group" role="group" :aria-label="g.group" class="py-1">
              <p class="px-2.5 pt-1.5 pb-1 text-micro font-semibold tracking-wide text-fog uppercase" aria-hidden="true">{{ g.group }}</p>
              <div v-for="entry in g.entries" :id="entry.id" :key="entry.id" role="option"
                :aria-selected="entry.index === active"
                class="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-button px-2.5 py-2 text-body max-md:flex-col max-md:items-stretch"
                :class="entry.index === active ? 'bg-blue-tint font-medium text-blue-deep' : 'text-charcoal hover:bg-row-hover'"
                @mouseenter="active = entry.index" @click="choose(entry.item)">
                <span class="min-w-0 wrap-anywhere">{{ entry.item.label }}</span>
                <span v-if="entry.item.sub" class="max-w-full min-w-0 truncate text-small max-md:text-micro"
                  :class="entry.index === active ? 'text-blue-deep' : 'text-fog'">{{ entry.item.sub }}</span>
              </div>
            </div>
          </template>
          <div v-else-if="miss" id="quick-search-paper" class="flex flex-col items-start gap-2 px-2.5 py-3 text-body text-charcoal">
            <p>Không có {{ t('vanBan') }} nào mang mã này trong những {{ t('vanBan') }} bạn được xem.</p>
            <UiButton v-if="miss === 'long'" id="quick-search-verify" size="sm" @click="checkPaper">Mở trang kiểm tra {{ t('vanBan') }}</UiButton>
            <p v-else class="text-small text-steel">Muốn biết tờ giấy còn hiệu lực không, hãy quét mã QR trên giấy, hoặc gõ vào đây dòng “Mã {{ t('vanBan') }}” dài 36 ký tự in cạnh mã QR.</p>
          </div>
          <div v-else class="flex flex-col items-start gap-2 px-2.5 py-3 text-body text-fog">
            <p>Không tìm thấy kết quả phù hợp<template v-if="query.trim()"> với “{{ query.trim() }}”</template>.</p>
            <p class="text-small">Ô này tìm trang, việc và {{ t('deNghi') }} của bạn, dữ liệu bạn mở được, theo tên. Thử một, hai từ trong tên.</p>
            <div class="flex flex-wrap gap-x-5 gap-y-2">
              <button v-if="assistant && query.trim()" id="quick-search-ask" type="button" class="cursor-pointer text-left font-medium text-blue wrap-anywhere hover:underline"
                @click="ask()">Hỏi Trợ lý: “{{ query.trim() }}”</button>
              <button v-if="canCreate" id="quick-search-catalog" type="button" class="cursor-pointer font-medium text-blue hover:underline"
                @click="go({ name: 'catalog', params: {}, query: {} })">Tạo {{ t('deNghi') }}</button>
            </div>
            <p v-if="!assistant" class="text-small">Vẫn không thấy, hãy hỏi trưởng {{ t('donVi') }} của bạn.</p>
          </div>
        </div>

        <div v-if="documentsError" class="border-t border-ash px-4 py-2.5">
          <p class="pb-0.5 text-micro font-semibold tracking-wide text-fog uppercase">{{ T('vanBan') }}</p>
          <p role="status" class="text-small text-red">Không tải được {{ t('vanBan') }}</p>
        </div>

        <div class="flex items-center justify-between gap-3 border-t border-ash bg-paper-soft px-3.5 py-2 text-micro text-fog rounded-b-lg">
          <!-- A phone has none of these keys. -->
          <span><span class="max-md:hidden">↑↓ di chuyển · Enter mở · Esc đóng · </span>Gõ không cần dấu</span>
          <span>{{ flat.length }} mục</span>
        </div>
      </div>
    </template>
  </component>
</template>
