<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Bản sao số, trực tiếp (spec 10, C4): the full-screen showcase, outside AppShell. The read-only twin lights up as requests
     move; a ticker keeps the last 8 events. Needs no `busy` lock: it loads and listens on its own. -->
<script setup lang="ts">
import { ref, computed, shallowRef, onMounted, onBeforeUnmount } from 'vue'
import type { LiveEventInput } from '../../../../server/ekg/types.ts'
import { api, stream } from '../../core/api.ts'
import { config } from '../../core/terms.ts'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import GraphView from './GraphView.vue'
import { connect, type ConnectState, type SseEvent } from './stream.ts'
import { PULSE_MS, newCounters, pulseKeys, count, tickerText, pushLine, throttle } from './live-page.ts'
import type { TwinDrawnNode, TwinEdge, TwinKhungResponse } from './ban-sao.ts'

const root = ref<HTMLElement | null>(null)
const nodes = ref<TwinDrawnNode[]>([])
const edges = ref<TwinEdge[]>([])
const state = ref<ConnectState>('connecting') // connecting | live | retrying | busy | denied
const notice = ref('') // the server's words for busy and denied
const counters = ref(newCounters())
const lines = ref<Array<{ id: string; text: string }>>([])
const pulsing = shallowRef(new Set<string>())
const now = ref(new Date())

const STATUS: Record<string, [string, string]> = { connecting: ['wait', 'Đang kết nối…'], live: ['good', 'Trực tiếp'], retrying: ['bad', 'Mất kết nối, đang thử lại'] }
const chip = computed((): [string, string] => (notice.value ? ['bad', notice.value] : STATUS[state.value]))
const labels = computed(() => new Map(nodes.value.map((n) => [n.key, n.label])))
const known = computed(() => new Set(nodes.value.map((n) => n.key)))
// Vietnam's wall clock, as the rest of the app reads dates.
const clock = computed(() => now.value.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false }))
const org = computed(() => config.value.orgName)

let alive = true
const reload = throttle(async () => {
  try {
    const a = await api<TwinKhungResponse>('/ban-sao/khung')
    if (alive) { nodes.value = a.nodes; edges.value = a.edges }
  } catch { /* the drawing stays as it was; the next event or reconnect reloads it */ }
})

const timers = new Map<string, ReturnType<typeof setTimeout>>()
function pulse(keys: string[]) {
  for (const key of keys) {
    clearTimeout(timers.get(key))
    timers.set(key, setTimeout(() => {
      timers.delete(key)
      pulsing.value = new Set([...pulsing.value].filter((k) => k !== key))
    }, PULSE_MS))
  }
  pulsing.value = new Set([...pulsing.value, ...keys])
}

function onEvent({ event, data }: SseEvent) {
  if (event === 'chao' || event === 'dong-bo') reload()
  if (event === 'chao') return
  const e: LiveEventInput = { ...(typeof data === 'object' && data ? data as Record<string, unknown> : {}), loai: event }
  const line = tickerText(e, labels.value)
  if (line) lines.value = pushLine(lines.value, { id: `${Date.now()}-${Math.random()}`, text: line })
  counters.value = count(counters.value, e)
  pulse(pulseKeys(e, known.value))
}

const abort = new AbortController()
let tick: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  tick = setInterval(() => { now.value = new Date() }, 1000)
  connect({ open: (signal) => stream('/ban-sao/truc-tiep', { signal }), onEvent, onState: (s, message = '') => { if (alive) { state.value = s; notice.value = s === 'busy' || s === 'denied' ? message : '' } }, signal: abort.signal })
})
onBeforeUnmount(() => {
  alive = false
  reload.cancel()
  abort.abort()
  clearInterval(tick)
  for (const timer of timers.values()) clearTimeout(timer)
})

const fullscreen = () => root.value?.requestFullscreen?.()?.catch?.(() => {})
const COUNTS = computed((): Array<[string, number]> => [['Gửi mới', counters.value.gui], ['Duyệt', counters.value.duyet], ['Từ chối', counters.value.tuChoi], ['Yêu cầu bổ sung', counters.value.boSung]])
</script>

<template>
  <div ref="root" class="flex h-screen min-h-0 flex-col bg-paper-soft text-charcoal">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-ash bg-canvas px-4 py-3 md:px-6">
      <div class="flex min-w-0 items-center gap-3">
        <div class="min-w-0">
          <p v-if="org" class="truncate text-micro text-fog">{{ org }}</p>
          <h1 class="truncate font-display text-heading font-bold">Bản sao số · trực tiếp</h1>
        </div>
        <UiBadge :tone="chip[0]" role="status">{{ chip[1] }}</UiBadge>
      </div>
      <div class="flex items-center gap-3">
        <time class="text-body tabular-nums text-steel">{{ clock }}</time>
        <UiButton size="sm" @click="fullscreen">Toàn màn hình</UiButton>
        <a href="#/ban-sao" class="text-body font-medium text-blue hover:underline">Thoát</a>
      </div>
    </header>
    <main class="grid min-h-0 flex-1 gap-4 p-4 md:grid-cols-3 md:p-6">
      <section class="min-h-0 overflow-hidden rounded-card border border-ash bg-canvas md:col-span-2" aria-label="Bản sao số">
        <GraphView :nodes="nodes" :edges="edges" :pulsing="pulsing" readonly />
      </section>
      <aside class="flex min-h-0 flex-col gap-4">
        <dl class="grid grid-cols-2 gap-3">
          <div v-for="[name, n] in COUNTS" :key="name" class="rounded-card border border-ash bg-canvas px-4 py-3">
            <dt class="text-small text-fog">{{ name }}</dt>
            <dd class="font-display text-heading font-bold tabular-nums">{{ n }}</dd>
          </div>
        </dl>
        <div class="flex min-h-0 flex-1 flex-col rounded-card border border-ash bg-canvas">
          <h2 class="border-b border-ash px-4 py-3 text-title font-semibold">Vừa xảy ra</h2>
          <ul role="log" aria-live="polite" aria-label="Các sự kiện gần nhất" class="min-h-0 flex-1 divide-y divide-ash overflow-y-auto">
            <li v-for="l in lines" :key="l.id" class="px-4 py-2.5 text-body wrap-anywhere">{{ l.text }}</li>
          </ul>
          <p v-if="!lines.length" class="px-4 py-2.5 text-body text-fog">Chưa có sự kiện nào kể từ khi mở màn hình này.</p>
        </div>
      </aside>
    </main>
  </div>
</template>
