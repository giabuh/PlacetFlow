<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Everything one step can be told, edited in place: the same in a card of the list and in the panel beside the drawing. First the
     question the step is about, then where every answer leads, then what is rarely needed. Only a form and a rule table get a dialog. -->
<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, type Component, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiField from '../../../ui/UiField.vue'
import { input, textarea } from '../../../ui/classes.ts'
import ApprovalForm from '../forms/ApprovalForm.vue'
import BranchForm from '../forms/BranchForm.vue'
import EndForm from '../forms/EndForm.vue'
import IssueForm from '../forms/IssueForm.vue'
import LookupForm from '../forms/LookupForm.vue'
import PluginPanel from '../forms/PluginPanel.vue'
import ReviseForm from '../forms/ReviseForm.vue'
import RuleForm from '../forms/RuleForm.vue'
import ScreeningForm from '../forms/ScreeningForm.vue'
import SenderForm from '../forms/SenderForm.vue'
import TimerEditor from '../forms/TimerEditor.vue'
import WritePanel from '../forms/WritePanel.vue'
import { formProps, type FocusTarget } from '../forms/form-props.ts'
import { titleOf } from '../model/blocks.ts'
import { TIMER_KINDS } from '../model/contract.ts'
import { valueNamer } from '../model/labels.ts'
import { labelCtx, labelsFor } from '../model/label-ctx.ts'
import { stepSentences } from '../model/step-view.ts'
import { withNames } from '../model/step-name.ts'
import { withJoins } from '../model/step-ops.ts'
import { cleanOps } from '../model/text.ts'
import type { GraphOp, NodeKind } from '../model/types.ts'
import RuleCards from './RuleCards.vue'
import WaySelect from './WaySelect.vue'

const props = defineProps({ ...formProps, aiCriteria: { type: Array as PropType<string[]>, default: () => [] } })
const emit = defineEmits(['ops'])
const FORM: Partial<Record<NodeKind, Component>> = {
  start: SenderForm, approval: ApprovalForm, approvalTask: ApprovalForm, staff: ApprovalForm, revise: ReviseForm, end: EndForm, lookup: LookupForm,
  screening: ScreeningForm, issue: IssueForm, issueTask: IssueForm, branch: BranchForm, write: WritePanel, plugin: PluginPanel,
}
const out = (ops: GraphOp[]) => emit('ops', withNames(props.graph, withJoins(props.graph, cleanOps(ops)), props.catalog))
const set = (path: string, value: unknown) => out([{ op: 'setProps', id: props.node.id, path, value }])
const body = computed(() => ({ graph: props.graph, node: props.node, catalog: props.catalog, findings: props.findings, dataMap: props.dataMap, userRoles: props.userRoles, ...(props.node.kind === 'screening' && { aiCriteria: props.aiCriteria }) }))
// A case says where it leads inside its own box.
const ways = computed(() => (stepSentences(props.graph, props.catalog).get(props.node.id)?.ways ?? []).filter((w) => props.node.kind !== 'branch' || w.port === 'timer'))
const table = computed(() => (props.node.kind === 'rule' ? props.graph.tables.find((x) => x.key === (props.node.props as { table: string }).table) : undefined))

const target = shallowRef<FocusTarget | null>(null)
const rules = ref(false)
const more = ref(!!(props.node.doc || (props.node.timer && props.node.kind !== 'screening')))
const root = ref<HTMLElement | null>(null)
const nameBox = ref<HTMLInputElement | null>(null)
const form = ref<{ openSetup?: (target?: FocusTarget | null) => void } | null>(null)
const timer = ref<{ focus?: (part?: string) => void } | null>(null)
let seq = 0
// Leads to the place a finding speaks of; without one, to the first question of the step.
async function openSetup(focus: FocusTarget | null = null) {
  if (focus?.kind === 'name') { more.value = true; await nextTick(); nameBox.value?.focus?.(); return }
  if (focus?.port) { const way = document.getElementById(`i-way-${focus.port}`); way?.scrollIntoView?.({ block: 'center' }); way?.focus?.(); return }
  if (focus?.kind === 'timer') { more.value = true; await nextTick(); timer.value?.focus?.(focus.focusPart); return }
  const { kind } = props.node
  const first: FocusTarget | null = kind === 'branch' ? { kind: 'branch', focusPart: 'add' } : kind === 'approval' || kind === 'approvalTask' || kind === 'staff' ? { kind: 'approval', section: 'groups' } : kind === 'issue' || kind === 'issueTask' ? { kind: 'issue' } : null
  target.value = focus ?? first ? { ...(focus ?? first), _seq: ++seq } : null
  if (kind === 'rule') { rules.value = true; return }
  await nextTick()
  if (kind !== 'start' || focus) form.value?.openSetup?.(target.value)
  if (!target.value) root.value?.querySelector?.<HTMLElement>('button:not(:disabled), input:not(:disabled), select, textarea')?.focus()
}
defineExpose({ openSetup })
</script>

<template>
  <div ref="root" class="flex min-w-0 flex-col gap-5">
    <div v-if="node.kind === 'rule'" class="flex flex-col items-start gap-3">
      <RuleCards v-if="table" class="w-full" :table="table" :label-of="labelsFor(graph, catalog)" :name-of="valueNamer(graph, labelCtx(catalog))" />
      <p v-else class="text-body text-fog">Bảng quy tắc của bước này không còn.</p>
      <UiButton id="i-edit-rule" icon="pencil" @click="openSetup()">Sửa quy tắc</UiButton>
      <UiDialog full info :open="rules" :title="node.name || titleOf(node.kind)" @close="(rules = false, target = null)">
        <RuleForm v-if="rules" v-bind="body" :focus-target="target" @ops="out($event)" />
      </UiDialog>
    </div>
    <component :is="FORM[node.kind]" v-else ref="form" v-bind="body" :focus-target="['start', 'write', 'plugin', 'end'].includes(node.kind) ? undefined : target" @ops="out($event)" />
    <div v-if="ways.length" class="flex flex-col gap-3">
      <WaySelect v-for="w in ways" :key="w.port" :graph="graph" :node="node.id" :port="w.port" :when="w.when" @ops="out($event)" />
    </div>
    <UiDisclosure v-model:open="more" :summary="TIMER_KINDS.has(node.kind) ? 'Tên bước, thời hạn và ghi chú' : 'Tên bước và ghi chú'">
      <div class="flex flex-col gap-4">
        <UiField id="i-name" label="Tên bước">
          <input id="i-name" ref="nameBox" :class="input" maxlength="200" :value="node.name" @change="set('name', ($event.target as HTMLInputElement).value)" />
        </UiField>
        <TimerEditor v-if="TIMER_KINDS.has(node.kind)" ref="timer" :graph="graph" :node="node" @ops="out($event)" />
        <UiField id="i-doc" label="Ghi chú cho người sửa sau">
          <textarea id="i-doc" :class="textarea" rows="2" maxlength="2000" :value="node.doc" @change="set('doc', ($event.target as HTMLTextAreaElement).value)"></textarea>
        </UiField>
      </div>
    </UiDisclosure>
  </div>
</template>
