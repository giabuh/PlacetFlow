<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The selected block's panel: its name and note, then Thiết lập (the kind's form), Dữ liệu and Lỗi. Changes leave as graph ops. -->
<script setup>
import { computed, ref } from 'vue'
import { T } from '../../../core/terms.js'
import { canvasNoteText } from '../model/assistant.js'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.js'
import { KIND_TITLE } from '../model/blocks.js'
import { cleanOps } from '../model/text.js'
import { TIMER_KINDS } from '../model/contract.js'
import ApprovalForm from '../forms/ApprovalForm.vue'
import BranchForm from '../forms/BranchForm.vue'
import EndForm from '../forms/EndForm.vue'
import IssueForm from '../forms/IssueForm.vue'
import LookupForm from '../forms/LookupForm.vue'
import ReviseForm from '../forms/ReviseForm.vue'
import RuleForm from '../forms/RuleForm.vue'
import ScreeningForm from '../forms/ScreeningForm.vue'
import StartForm from '../forms/StartForm.vue'
import TimerEditor from '../forms/TimerEditor.vue'
import { formProps } from '../forms/form-props.js'
import FindingActions from './FindingActions.vue'
import { ackKey } from '../model/fixes.js'
import { blockData, labelOf, reviewerSees } from '../model/data-view.js'

const props = defineProps({ ...formProps, assistantNotes: { type: Array, default: () => [] }, acknowledged: { type: Object, default: () => new Set() }, aiCriteria: { type: Array, default: () => [] } })
const emit = defineEmits(['ops', 'close', 'fix', 'ack', 'pick-variable'])
const FORM = {
  start: StartForm, approval: ApprovalForm, approvalTask: ApprovalForm, staff: ApprovalForm, revise: ReviseForm, end: EndForm,
  lookup: LookupForm, screening: ScreeningForm, issue: IssueForm, issueTask: IssueForm, rule: RuleForm, branch: BranchForm,
}
const tab = ref('set')
const dataMap = computed(() => props.dataMap ?? {})
const out = (ops) => emit('ops', cleanOps(ops))
const mine = computed(() => (props.findings ?? []).filter((f) => f.node === props.node.id && !props.acknowledged.has(ackKey(f))))
const notes = computed(() => (props.assistantNotes ?? []).filter((n) => n.node === props.node.id))
const TABS = computed(() => [{ id: 'set', name: 'Thiết lập' }, { id: 'data', name: 'Dữ liệu' }, { id: 'err', name: `Lỗi (${mine.value.length})` }])
const data = computed(() => blockData(dataMap.value, props.node.id))
const personal = (name) => dataMap.value[name]?.personal
const seen = computed(() => (props.node.kind === 'approval' || props.node.kind === 'approvalTask' ? reviewerSees(props.graph, dataMap.value, props.node.id) : null))
const setProps = (path, value) => out([{ op: 'setProps', id: props.node.id, path, value }])
</script>

<template>
  <aside class="flex min-w-0 flex-col gap-3" :aria-label="KIND_TITLE[node.kind]">
    <div class="flex items-center justify-between gap-2">
      <h2 class="min-w-0 text-title font-semibold wrap-anywhere">{{ KIND_TITLE[node.kind] }}</h2>
      <UiButton id="i-close" size="sm" aria-label="Đóng bảng thiết lập" @click="emit('close')">×</UiButton>
    </div>
    <UiField id="i-name" label="Tên bước">
      <input id="i-name" :class="control" maxlength="200" :value="node.name" @change="setProps('name', $event.target.value)" />
    </UiField>
    <UiField id="i-doc" label="Ghi chú">
      <textarea id="i-doc" :class="area" rows="2" maxlength="2000" :value="node.doc" @change="setProps('doc', $event.target.value)"></textarea>
    </UiField>
    <div role="tablist" aria-label="Bảng thiết lập" class="flex gap-2">
      <button v-for="x in TABS" :id="`i-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id" :aria-controls="`i-panel-${x.id}`"
        class="h-9 cursor-pointer rounded-button border px-3 text-body font-medium"
        :class="tab === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'" @click="tab = x.id">
        {{ x.name }}
      </button>
    </div>
    <div id="i-panel-set" role="tabpanel" aria-labelledby="i-tab-set" :hidden="tab !== 'set'" class="flex min-w-0 flex-col gap-4">
      <component :is="FORM[node.kind]" :graph="graph" :node="node" :catalog="catalog" :findings="mine" :data-map="dataMap" :user-roles="userRoles"
        v-bind="node.kind === 'screening' ? { aiCriteria } : {}" @ops="out($event)" />
      <TimerEditor v-if="TIMER_KINDS.has(node.kind)" :graph="graph" :node="node" @ops="out($event)" />
    </div>
    <div id="i-panel-data" role="tabpanel" aria-labelledby="i-tab-data" :hidden="tab !== 'data'" class="flex min-w-0 flex-col gap-3">
      <section v-for="part in [{ id: 'out', title: 'Khối này tạo ra:', list: data.produces }, { id: 'in', title: 'Khối này dùng:', list: data.uses }]" :key="part.id">
        <h3 class="text-small font-semibold">{{ part.title }}</h3>
        <p v-if="!part.list.length" class="text-small text-fog">Không có.</p>
        <ul v-else class="mt-1 flex flex-wrap gap-1">
          <li v-for="name in part.list" :key="name">
            <button :id="`i-var-${part.id}-${name}`" type="button" class="cursor-pointer rounded-button border px-2 py-0.5 text-small hover:bg-paper"
              :class="part.id === 'out' ? 'border-green bg-green-tint' : 'border-blue bg-blue-tint'" @click="emit('pick-variable', name)">
              {{ name }}<span v-if="personal(name)" class="ml-1" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân">🔒</span>
            </button>
          </li>
        </ul>
      </section>
      <section v-if="seen">
        <h3 class="text-small font-semibold">{{ T('nguoiDuyet') }} sẽ thấy:</h3>
        <p v-if="!seen.length" class="text-small text-fog">Chưa có gì.</p>
        <ul v-else class="mt-1 flex flex-col gap-1"><li v-for="name in seen" :key="name" class="text-body">{{ labelOf(graph, catalog, name) }}</li></ul>
      </section>
    </div>
    <div id="i-panel-err" role="tabpanel" aria-labelledby="i-tab-err" :hidden="tab !== 'err'" class="min-w-0">
      <p v-if="!mine.length" class="text-small text-fog">Khối này không có lỗi.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="(f, i) in mine" :key="i" class="flex flex-col items-start gap-1 text-body" :class="f.severity === 'error' ? 'text-red-deep' : 'text-charcoal'">
          {{ f.message }}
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
