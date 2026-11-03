<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The designer's side column: the errors that remain and the diagram under one tab, Chạy thử (the slot) under the other. The slot
     stays mounted under the hidden tab, so what Chạy thử holds survives a switch. -->
<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import FlowDiagram from '../../ui/FlowDiagram.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({
  graph: Object, graphOld: Boolean, errors: { type: Array, default: () => [] },
  stepNames: { type: Array, default: () => [] }, pending: Boolean,
})
const emit = defineEmits(['select'])
const tab = ref('diagram')
const fit = ref(false)
const heading = ref(null)
// Read once: it is a default for a person who can flip it, not a thing to chase on resize.
onMounted(() => { if (typeof window !== 'undefined') fit.value = window.matchMedia('(min-width: 1100px)').matches })
const TABS = [{ id: 'diagram', name: 'Sơ đồ' }, { id: 'try', name: 'Chạy thử' }]
const stepped = computed(() => props.errors.filter((e) => e.step))
const general = computed(() => props.errors.filter((e) => !e.step))
async function showErrors() {
  tab.value = 'diagram'
  await nextTick()
  heading.value?.focus()
}
defineExpose({ showErrors })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
    <div role="tablist" aria-label="Bên cạnh biểu mẫu" class="flex gap-2">
      <button v-for="x in TABS" :id="`d-side-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id" :aria-controls="`d-side-${x.id}`"
        class="h-9 cursor-pointer rounded-button border px-3 text-body font-medium"
        :class="tab === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="tab = x.id">
        {{ x.name }}
      </button>
    </div>
    <div id="d-side-diagram" role="tabpanel" aria-labelledby="d-side-tab-diagram" :hidden="tab !== 'diagram'" class="flex min-w-0 flex-col gap-3">
      <section v-if="errors.length" aria-labelledby="d-side-errors">
        <h3 id="d-side-errors" ref="heading" tabindex="-1" class="text-body font-semibold">Còn {{ errors.length }} lỗi</h3>
        <ul class="mt-2 flex flex-col gap-1">
          <li v-for="e in stepped" :key="`${e.step}|${e.field}|${e.message}`">
            <button type="button" class="cursor-pointer text-left text-body text-red-deep hover:underline" @click="emit('select', e.step)">Bước {{ e.step }} · {{ stepNames[e.step - 1] }}: {{ e.message }}</button>
          </li>
        </ul>
        <template v-if="general.length">
          <h4 class="mt-2 text-small font-semibold text-fog">Chung</h4>
          <ul class="mt-1 flex flex-col gap-1">
            <li v-for="e in general" :key="`${e.field}|${e.message}`" class="text-body text-red-deep">{{ e.message }}</li>
          </ul>
        </template>
      </section>
      <template v-if="graph">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p v-if="graphOld" class="text-small text-fog">Sơ đồ của lần hợp lệ gần nhất</p>
          <UiButton class="ml-auto" size="sm" :aria-pressed="fit" @click="fit = !fit">{{ fit ? 'Kích thước thật' : 'Vừa khung' }}</UiButton>
        </div>
        <FlowDiagram :graph="graph" direction="down" :fit="fit" toggle />
      </template>
      <p v-else-if="!errors.length && pending" class="text-small text-fog">Đang kiểm tra…</p>
      <p v-else-if="!errors.length" class="text-small text-fog">Chưa có sơ đồ.</p>
    </div>
    <div id="d-side-try" role="tabpanel" aria-labelledby="d-side-tab-try" :hidden="tab !== 'try'" class="min-w-0">
      <slot name="try" />
    </div>
  </div>
</template>
