<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The selected block's panel beside the drawing: what it is and says, then the same editor as a card of the list of steps, the data
     it reads and makes, and what is left to do. Changes leave as graph ops. -->
<script setup lang="ts">
import { computed, nextTick, ref, type PropType } from 'vue'
import { T } from '../../../core/terms.ts'
import { canvasNoteText } from '../model/assistant.ts'
import { blockFacts } from '../model/block-facts.ts'
import { TILE } from '../model/tile-tones.ts'
import UiTabs from '../../../ui/UiTabs.vue'
import UiIconButton from '../../../ui/UiIconButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import { KIND_SVG, titleOf } from '../model/blocks.ts'
import type { CanvasAssistantNote } from '../model/types.ts'
import { tidy } from '../model/step-ops.ts'
import { stepSentences } from '../model/step-view.ts'
import type { BlockFacts } from './types.ts'
import StepEditor from './StepEditor.vue'
import { formProps, type FocusTarget } from '../forms/form-props.ts'
import FindingActions from './FindingActions.vue'
import { ackKey } from '../model/fixes.ts'
import { blockData, isSystem, labelOf, reviewerSees } from '../model/data-view.ts'

const props = defineProps({
  ...formProps,
  assistantNotes: { type: Array as PropType<CanvasAssistantNote[]>, default: () => [] },
  acknowledged: { type: Object as PropType<Set<string>>, default: () => new Set() },
  aiCriteria: { type: Array as PropType<string[]>, default: () => [] }
})
const emit = defineEmits(['ops', 'close', 'fix', 'ack', 'pick-variable'])
const tab = ref('set')
const editor = ref<{ openSetup: (target?: FocusTarget | null) => Promise<void> } | null>(null)
async function openSetup(target: FocusTarget | null = null) {
  tab.value = 'set'
  await nextTick()
  await editor.value?.openSetup(target)
}
defineExpose({ openSetup })
const said = computed(() => stepSentences(props.graph, props.catalog).get(props.node.id))
const unconnected = computed(() => props.node.kind !== 'start' && !props.graph.edges.some((e) => e.target === props.node.id))
const dataMap = computed(() => props.dataMap ?? {})
const mine = computed(() => (props.findings ?? []).filter((f) => f.node === props.node.id && !props.acknowledged.has(ackKey(f))))
const notes = computed(() => (props.assistantNotes ?? []).filter((n) => n.node === props.node.id))
const TABS = computed(() => [{ id: 'set', name: 'Thiết lập' }, { id: 'data', name: 'Dữ liệu' }, { id: 'err', name: `Cần làm (${mine.value.length})` }])
const data = computed((): { produces: string[]; uses: string[] } => blockData(dataMap.value, props.node.id))
const personal = (name: string) => dataMap.value[name]?.personal
const split = (list: string[]) => ({ user: list.filter((n) => !isSystem(props.graph, n)), system: list.filter((n) => isSystem(props.graph, n)) })
const facts = computed((): BlockFacts => blockFacts(props.node, props.graph, { catalog: props.catalog, dataMap: dataMap.value, findings: mine.value }) as BlockFacts)
const seen = computed((): string[] | null => (props.node.kind === 'approval' || props.node.kind === 'approvalTask' ? reviewerSees(props.graph, dataMap.value, props.node.id, props.catalog) : null))
</script>

