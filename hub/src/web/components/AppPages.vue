<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The pages an application gives its employees, one at a time. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import { kindName } from '../../../../app/web/src/features/page-builder/catalog.ts'
import type { ApplicationView } from '../../worker/types.ts'
import BlockOutline from './BlockOutline.vue'

const props = defineProps({ app: { type: Object as PropType<ApplicationView>, required: true } })
const sel = ref(0)
const tabs = ref<HTMLElement[]>([])
const page = computed(() => props.app.pages[sel.value] ?? props.app.pages[0])
const audience = computed(() => page.value.audience.map((id) => props.app.slots.find((s) => s.id === id)?.label ?? id).join(', '))
watch(() => props.app, () => { sel.value = 0 })

async function key(e: KeyboardEvent) {
  const n = props.app.pages.length
  const to = ({ ArrowDown: (sel.value + 1) % n, ArrowRight: (sel.value + 1) % n, ArrowUp: (sel.value - 1 + n) % n, ArrowLeft: (sel.value - 1 + n) % n, Home: 0, End: n - 1 } as Record<string, number | undefined>)[e.key]
  if (to === undefined) return
  e.preventDefault()
  sel.value = to
  await nextTick()
  tabs.value[to]?.focus()
}
</script>

<template>
  <div class="grid min-w-0 gap-3 md:grid-cols-[220px_minmax(0,1fr)] md:items-start">
    <div role="tablist" aria-label="Trang của ứng dụng" class="flex min-w-0 gap-1.5 overflow-x-auto p-1 md:flex-col md:overflow-visible md:p-0" @keydown="key">
      <button v-for="(p, i) in app.pages" :key="p.id" ref="tabs" type="button" role="tab" :id="'trang-' + i" :aria-selected="page === p" aria-controls="trang-noi-dung" :tabindex="page === p ? 0 : -1"
        class="max-w-60 shrink-0 cursor-pointer rounded-button border px-3 py-2 text-left"
        :class="page === p ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-slate hover:bg-paper'" @click="sel = i">
        <span class="block truncate font-semibold md:whitespace-normal md:break-words">{{ p.title }}</span>
        <span class="block text-micro" :class="page === p ? 'text-blue-deep' : 'text-fog'">{{ p.generated ? 'Tạo từ quy trình' : 'Đã chỉnh riêng' }}</span>
      </button>
    </div>
    <div id="trang-noi-dung" role="tabpanel" :aria-labelledby="'trang-' + app.pages.indexOf(page)" tabindex="0" class="min-w-0 rounded-card border border-ash bg-paper-soft p-3">
      <h3 class="m-0 break-words font-display text-title font-semibold">{{ page.title }}</h3>
      <p class="mb-3 mt-0.5 break-words text-small text-fog">{{ kindName(page.kind) }}<template v-if="audience"> · Dành cho {{ audience }}</template></p>
      <BlockOutline v-if="page.blocks.length" :blocks="page.blocks" :registers="app.registers" />
      <p v-else class="m-0 py-6 text-center text-fog">Trang này chưa có nội dung.</p>
    </div>
  </div>
</template>
