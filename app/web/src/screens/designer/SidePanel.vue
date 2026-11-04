<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The designer's side column: the errors that remain and the diagram under one tab, Chạy thử (the slot) under the other. The slot
     stays mounted under the hidden tab, so what Chạy thử holds survives a switch. A dry-run answer (`trial`) brings the
     diagram tab forward and walks the path on the diagram, with the outcome in a card above it. -->
<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import FlowDiagram from '../../ui/FlowDiagram.vue'
import UiButton from '../../ui/UiButton.vue'
import { walkPath } from '../../ui/flow-walk.js'
import { T } from '../../terms.js'

const props = defineProps({
  graph: Object, graphOld: Boolean, errors: { type: Array, default: () => [] },
  stepNames: { type: Array, default: () => [] }, pending: Boolean,
  trial: { type: Object, default: null },
})
const emit = defineEmits(['select', 'clear-trial'])
const tab = ref('diagram')
const fit = ref(false)
const heading = ref(null)
// Read once: it is a default for a person who can flip it, not a thing to chase on resize.
onMounted(() => { if (typeof window !== 'undefined') fit.value = window.matchMedia('(min-width: 1100px)').matches })
const TABS = [{ id: 'diagram', name: 'Sơ đồ' }, { id: 'try', name: 'Chạy thử' }]
const walk = computed(() => (props.trial ? walkPath(props.graph, props.trial.steps) : []))
const result = ref(null)
// A new answer: show it on the diagram and move focus to its heading, so a keyboard user lands on what changed.
watch(() => props.trial, async (answer) => {
  if (!answer) return
  tab.value = 'diagram'
  await nextTick()
  result.value?.focus()
})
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
      <section v-if="trial" class="rounded-card border border-blue-tint bg-blue-tint p-3.5" aria-labelledby="d-side-trial">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <h3 id="d-side-trial" ref="result" tabindex="-1" class="text-body font-semibold text-blue-deep">Kết quả chạy thử</h3>
          <div class="flex gap-2">
            <UiButton size="sm" @click="tab = 'try'">Đổi dữ liệu thử</UiButton>
            <UiButton size="sm" @click="emit('clear-trial')">Xóa kết quả</UiButton>
          </div>
        </div>
        <p class="mt-2 text-small">
          <span class="text-steel">Đi qua: </span>{{ trial.steps.map((s) => s.name).join(' → ') || 'không bước nào' }}
        </p>
        <p v-if="!trial.reasons.length" class="mt-1 text-small text-steel">Không có lý do nào được báo.</p>
        <template v-else>
          <p class="mt-1 text-small text-steel">{{ `${T('nguoiDuyet')} sẽ thấy các lý do:` }}</p>
          <ul class="mt-1 list-disc pl-5 text-small"><li v-for="r in trial.reasons" :key="r">{{ r }}</li></ul>
        </template>
        <details v-if="trial.defaulted.length" class="mt-1 text-small text-steel">
          <summary class="cursor-pointer">Dùng giá trị mặc định cho {{ trial.defaulted.length }} dữ liệu</summary>
          <p class="mt-1">{{ trial.defaulted.join(', ') }}</p>
        </details>
      </section>
      <template v-if="graph">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p v-if="graphOld" class="text-small text-fog">Sơ đồ của lần hợp lệ gần nhất</p>
          <UiButton class="ml-auto" size="sm" :aria-pressed="fit" @click="fit = !fit">{{ fit ? 'Kích thước thật' : 'Vừa khung' }}</UiButton>
        </div>
        <FlowDiagram :graph="graph" direction="down" :fit="fit" toggle :walk="walk" />
      </template>
      <p v-else-if="!errors.length && pending" class="text-small text-fog">Đang kiểm tra…</p>
      <p v-else-if="!errors.length" class="text-small text-fog">Chưa có sơ đồ.</p>
    </div>
    <div id="d-side-try" role="tabpanel" aria-labelledby="d-side-tab-try" :hidden="tab !== 'try'" class="min-w-0">
      <slot name="try" />
    </div>
  </div>
</template>
