<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Hoạt động trực tiếp" (#/trinh-dien): the wall screen, outside AppShell and read from across a room. Applications as large tiles that
     light up when something happens in them, today's counts and the latest events. GET /api/ban-sao/hom-nay gives the figures; the live
     stream only says when to read them again. The buttons go away while nobody moves, and come back on any movement or key. -->
<script setup lang="ts">
import { ref, computed, shallowRef, onMounted, onBeforeUnmount } from 'vue'
import type { BanSaoHomNayResponse } from '../../../../server/ekg/types.ts'
import { api, stream } from '../../core/api.ts'
import { dateTime, number } from '../../core/format.ts'
import { config, t } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import { connect, type ConnectState, type SseEvent } from './stream.ts'
import { PULSE_MS, eventText, moreText, throttle, tilesOf } from './live-page.ts'

const root = ref<HTMLElement | null>(null)
const data = ref<BanSaoHomNayResponse | null>(null)
const failed = ref('')
const state = ref<ConnectState>('connecting')
const notice = ref('') // the server's words for busy and denied
const pulsing = shallowRef(new Set<string>())
const now = ref(new Date())
const EVENTS = 4 // as many as stand under the counts without being cut
const clock = (at: Date | string) => dateTime(at).slice(-5)
const org = computed(() => config.value.orgName)
const tiles = computed(() => tilesOf(data.value?.ungDung ?? []))
// Only a trouble is told: a screen that is up to date needs no word about it.
const trouble = computed(() => notice.value || (failed.value ? `Chưa đọc được số liệu: ${failed.value}` : state.value === 'retrying' ? 'Mất kết nối, đang thử lại. Số liệu có thể đã cũ.' : ''))
const counts = computed((): [string, number][] => { const d = data.value?.dem; return d ? [['Gửi mới', d.gui], ['Duyệt', d.duyet], ['Từ chối', d.tuChoi], ['Yêu cầu bổ sung', d.boSung]] : [] })

let alive = true
const reload = throttle(async () => {
  try {
    const a = await api<BanSaoHomNayResponse>('/ban-sao/hom-nay')
    if (alive) { data.value = a; failed.value = '' }
  } catch (e) {
    if (alive) failed.value = (e as Error).message || 'Lỗi không rõ'
  }
})

const timers = new Map<string, ReturnType<typeof setTimeout>>()
const later = (key: string, fn: () => void, ms: number) => { clearTimeout(timers.get(key)); timers.set(key, setTimeout(() => { timers.delete(key); fn() }, ms)) }
function pulse(key: string) {
  pulsing.value = new Set([...pulsing.value, key])
  later(key, () => { pulsing.value = new Set([...pulsing.value].filter((k) => k !== key)) }, PULSE_MS)
}
function onEvent({ event, data: e }: SseEvent) {
  if (event === 'chao') return reload()
  const key = (e as { quyTrinh?: string } | null)?.quyTrinh
  if (!key || (event !== 'gui' && event !== 'quyet-dinh')) return
  pulse(key)
  // The event goes out just before the decision is in the log.
  later(':reload', reload, 1500)
}

const idle = ref(false)
const wake = () => { idle.value = false; later(':idle', () => { idle.value = true }, 5000) }
const abort = new AbortController()
let tick: ReturnType<typeof setInterval> | undefined, minute: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  tick = setInterval(() => { now.value = new Date() }, 5000)
  minute = setInterval(reload, 60_000) // the day turns, and an event may have been missed
  for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, wake)
  wake()
  reload()
  connect({ open: (signal) => stream('/ban-sao/truc-tiep', { signal }), onEvent, onState: (s, message = '') => { if (alive) { state.value = s; notice.value = s === 'busy' || s === 'denied' ? message : '' } }, signal: abort.signal })
})
onBeforeUnmount(() => {
  alive = false
  reload.cancel()
  abort.abort()
  clearInterval(tick)
  clearInterval(minute)
  for (const e of ['pointermove', 'pointerdown', 'keydown']) removeEventListener(e, wake)
  for (const timer of timers.values()) clearTimeout(timer)
})
const fullscreen = () => root.value?.requestFullscreen?.()?.catch?.(() => {})
</script>

