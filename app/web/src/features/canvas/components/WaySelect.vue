<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Khi Duyệt, chuyển tới [ ]": where one way out of a step leads, chosen from a list, so nobody has to draw a line. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, type PropType } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { toast } from '../../../ui/toast.ts'
import { addStepOps, targetOf, setWayOps } from '../model/step-ops.ts'
import { caseOf, wayChoices, wayLabel, wayWhen } from '../model/step-view.ts'
import type { CanvasGraph } from '../model/types.ts'
import AddStep from './AddStep.vue'
import { STEPS } from './steps-context.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  node: { type: String, required: true },
  port: { type: String, required: true },
  when: { type: String, required: true },
  // Inside a case the words before are already on the screen.
  label: { type: String, default: '' },
})
const emit = defineEmits(['ops'])
const id = computed(() => `i-way-${props.port}`)
const way = computed(() => ({ source: props.node, port: props.port }))
const several = computed(() => props.graph.edges.filter((e) => e.source === props.node && e.port === props.port).length > 1)
// The place meant is often a step that does not exist yet: the same chooser as "Thêm bước" opens here.
const NEW = 'new'
const adding = ref(false)
const steps = inject(STEPS, null) // the list opens the new step; beside the drawing it is only joined
const where = computed(() => { const when = steps?.said.value.get(props.node)?.ways.find((w) => w.port === props.port)?.when; return when && when !== 'Xong' ? caseOf(wayWhen(when)) : undefined })
const options = computed(() => [...wayChoices(props.graph, props.node), { value: NEW, label: 'Thêm bước mới…' }])
const taken = computed(() => props.graph.nodes.filter((n) => n.kind === 'issue' || n.kind === 'issueTask').map(() => 'issue'))
function choose(to: string) {
  adding.value = to === NEW
  if (to !== NEW) emit('ops', setWayOps(props.graph, way.value, to))
}
async function close() { adding.value = false; await nextTick(); document.getElementById(id.value)?.focus() }
function add(kind: string) {
  adding.value = false
  if (steps) return steps.add([way.value], kind)
  try { emit('ops', addStepOps(props.graph, way.value, kind).ops) } catch (err) { toast({ title: (err as Error).message, tone: 'bad' }) }
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-3">
  <UiField :id="id" :label="label || wayLabel(when)" :error="several ? 'Đang nối tới nhiều nơi. Chọn lại một nơi.' : undefined">
    <UiSelect :id="id" :data-way="port" placeholder="Chọn bước tiếp theo" :options="options" :model-value="several ? '' : targetOf(graph, way) ?? ''" @update:model-value="choose" />
  </UiField>
  <AddStep v-if="adding" :id="`${id}-new`" open :where="where" :taken="taken" @toggle="close" @pick="add" />
  </div>
</template>