<template>
  <aside class="flex min-w-0 flex-col gap-3" :aria-label="titleOf(node.kind)">
    <header class="sticky -top-4 z-10 -mx-4 -mt-4 flex flex-col gap-2 border-b border-ash bg-canvas px-4 pt-4">
      <div class="flex items-start gap-2.5">
        <span class="grid size-9 flex-none place-items-center rounded-lg" :class="TILE[facts.tile] ?? TILE.data">
          <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="KIND_SVG[facts.icon]" />
        </span>
        <div class="min-w-0 flex-1">
          <h2 id="i-name-text" class="line-clamp-2 min-w-0 text-title font-semibold text-charcoal wrap-anywhere">{{ node.name || titleOf(node.kind) }}</h2>
          <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-micro text-fog">
            <span>{{ facts.kind }}</span>
            <span v-if="facts.badges.warnings" class="inline-flex items-center gap-1 rounded-pill bg-amber-tint px-1.5 font-semibold text-amber"><UiIcon name="triangle-alert" class="size-3.5" />{{ facts.badges.warnings }} lưu ý</span>
            <span v-if="facts.badges.errors" class="rounded-pill bg-amber-tint px-1.5 font-semibold text-amber">Còn {{ facts.badges.errors }} mục cần làm</span>
            <span v-if="facts.badges.personal" class="inline-flex items-center gap-1 rounded-pill bg-paper px-1.5 font-semibold text-steel"><UiIcon name="lock" class="size-3.5" />Dữ liệu cá nhân</span>
          </div>
        </div>
        <UiIconButton id="i-close" icon="x" label="Đóng bảng thiết lập" size="sm" @click="emit('close')" />
      </div>
      <p v-if="unconnected" id="i-unconnected" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-small text-amber">
        Chưa bước nào dẫn tới bước này. Kéo một đường nối thả lên khối này, hoặc kéo khối thả lên một đường nối.
      </p>
      <UiTabs id="i" v-model="tab" label="Bảng thiết lập" :items="TABS.map((x) => ({ id: x.id, label: x.name }))" />
    </header>
    <div id="i-panel-set" role="tabpanel" aria-labelledby="i-tab-set" :hidden="tab !== 'set'" class="flex min-w-0 flex-col gap-4">
      <p v-if="said" id="i-said" class="text-body text-slate wrap-anywhere">{{ said.text }}</p>
      <StepEditor ref="editor" :graph="graph" :node="node" :catalog="catalog" :findings="mine" :data-map="dataMap" :user-roles="userRoles" :ai-criteria="aiCriteria" @ops="emit('ops', tidy(graph, $event))" />
      <section v-if="seen" class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ T('nguoiDuyet') }} sẽ thấy</h3>
        <p v-if="!seen.length" class="text-small text-fog">Chưa có gì.</p>
        <ul v-else class="flex flex-wrap gap-1.5"><li v-for="name in seen" :key="name" class="max-w-full rounded-md border border-ash bg-row-hover px-2 text-small text-slate wrap-anywhere">{{ labelOf(graph, catalog, name) }}</li></ul>
      </section>
    </div>
    <div id="i-panel-data" role="tabpanel" aria-labelledby="i-tab-data" :hidden="tab !== 'data'" class="flex min-w-0 flex-col gap-3">
      <section v-for="part in [{ id: 'out', title: 'Bước này tạo ra:', list: data.produces }, { id: 'in', title: 'Bước này dùng:', list: data.uses }]" :key="part.id">
        <h3 class="text-small font-semibold">{{ part.title }}</h3>
        <p v-if="!part.list.length" class="text-small text-fog">Không có.</p>
        <template v-else>
          <ul v-if="split(part.list).user.length" class="mt-1 flex flex-wrap gap-1">
            <li v-for="name in split(part.list).user" :key="name">
              <button :id="`i-var-${part.id}-${name}`" type="button" class="cursor-pointer rounded-button border px-2 py-0.5 text-small hover:bg-paper"
                :class="part.id === 'out' ? 'border-green bg-green-tint' : 'border-blue bg-blue-tint'" @click="emit('pick-variable', name)">
                {{ labelOf(graph, catalog, name) }}<span v-if="personal(name)" role="img" class="ml-1 inline-block align-middle" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân"><UiIcon name="lock" class="size-3.5" /></span>
              </button>
            </li>
          </ul>
          <UiDisclosure v-if="split(part.list).system.length" class="mt-1">
            <template #summary>Hệ thống tự ghi ({{ split(part.list).system.length }})</template>
            <ul class="mt-1 flex flex-wrap gap-1">
              <li v-for="name in split(part.list).system" :key="name">
                <button :id="`i-var-${part.id}-${name}`" type="button" class="cursor-pointer rounded-button border px-2 py-0.5 text-small hover:bg-paper"
                  :class="part.id === 'out' ? 'border-green bg-green-tint' : 'border-blue bg-blue-tint'" @click="emit('pick-variable', name)">
                  {{ labelOf(graph, catalog, name) }}<span v-if="personal(name)" role="img" class="ml-1 inline-block align-middle" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân"><UiIcon name="lock" class="size-3.5" /></span>
                </button>
              </li>
            </ul>
          </UiDisclosure>
        </template>
      </section>
    </div>
    <div id="i-panel-err" role="tabpanel" aria-labelledby="i-tab-err" :hidden="tab !== 'err'" class="min-w-0">
      <p v-if="!mine.length" class="flex flex-col items-center gap-2 py-8 text-small text-fog"><span class="grid size-9 place-items-center rounded-full bg-green-tint text-green" aria-hidden="true"><UiIcon name="check" /></span>Bước này không còn việc nào.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="(f, i) in mine" :key="i" class="flex flex-col items-start gap-1.5 rounded-card border border-ash bg-canvas px-3 py-2.5 text-small text-charcoal">
          <p class="flex items-start gap-2"><UiIcon name="triangle-alert" class="mt-0.25 text-amber" />{{ f.message }}</p>
          <FindingActions :id-prefix="`i-err-${i}`" :finding="f" :graph="graph" :user-roles="userRoles" :catalog="catalog" @fix="emit('fix', $event)" @ack="emit('ack', $event)" />
        </li>
      </ul>
      <section v-if="notes.length" class="mt-3">
        <h3 class="text-small font-semibold text-violet">Trợ lý ghi chú</h3>
        <ul class="mt-1 flex flex-col gap-1"><li v-for="(n, i) in notes" :key="i" class="text-body">{{ canvasNoteText(n) }}</li></ul>
      </section>
    </div>
  </aside>
</template>
