<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, onErrorCaptured, type ComponentPublicInstance, type PropType } from 'vue'
import FlowDiagram from '@core-ui/FlowDiagram.vue'
import type { PackGraph } from '../../worker/types.ts'

const props = defineProps({ graphs: { type: Array as PropType<PackGraph[]>, default: () => [] } })
const sel = ref(0)
const failed = ref(false)
const tabs = ref<(Element | ComponentPublicInstance | null)[]>([])
// On a phone a long process stays readable and scrolls inside its frame instead of shrinking to fit.
const wide = matchMedia('(min-width: 760px)').matches
const current = computed(() => props.graphs[sel.value] ?? props.graphs[0])

// A new pack or a different tab gets a fresh try.
watch(() => props.graphs, () => { sel.value = 0; failed.value = false })
watch(sel, () => { failed.value = false })

// One bad graph must never break the page.
onErrorCaptured(() => { failed.value = true; return false })

async function key(e: KeyboardEvent) {
  const n = props.graphs.length
  const to = ({ ArrowRight: (sel.value + 1) % n, ArrowLeft: (sel.value - 1 + n) % n, Home: 0, End: n - 1 } as Record<string, number | undefined>)[e.key]
  if (to === undefined) return
  e.preventDefault()
  sel.value = to
  await nextTick()
  ;(tabs.value[to] as HTMLElement | null | undefined)?.focus()
}
</script>

<template>
  <div v-if="graphs.length">
    <div role="tablist" aria-label="Quy trình trong gói" class="mb-3 flex gap-1.5 overflow-x-auto pb-1" @keydown="key">
      <button
        v-for="(g, i) in graphs" :key="g.key" :ref="(el) => (tabs[i] = el)"
        type="button" role="tab" :id="'tab-' + i" :aria-selected="i === sel" aria-controls="xem-truoc-panel" :tabindex="i === sel ? 0 : -1"
        class="shrink-0 cursor-pointer rounded-button border px-3 py-1.5 text-small font-semibold"
        :class="i === sel ? 'border-blue bg-blue text-canvas' : 'border-ash bg-canvas text-slate hover:bg-paper'"
        @click="sel = i"
      >{{ g.name }}</button>
    </div>
    <div id="xem-truoc-panel" role="tabpanel" :aria-labelledby="'tab-' + sel" class="min-w-0 rounded-card border border-ash bg-canvas p-2">
      <p v-if="failed" class="m-0 p-3 text-fog" role="alert">Không vẽ được sơ đồ này</p>
      <FlowDiagram v-else :key="current.key" :graph="current.graph" direction="right" :fit="wide" toggle :label="current.name" />
    </div>
  </div>
</template>
