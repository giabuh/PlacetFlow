<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The confirmation card an outside AI assistant prepared (#/xac-nhan/:id): what would change, then Xác nhận or Bỏ. Nothing runs until
     the person confirms; the card is single-use, so a 404 or 409 reads as "no longer there". -->
<script setup>
import { ref, inject, watch, computed, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { RUN } from '../../core/run.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import { linesOf, resultRows, expiresText } from './xac-nhan.js'

const props = defineProps({ id: { type: String, required: true }, busy: String, callApi: { type: Function, default: api } })
const run = inject(RUN)

// loading → ready → doing → done; or ready → dropped; gone: no such card (used, expired or not this person's).
const phase = ref('loading')
const card = ref(null)
const results = ref([])
const note = ref('')
let mounted = true
onBeforeUnmount(() => { mounted = false })

const path = computed(() => `/the/${encodeURIComponent(props.id)}`)
const lines = computed(() => linesOf(card.value))
const rows = computed(() => resultRows(results.value))
const calls = computed(() => JSON.stringify(card.value?.calls ?? [], null, 2))
const expires = computed(() => (card.value ? expiresText(card.value.expiresAt) : ''))
const GONE = 'Thẻ không còn: đã dùng, đã hết hạn hoặc không phải của bạn.'

function load() {
  const id = props.id
  phase.value = 'loading'
  card.value = null
  results.value = []
  run('Đang tải…', async () => {
    try {
      const found = await props.callApi(`/the/${encodeURIComponent(id)}`)
      if (!mounted || props.id !== id) return
      card.value = found
      phase.value = 'ready'
    } catch (e) {
      if (!mounted || props.id !== id) return
      if (e.status === 404) phase.value = 'gone'
      else throw e
    }
  })
}
watch(() => props.id, load, { immediate: true })

const confirm = () => {
  phase.value = 'doing'
  return run('Đang thực hiện…', async () => {
    try {
      results.value = (await props.callApi(`${path.value}/xac-nhan`, { method: 'POST' })).results
      phase.value = 'done'
    } catch (e) {
      if (e.status === 404 || e.status === 409) { note.value = e.message; phase.value = 'gone'; return }
      phase.value = 'ready' // unknown outcome: the card is single-use, so a second try cannot run twice
      throw e
    }
  })
}

// Idempotent: a card already gone counts as dropped.
const drop = () => {
  phase.value = 'doing'
  return run('Đang bỏ…', async () => {
    try {
      await props.callApi(`${path.value}/bo`, { method: 'POST' })
      phase.value = 'dropped'
    } catch (e) {
      if (e.status === 404) { phase.value = 'dropped'; return }
      phase.value = 'ready'
      throw e
    }
  })
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-2xl flex-col gap-4">
    <UiAlert v-if="phase === 'gone'" tone="info">{{ note || GONE }}</UiAlert>
    <UiPanel v-else-if="card" :title="card.title">
      <div class="flex flex-col gap-4">
        <UiAlert tone="info">Trợ lý AI bên ngoài (Claude, ChatGPT) đã chuẩn bị việc này cho bạn. Chưa có gì được thực hiện.</UiAlert>
        <dl class="flex flex-col gap-3">
          <div v-for="(l, i) in lines" :key="i" class="flex flex-col gap-1 sm:flex-row sm:gap-4">
            <dt class="text-small font-semibold text-fog sm:w-48 sm:shrink-0">{{ l.label }}</dt>
            <dd class="min-w-0 flex-1 text-body text-charcoal wrap-anywhere">{{ l.text }}</dd>
          </div>
        </dl>
        <p class="text-small text-fog">{{ expires }}</p>

        <p v-if="phase === 'doing'" role="status" class="text-body font-medium text-blue">Đang thực hiện…</p>
        <UiAlert v-if="phase === 'dropped'" tone="info">Đã bỏ thẻ này. Không có gì được thực hiện.</UiAlert>
        <ul v-if="phase === 'done'" class="flex flex-col gap-2" aria-label="Kết quả">
          <li v-for="(r, i) in rows" :key="i" class="flex flex-wrap items-center gap-2">
            <span class="text-small text-fog">Việc {{ i + 1 }}</span>
            <UiBadge :tone="r.tone">{{ r.text }}</UiBadge>
          </li>
        </ul>

        <details class="text-small text-fog">
          <summary class="cursor-pointer">Chi tiết kỹ thuật</summary>
          <pre class="mt-2 overflow-x-auto rounded-input border border-smoke bg-paper p-3 font-mono text-micro text-charcoal">{{ calls }}</pre>
          <ul v-if="phase === 'done'" class="mt-2 flex flex-col gap-1 font-mono text-micro">
            <li v-for="(r, i) in rows" :key="i" class="wrap-anywhere">{{ r.call }}: {{ r.text }}</li>
          </ul>
        </details>
      </div>
      <template #footer>
        <span></span>
        <div class="flex gap-2">
          <UiButton :disabled="phase !== 'ready' || !!busy" @click="drop">Bỏ</UiButton>
          <UiButton variant="primary" :disabled="phase !== 'ready' || !!busy" @click="confirm">Xác nhận</UiButton>
        </div>
      </template>
    </UiPanel>
  </div>
</template>
