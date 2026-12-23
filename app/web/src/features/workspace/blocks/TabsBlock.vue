<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Each child is one tab, named by its own title. A tab is drawn when first opened and then kept, so a
     half-filled form survives a look at another tab and unseen ones ask the server nothing. The tab strip stays usable while designing, so every tab can be reached. -->
<script setup lang="ts">
import { computed, inject, reactive, ref, useId, watch } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { VALUES, usePage } from '../context.ts'
import { shows } from '../layout.ts'
import { findBlock } from '../shape.ts'
import UiTabs from '../../../ui/UiTabs.vue'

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
</script>

<template>
  <div>
    <h2 v-if="block.title" class="mb-3 font-display text-heading font-bold wrap-anywhere">{{ block.title }}</h2>
    <UiTabs :id="id" :model-value="open?.id ?? ''" :label="block.title || 'Các thẻ'" class="mb-3" :items="tabs.map((c, i) => ({ id: c.id, label: c.title || `Thẻ ${i + 1}` }))" @update:model-value="chosen = $event" />
    <div v-for="c in tabs" :id="`${id}-panel-${c.id}`" :key="c.id" role="tabpanel" :hidden="c.id !== open?.id" :aria-labelledby="`${id}-tab-${c.id}`"><slot v-if="seen.has(c.id)" :child="c" /></div>
  </div>
</template>
