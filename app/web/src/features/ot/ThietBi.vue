<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Thiết bị: loads GET /api/thiet-bi and reads it again on every 'ot' event of the live stream. -->
<script setup lang="ts">
import { ref, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import { api, stream } from '../../core/api.ts'
import { RELOAD } from '../../core/run.ts'
import { connect, type ConnectState } from '../ban-sao/stream.ts'
import { throttle } from '../ban-sao/live-page.ts'
import ThietBiView from './ThietBiView.vue'
import { firstOpen, type OtResponse } from './thiet-bi.ts'

const data = ref<OtResponse | null>(null)
const failed = ref('')
const open = ref<string | null>(null)
const live = ref<ConnectState>('connecting')
const now = ref(Date.now())
let alive = true
let chosen = false

async function read() {
  const a = await api<OtResponse>('/thiet-bi')
  if (!alive) return
  data.value = a
  failed.value = ''
  now.value = Date.now()
  if (!chosen) open.value = firstOpen(a.thietBi)
}
// A read that fails keeps the last data and says so.
const load = () => read().catch((e: Error) => { if (alive) failed.value = e.message || 'Lỗi không rõ' })
const reload = throttle(load)
const abort = new AbortController()
let tick: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  load()
  // Keeps "x giây trước" and the stale badge true between readings.
  tick = setInterval(() => { now.value = Date.now() }, 15_000)
  connect({ open: (signal) => stream('/thiet-bi/truc-tiep', { signal }), signal: abort.signal,
    onEvent: (e) => { if (e.event === 'ot') reload() },
    onState: (s) => { if (alive) live.value = s } })
})
watch(inject(RELOAD)!, load)
onBeforeUnmount(() => { alive = false; reload.cancel(); abort.abort(); clearInterval(tick) })

function select(key: string) {
  chosen = true
  open.value = open.value === key ? null : key
}
</script>

<template>
  <ThietBiView :data="data" :open="open" :live="live" :now="now" :failed="failed" @reload="load" @select="select" />
</template>
