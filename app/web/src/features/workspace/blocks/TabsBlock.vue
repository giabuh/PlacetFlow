<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Each child is one tab, named by its own title. A tab is drawn when first opened and then kept, so a
     half-filled form survives a look at another tab and unseen ones ask the server nothing. The tab strip stays usable while designing, so every tab can be reached. -->
<script setup lang="ts">
import { computed, inject, reactive, ref, useId, watch } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { VALUES, usePage } from '../context.ts'
import { shows } from '../layout.ts'
import { findBlock } from '../shape.ts'

const props = defineProps<{ block: ResolvedBlock }>()
defineSlots<{ default(p: { child: ResolvedBlock }): unknown }>()
const page = usePage()
const values = inject(VALUES)!
const id = useId()
const chosen = ref('')
const tabs = computed(() => (props.block.children ?? []).filter((c) => page.value.designing || findBlock([c], 'form')
  || shows(c, page.value.device, values.value)))
const open = computed(() => tabs.value.find((c) => c.id === chosen.value) ?? tabs.value[0])
const seen = reactive(new Set<string>())
watch(() => open.value?.id, (now) => { if (now) seen.add(now) }, { immediate: true })
const strip = ref<HTMLElement | null>(null)
function move(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step || !open.value) return
  event.preventDefault()
  const n = tabs.value.length
  const next = (tabs.value.indexOf(open.value) + step + n) % n
  chosen.value = tabs.value[next]!.id
  strip.value?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
}
</script>

<template>
  <div>
    <h2 v-if="block.title" class="mb-3 font-display text-heading font-bold wrap-anywhere">{{ block.title }}</h2>
    <div ref="strip" role="tablist" :aria-label="block.title || 'Các thẻ'" class="mb-3 flex flex-wrap gap-2" @keydown="move">
      <button v-for="(c, i) in tabs" :id="`${id}-${c.id}`" :key="c.id" type="button" role="tab" :aria-selected="c.id === open?.id" :aria-controls="`${id}-panel-${c.id}`"
        :tabindex="c.id === open?.id ? 0 : -1"
        class="min-h-10 max-w-full cursor-pointer rounded-button border px-4 text-left text-body font-semibold wrap-anywhere"
        :class="c.id === open?.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'"
        @click="chosen = c.id">{{ c.title || `Thẻ ${i + 1}` }}</button>
    </div>
    <div v-for="c in tabs" :id="`${id}-panel-${c.id}`" :key="c.id" role="tabpanel" :hidden="c.id !== open?.id" :aria-labelledby="`${id}-${c.id}`"><slot v-if="seen.has(c.id)" :child="c" /></div>
  </div>
</template>
