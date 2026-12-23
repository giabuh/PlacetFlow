<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The card an outside AI assistant prepared (#/xac-nhan/:id): what would change, before and after, then Đồng ý thay đổi or Không làm. Nothing
     runs until the person agrees; the card is single-use, so a 404 or 409 reads as "no longer there". -->
<script setup lang="ts">
import { ref, reactive, inject, watch, computed, nextTick, onBeforeUnmount, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import { linesOf, outcomeOf, resultRows, expiresText, isExpired, loadCard, confirmCard, dropCard, GONE, type CardApi, type CardState } from './xac-nhan.ts'

const props = defineProps({ id: { type: String, required: true }, busy: String, callApi: { type: Function as PropType<CardApi>, default: api } })
const run = inject(RUN)!

const s = reactive<CardState>({ phase: 'loading', card: null, results: [], note: '', error: '' })
const head = ref<HTMLElement | null>(null)
let mounted = true
onBeforeUnmount(() => { mounted = false })

const lines = computed(() => linesOf(s.card))
const rows = computed(() => resultRows(s.results, s.card))
const outcome = computed(() => outcomeOf(rows.value))
const compares = computed(() => lines.value.some((l) => l.before))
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
  <div class="flex w-full max-w-4xl flex-col gap-4">
    <template v-if="s.phase === 'gone'">
      <UiAlert tone="info">{{ s.note || GONE }}</UiAlert>
      <UiButton variant="primary" class="self-start" :href="routeOf('home')">Về trang chính</UiButton>
    </template>
    <UiAlert v-else-if="s.phase === 'failed'" tone="error">{{ s.error }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!s.card" role="status" class="text-fog">Đang mở…</p>
    <UiPanel v-else :title="s.card.title">
      <div class="flex flex-col gap-4">
        <p v-if="s.phase === 'ready' || s.phase === 'doing'" class="text-steel">Trợ lý AI của bạn (Claude hoặc ChatGPT) đã chuẩn bị. Chưa có gì thay đổi cho tới khi bạn đồng ý.</p>
        <div role="status" class="contents">
          <p v-if="s.phase === 'doing'" class="font-medium text-blue">Đang thực hiện…</p>
          <UiAlert v-if="s.phase === 'dropped'" tone="info">Không có gì thay đổi.</UiAlert>
          <div v-if="s.phase === 'done'" ref="head" tabindex="-1" class="flex flex-col gap-3 focus:outline-none">
            <UiAlert :tone="outcome.tone">{{ outcome.text }}</UiAlert>
            <ul v-if="rows.length > 1" class="flex flex-col gap-2" aria-label="Kết quả từng thay đổi">
              <li v-for="(r, i) in rows" :key="i" class="flex flex-wrap items-center gap-x-3 gap-y-1"><span class="min-w-0 wrap-anywhere">{{ r.name }}</span><UiBadge :tone="r.tone">{{ r.text }}</UiBadge></li>
            </ul>
          </div>
        </div>
        <dl class="divide-y divide-ash border-y border-ash">
          <div v-if="compares" class="grid grid-cols-2 gap-x-4 py-2 text-micro font-semibold text-fog max-sm:hidden sm:grid-cols-3" aria-hidden="true"><span>Mục</span><span>Trước</span><span>Sau</span></div>
          <div v-for="(l, i) in lines" :key="i" class="grid grid-cols-1 gap-x-4 gap-y-1 py-2.5 sm:grid-cols-3">
            <dt class="text-small font-semibold text-steel wrap-anywhere">{{ l.label }}</dt>
            <dd v-if="compares" :class="!l.before && 'max-sm:hidden'" class="text-steel whitespace-pre-line wrap-anywhere"><span :class="l.before ? 'sm:sr-only text-small text-fog' : 'sr-only'">Trước: </span>{{ l.before || '—' }}</dd>
            <dd class="font-semibold text-charcoal whitespace-pre-line wrap-anywhere" :class="!compares && 'sm:col-span-2'"><span v-if="compares" class="text-small font-normal text-fog sm:sr-only">Sau: </span>{{ l.after }}</dd>
          </div>
        </dl>
        <p v-if="s.phase === 'ready'" class="text-small" :class="expired ? 'font-semibold text-red-deep' : 'text-fog'">{{ expires }}{{ expired ? '. Hãy nhờ trợ lý chuẩn bị lại.' : '' }}</p>

        <UiDisclosure summary="Chi tiết kỹ thuật">
          <pre class="mt-2 overflow-x-auto rounded-input border border-ash bg-paper p-3 font-mono text-micro text-charcoal">{{ calls }}</pre>
          <ul v-if="s.phase === 'done'" class="mt-2 flex flex-col gap-1 font-mono text-micro">
            <li v-for="(r, i) in rows" :key="i" class="wrap-anywhere">{{ r.call }}: {{ r.text }}</li>
          </ul>
        </UiDisclosure>
      </div>
      <template #footer>
        <template v-if="s.phase === 'ready' || s.phase === 'doing'">
          <UiButton :disabled="s.phase !== 'ready' || !!busy" @click="drop">Không làm</UiButton>
          <UiButton variant="primary" :loading="s.phase === 'doing'" :disabled="expired || !!busy" @click="confirm">Đồng ý thay đổi</UiButton>
        </template>
        <UiButton v-else variant="primary" :href="routeOf('home')">Về trang chính</UiButton>
      </template>
    </UiPanel>
  </div>
</template>