<template>
  <div ref="root" class="flex min-h-dvh flex-col gap-6 bg-paper-soft p-6 text-charcoal lg:h-dvh" :class="idle && 'cursor-none'">
    <header class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div class="min-w-0">
        <h1 class="font-display text-hall-label leading-tight font-extrabold wrap-anywhere">Hoạt động trực tiếp</h1>
        <p v-if="org" class="text-hall-note leading-tight text-steel wrap-anywhere">{{ org }}</p>
      </div>
      <div class="flex items-center gap-4">
        <div class="flex gap-2 transition-opacity focus-within:opacity-100" :class="idle ? 'opacity-0' : 'opacity-100'">
          <UiButton id="toan-man-hinh" @click="fullscreen">Toàn màn hình</UiButton>
          <UiButton id="thoat" variant="quiet" href="#/ban-sao">Thoát</UiButton>
        </div>
        <time class="text-hall-label leading-tight font-bold tabular-nums">{{ clock(now) }}</time>
      </div>
    </header>
    <p v-if="trouble" role="status" class="rounded-card border border-amber/35 bg-amber-tint px-5 py-3 text-hall-note leading-tight font-semibold">{{ trouble }}</p>
    <main class="grid min-h-0 flex-1 gap-6 lg:grid-cols-3">
      <section aria-label="Ứng dụng" class="flex min-h-0 flex-col gap-4 lg:col-span-2">
        <ul v-if="tiles.shown.length" class="grid min-h-0 flex-1 auto-rows-fr gap-4 sm:grid-cols-2" :class="tiles.shown.length > 4 && 'xl:grid-cols-3'">
          <li v-for="a in tiles.shown" :id="`o-${a.key}`" :key="a.key" class="flex min-h-0 min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-card border p-5 transition-colors duration-500"
            :class="pulsing.has(a.key) ? 'border-blue bg-blue text-canvas' : 'border-ash bg-canvas'">
            <p class="line-clamp-2 text-hall-text leading-tight font-bold wrap-anywhere">{{ a.name }}</p>
            <dl class="flex items-end justify-between gap-4">
              <div><dd class="font-display text-hall-turn leading-tight font-extrabold tabular-nums">{{ number(a.dangChay) }}</dd><dt class="text-hall-note leading-tight" :class="pulsing.has(a.key) ? '' : 'text-steel'">đang xử lý</dt></div>
              <div class="text-right"><dd class="font-display text-hall-turn leading-tight font-extrabold tabular-nums">{{ number(a.xong) }}</dd><dt class="text-hall-note leading-tight" :class="pulsing.has(a.key) ? '' : 'text-steel'">xong hôm nay</dt></div>
            </dl>
          </li>
        </ul>
        <p v-else-if="data" class="text-hall-text leading-tight text-steel">Chưa có ứng dụng nào đang dùng.</p>
        <p v-if="tiles.more" class="text-hall-note leading-tight text-steel">{{ moreText(tiles.more) }}</p>
      </section>
      <aside v-if="data" class="flex min-h-0 flex-col gap-4">
        <h2 class="text-hall-text leading-tight font-bold">Hôm nay</h2>
        <dl class="grid grid-cols-2 gap-x-6 gap-y-3">
          <div v-for="[name, n] in counts" :key="name" class="border-t border-ash pt-2"><dt class="text-hall-note leading-tight text-steel">{{ name }}</dt><dd class="font-display text-hall-turn leading-tight font-extrabold tabular-nums">{{ number(n) }}</dd></div>
        </dl>
        <h2 class="mt-2 text-hall-text leading-tight font-bold">Vừa xảy ra</h2>
        <ul v-if="data.suKien.length" role="log" aria-live="polite" aria-label="Vừa xảy ra" class="min-h-0 flex-1 divide-y divide-ash overflow-hidden">
          <li v-for="e in data.suKien.slice(0, EVENTS)" :key="`${e.at}-${e.ungDung}-${e.ketQua}`" class="flex gap-4 py-2.5 text-hall-note leading-tight">
            <time :datetime="e.at" class="shrink-0 text-steel tabular-nums">{{ clock(e.at) }}</time>
            <span class="min-w-0"><strong class="block wrap-anywhere">{{ e.ungDung }}</strong><span class="block wrap-anywhere">{{ eventText(e) }}</span></span>
          </li>
        </ul>
        <p v-else class="text-hall-note leading-tight text-steel">Hôm nay chưa có {{ t('deNghi') }} hay quyết định nào.</p>
      </aside>
    </main>
  </div>
</template>
