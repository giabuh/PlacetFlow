<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas in small, for the pack screen: the same assistant draws a process from a description, and its blocks appear
     one by one on the same board, read only. `drawn` ({ input, graph }) is what an earlier run left, shown at once.
     Emits `drawn` with the assistant's answer as sent to from-spec (`input`, so the canvas can draw the same again) and the
     laid-out graph; `close` when the person closes the assistant before it finished. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch, type PropType } from 'vue'
import type { CatalogResponse } from '../../../../../server/builder/types.ts'
import type { CanvasFromSpecResponse } from '../../../../../server/canvas/types.ts'
import type { RoleRow } from '../../../../../server/org/types.ts'
import { api } from '../../../core/api.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import DauAi from '../../../ui/DauAi.vue'
import NhanAiNgoai from '../../../ui/NhanAiNgoai.vue'
import CanvasAssistant from './CanvasAssistant.vue'
import CanvasBoard from './CanvasBoard.vue'
import { applyOps, moveOps } from '../model/ops.ts'
import { autoLayout } from '../model/layout.ts'
import { revealOrder } from '../model/flow-view.ts'
import type { BoardOverlay, CanvasGraph, SuggestResponse } from '../model/types.ts'
import type { CanvasBoardExpose, HandoffPayload } from './types.ts'

type MiniDrawn = { input?: HandoffPayload; graph: CanvasGraph }

// `extraRoles`: groups that do not exist yet (a pack's), so the board names them instead of showing them missing.
const props = defineProps({ description: { type: String, required: true }, drawn: { type: Object as PropType<MiniDrawn | null>, default: null }, extraRoles: { type: Array as PropType<RoleRow[]>, default: () => [] } })
const emit = defineEmits(['drawn', 'close'])
provide('legacyTheme', true) // the look of the canvas page
const graph = shallowRef<CanvasGraph | null>(props.drawn?.graph ?? null)
const aiNgoai = ref(Boolean(props.drawn?.input?.aiNgoai))
const fetched = shallowRef<CatalogResponse | null>(null)
const catalog = computed(() => (fetched.value ? { ...fetched.value, roles: [...fetched.value.roles, ...props.extraRoles.filter((r) => !fetched.value!.roles.some((x) => x.ma === r.ma))] } : null))
// A card's drawing changes under it (an edit, a redraw): the board follows.
watch(() => props.drawn?.graph, (g) => { if (g) graph.value = g })
const error = ref('')
const shown = shallowRef<Set<string> | null>(null)
const count = ref(0)
const board = ref<CanvasBoardExpose | null>(null)
let alive = true
let timer: ReturnType<typeof setInterval> | null = null
onBeforeUnmount(() => { alive = false; clearInterval(timer!) })
// An already drawn process opens at its start at a readable zoom, as after a live drawing.
onMounted(() => { if (props.drawn) requestAnimationFrame(() => board.value?.start?.()) })
api<CatalogResponse>('/admin/builder/catalog').then((c) => { if (alive) fetched.value = c }, () => {})
const send = (body: unknown) => api<SuggestResponse>('/admin/builder/suggest', { method: 'POST', body })
const overlay = computed((): BoardOverlay | null => (shown.value ? { mode: 'reveal', shown: shown.value } : null))

// As on the canvas (Decision 8): one block every 150 ms breadth-first from Start; reduced motion shows all at once.
// The small board follows the newest block at a readable zoom, then goes back to the start: a whole fit would be too small to read.
function reveal(g: CanvasGraph) {
  clearInterval(timer!)
  const order = revealOrder(g)
  const end = () => { clearInterval(timer!); shown.value = null; requestAnimationFrame(() => board.value?.start?.()) }
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || order.length < 2) return end()
  const show = (k: number) => { count.value = k; shown.value = new Set(order.slice(0, k)); requestAnimationFrame(() => board.value?.revealNode?.(order[k - 1])) }
  show(1)
  timer = setInterval(() => (count.value >= order.length ? end() : show(count.value + 1)), 150)
}
async function draw(input: HandoffPayload) {
  error.value = ''
  let answer: CanvasFromSpecResponse
  try {
    answer = await api<CanvasFromSpecResponse>('/admin/canvas/from-spec', { method: 'POST', body: input })
  } catch (e) {
    error.value = (e as Error)?.message || 'Lỗi không rõ'
    return
  }
  if (!alive) return
  let next = answer.graph
  if (next.layout === 'auto') next = applyOps(next, moveOps(autoLayout(next)))
  graph.value = next
  aiNgoai.value = Boolean(input.aiNgoai)
  emit('drawn', { input, graph: next })
  reveal(next)
}
</script>
<template>
  <div class="flex flex-col gap-3">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <CanvasAssistant v-if="!graph" :send="send" :start="description" @handoff="draw" @close="emit('close')" />
    <template v-else>
      <div v-if="aiNgoai" class="flex flex-wrap items-center gap-1.5">
        <DauAi nhan="AI vẽ giúp" />
        <NhanAiNgoai />
      </div>
      <div class="relative h-mini-board overflow-hidden rounded-card border border-ash bg-paper">
        <CanvasBoard ref="board" :graph="graph" :catalog="catalog" :overlay="overlay" />
        <p v-if="shown" class="absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-pill border border-violet bg-canvas px-4 py-1.5 text-small shadow-pop" aria-live="polite">
          Đang vẽ {{ Math.min(count, graph.nodes.length) }} / {{ graph.nodes.length }} khối
        </p>
      </div>
    </template>
  </div>
</template>
<style scoped>
/* The small board is too small for a minimap. */
:deep(.vue-flow__minimap) { display: none; }
</style>
