<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The place of the assistant: from 1280 px a column beside the page, which the shell moves aside for (AppShell.vue), so it stays open while
     the person goes on; below that a sheet over the page from the right, the whole screen on a phone, gone when a page opens. The talk
     itself (TroChuyen.vue) comes with the first opening and stays after a closing, so an answer still arrives: `unread` says so. -->
<script setup lang="ts">
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue'
import { ROUTE } from '../../core/run.ts'
import { asked, assistantHere } from './ask.ts'
import { moTaTrang, trang } from './ngu-canh.ts'
import PageLoading from '../../layout/PageLoading.vue'
import { useModal } from '../../ui/modal.ts'
import UiButton from '../../ui/UiButton.vue'
import UiIconButton from '../../ui/UiIconButton.vue'

const TroChuyen = defineAsyncComponent({ loader: () => import('./TroChuyen.vue'), loadingComponent: PageLoading, errorComponent: PageLoading })

defineProps<{ busy?: string; nganSach?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const unread = defineModel<boolean>('unread', { default: false })
const wanted = ref(open.value)
const ready = ref(false)
const talk = ref<{ focus: () => void; fresh: () => void; toQuestion: () => void; started: boolean } | null>(null)
const box = ref<HTMLElement | null>(null)
const title = ref<HTMLElement | null>(null)

const media = { docked: '(min-width: 1280px)', phone: '(max-width: 759px)' } // theme.css: dock, md
const docked = ref(true)
const phone = ref(false)
const close = () => { open.value = false }
useModal(() => open.value && !docked.value, { box, close })

// A phone starts at the top: its keyboard would hide what can be asked.
function start() {
  if (!open.value || !ready.value) return
  talk.value?.toQuestion()
  if (phone.value) title.value?.focus()
  else talk.value?.focus()
}
const loaded = () => { ready.value = true; nextTick(start) }
let opener: HTMLElement | null = null
watch(open, async (now) => {
  if (now) {
    wanted.value = true
    unread.value = false
    if (docked.value) opener = document.activeElement as HTMLElement | null
    await nextTick() // the panel is there
    await nextTick() // and the modal layer has put the focus on the title
    return start()
  }
  // Closed from inside the column: the keyboard goes back to where it came from.
  if (!docked.value || !box.value?.contains?.(document.activeElement)) return
  await nextTick()
  ;(opener?.isConnected && opener !== document.body ? opener : document.getElementById('open-assistant'))?.focus()
})
// A page asks for the assistant (ask.ts); the talk takes the question.
watch(asked, (a) => {
  if (!a) return
  if (open.value) nextTick(start)
  open.value = true
}, { immediate: true })
// What covers the page leaves when a page opens; a link to the page already open changes no address.
const route = inject(ROUTE, null)
watch(() => route?.value, () => { if (!docked.value) close() })
const onClick = (e: MouseEvent) => { if (!docked.value && (e.target as Element | null)?.closest?.('a[href]')) close() }

function onKey(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'j') return
  if (document.querySelector?.('[aria-modal="true"]:not(#tro-ly)')) return
  e.preventDefault()
  open.value = !open.value
}
// The part of a phone's screen the keyboard leaves free.
const free = ref<CSSProperties | undefined>()
const fit = () => { const v = globalThis.visualViewport; free.value = v ? { top: `${Math.round(v.offsetTop)}px`, height: `${Math.round(v.height)}px` } : undefined }
const panelStyle = computed(() => (phone.value ? free.value : undefined))

const queries: MediaQueryList[] = []
const measure = () => { [docked.value, phone.value] = queries.map((q) => q.matches) as [boolean, boolean] }
onMounted(() => {
  assistantHere.value = true
  queries.push(matchMedia(media.docked), matchMedia(media.phone))
  for (const q of queries) q.addEventListener('change', measure)
  measure()
  fit()
  addEventListener('keydown', onKey)
  globalThis.visualViewport?.addEventListener('resize', fit)
  globalThis.visualViewport?.addEventListener('scroll', fit)
})
onBeforeUnmount(() => {
  assistantHere.value = false
  for (const q of queries) q.removeEventListener('change', measure)
  removeEventListener('keydown', onKey)
  globalThis.visualViewport?.removeEventListener('resize', fit)
  globalThis.visualViewport?.removeEventListener('scroll', fit)
})
</script>

<template>
  <Teleport to="body" :disabled="docked">
    <div class="print:hidden">
      <div v-if="open && !docked" class="fixed inset-0 z-50 bg-ink/45" aria-hidden="true" @click="close"></div>
      <section v-show="open" id="tro-ly" ref="box" aria-labelledby="tro-ly-ten" :role="docked ? 'complementary' : 'dialog'" :aria-modal="docked ? undefined : 'true'" :style="panelStyle"
        class="fixed flex flex-col bg-canvas max-md:inset-0 md:inset-y-0 md:right-0 md:w-assistant md:border-l md:border-ash" :class="docked ? 'z-20' : 'z-50 shadow-overlay'"
        @keydown.esc="close" @click="onClick">
        <header class="flex min-h-topbar shrink-0 items-center gap-2 border-b border-ash py-2 pr-2 pl-4">
          <div class="min-w-0 flex-1">
            <h2 id="tro-ly-ten" ref="title" tabindex="-1" data-autofocus class="font-display text-title font-bold focus:outline-none">Trợ lý</h2>
            <p v-if="trang" class="truncate text-micro text-steel" :title="moTaTrang(trang)">Đang xem: {{ moTaTrang(trang) }}</p>
          </div>
          <UiButton v-if="talk?.started" id="tro-ly-moi" size="sm" @click="talk.fresh(); talk.focus()">Trò chuyện mới</UiButton>
          <UiIconButton icon="x" label="Đóng trợ lý" @click="close" />
        </header>
        <div class="flex min-h-0 flex-1 flex-col" :class="!ready && 'p-4'">
          <TroChuyen v-if="wanted" ref="talk" :busy="busy" :ngan-sach="nganSach" :covers="!docked" @ready="loaded" @answered="unread = !open" @hide="close" @show="open = true" />
        </div>
      </section>
    </div>
  </Teleport>
</template>
