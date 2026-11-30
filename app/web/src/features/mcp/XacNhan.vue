<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The confirmation card an outside AI assistant prepared (#/xac-nhan/:id): what would change, then Xác nhận or Bỏ. Nothing runs until
     the person confirms; the card is single-use, so a 404 or 409 reads as "no longer there". -->
<script setup lang="ts">
import { ref, reactive, inject, watch, computed, nextTick, onBeforeUnmount, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import { linesOf, resultRows, expiresText, isExpired, loadCard, confirmCard, dropCard, GONE, type CardApi, type CardState } from './xac-nhan.ts'

const props = defineProps({ id: { type: String, required: true }, busy: String, callApi: { type: Function as PropType<CardApi>, default: api } })
const run = inject(RUN)!

const s = reactive<CardState>({ phase: 'loading', card: null, results: [], note: '', error: '' })
const head = ref<HTMLElement | null>(null)
let mounted = true
onBeforeUnmount(() => { mounted = false })

const lines = computed(() => linesOf(s.card))
const rows = computed(() => resultRows(s.results))
const calls = computed(() => JSON.stringify(s.card?.calls ?? [], null, 2))
const expires = computed(() => (s.card ? expiresText(s.card.expiresAt) : ''))
const expired = computed(() => isExpired(s.card))

function load() {
  const id = props.id
  return run('Đang tải…', () => loadCard(s, props.callApi, id, () => mounted && props.id === id))
}
watch(() => props.id, load, { immediate: true })

// Move focus to the results so a screen reader starts reading there.
watch(() => s.phase, async (p) => { if (p === 'done') { await nextTick(); head.value?.focus() } })

const confirm = () => run('Đang thực hiện…', () => confirmCard(s, props.callApi, props.id))
const drop = () => run('Đang bỏ…', () => dropCard(s, props.callApi, props.id))
</script>

<template>
  <!-- pb-24 below sm: the floating assistant button would cover Xác nhận -->
  <div class="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-24 sm:pb-0">
    <UiAlert v-if="s.phase === 'gone'" tone="info">{{ s.note || GONE }}</UiAlert>
    <div v-else-if="s.phase === 'failed'" class="flex flex-col items-start gap-3">
      <UiAlert tone="error">{{ s.error }}</UiAlert>
      <UiButton :disabled="!!busy" @click="load">Tải lại</UiButton>
    </div>
    <UiPanel v-else-if="s.card" :title="s.card.title">
      <div class="flex flex-col gap-4">
        <UiAlert tone="info">Trợ lý AI bên ngoài (Claude, ChatGPT) đã chuẩn bị việc này cho bạn. Chưa có gì được thực hiện.</UiAlert>
        <dl class="flex flex-col gap-3">
          <div v-for="(l, i) in lines" :key="i" class="flex flex-col gap-1 sm:flex-row sm:gap-4">
            <dt class="text-small font-semibold text-fog sm:w-48 sm:shrink-0">{{ l.label }}</dt>
            <dd class="min-w-0 flex-1 text-body text-charcoal whitespace-pre-line wrap-anywhere">{{ l.text }}</dd>
          </div>
        </dl>
        <p class="text-small" :class="expired ? 'font-semibold text-red-deep' : 'text-fog'">{{ expires }}{{ expired ? '. Không thể xác nhận nữa.' : '' }}</p>

        <div role="status" aria-live="polite" class="flex flex-col gap-4">
          <p v-if="s.phase === 'doing'" class="text-body font-medium text-blue">Đang thực hiện…</p>
          <p v-if="s.phase === 'dropped'" class="rounded-md border border-smoke bg-paper px-3.5 py-2.5 text-body text-charcoal">Đã bỏ thẻ này. Không có gì được thực hiện.</p>
          <template v-if="s.phase === 'done'">
            <h3 ref="head" tabindex="-1" class="text-body font-semibold text-charcoal outline-none">Kết quả</h3>
            <ul class="flex flex-col gap-2" aria-label="Kết quả">
              <li v-for="(r, i) in rows" :key="i" class="flex flex-wrap items-center gap-2">
                <span class="text-small text-fog">Việc {{ i + 1 }}</span>
                <UiBadge :tone="r.tone">{{ r.text }}</UiBadge>
              </li>
            </ul>
          </template>
        </div>

        <details class="text-small text-fog">
          <summary class="cursor-pointer">Chi tiết kỹ thuật</summary>
          <pre class="mt-2 overflow-x-auto rounded-input border border-smoke bg-paper p-3 font-mono text-micro text-charcoal">{{ calls }}</pre>
          <ul v-if="s.phase === 'done'" class="mt-2 flex flex-col gap-1 font-mono text-micro">
            <li v-for="(r, i) in rows" :key="i" class="wrap-anywhere">{{ r.call }}: {{ r.text }}</li>
          </ul>
        </details>
      </div>
      <template #footer>
        <span></span>
        <div class="flex gap-2">
          <UiButton :disabled="s.phase !== 'ready' || !!busy" @click="drop">Bỏ</UiButton>
          <UiButton variant="primary" :disabled="s.phase !== 'ready' || expired || !!busy" @click="confirm">Xác nhận</UiButton>
        </div>
      </template>
    </UiPanel>
  </div>
</template>
