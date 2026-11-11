<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The selected block's panel: its name and note, then Thiết lập (the kind's form), Dữ liệu and Lỗi. Changes leave as graph ops. -->
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { T, t } from '../../../core/terms.js'
import { canvasNoteText } from '../model/assistant.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.js'
import { titleOf } from '../model/blocks.js'
import { UNNAMED_FIELD, valueNamer } from '../model/labels.js'
import { KINDS } from '../model/form-fields.js'
import { cleanOps } from '../model/text.js'
import { TIMER_KINDS } from '../model/contract.js'
import ApprovalPanel from '../forms/ApprovalPanel.vue'
import BranchPanel from '../forms/BranchPanel.vue'
import EndForm from '../forms/EndForm.vue'
import IssuePanel from '../forms/IssuePanel.vue'
import LookupPanel from '../forms/LookupPanel.vue'
import RevisePanel from '../forms/RevisePanel.vue'
import RuleOverview from '../forms/RuleOverview.vue'
import RuleForm from '../forms/RuleForm.vue'
import ScreeningPanel from '../forms/ScreeningPanel.vue'
import TimerEditor from '../forms/TimerEditor.vue'
import WritePanel from '../forms/WritePanel.vue'
import { formProps } from '../forms/form-props.js'
import FindingActions from './FindingActions.vue'
import FormBuilder from './FormBuilder.vue'
import { ackKey } from '../model/fixes.js'
import { labelsFor, labelCtx } from '../model/label-ctx.js'
import { blockData, isSystem, labelOf, reviewerSees } from '../model/data-view.js'

const props = defineProps({ ...formProps, assistantNotes: { type: Array, default: () => [] }, acknowledged: { type: Object, default: () => new Set() }, aiCriteria: { type: Array, default: () => [] }, openForm: { type: String, default: null } })
const emit = defineEmits(['ops', 'close', 'fix', 'ack', 'pick-variable', 'form-used'])
const FORM = {
  approval: ApprovalPanel, approvalTask: ApprovalPanel, staff: ApprovalPanel, revise: RevisePanel, end: EndForm,
  lookup: LookupPanel, screening: ScreeningPanel, issue: IssuePanel, issueTask: IssuePanel, rule: RuleForm, branch: BranchPanel, write: WritePanel,
}
// The rule block's popup (its table is read in the panel).
const expanded = ref(false)
// The name reads as text until the pencil is pressed.
const naming = ref(false)
const nameBox = ref(null)
const editName = async () => { naming.value = true; await nextTick(); nameBox.value?.focus?.() }
const tab = ref('set')
// A rule block is edited in the popup only; the panel shows its table to read.
const ruleTable = computed(() => (props.node.kind === 'rule' ? props.graph.tables.find((x) => x.key === props.node.props.table) : null))
const labelFor = computed(() => labelsFor(props.graph, props.catalog))
const valueFor = computed(() => valueNamer(props.graph, labelCtx(props.catalog)))
// The builder opens only when the screen asks for it (a click on the start block), never on a drag or keyboard selection.
const builder = ref(false)
watch(() => props.openForm, (id) => { if (id && id === props.node.id && props.node.kind === 'start') { builder.value = true; emit('form-used') } }, { immediate: true })
const unconnected = computed(() => props.node.kind !== 'start' && !props.graph.edges.some((e) => e.target === props.node.id))
const dataMap = computed(() => props.dataMap ?? {})
const out = (ops) => emit('ops', cleanOps(ops))
const mine = computed(() => (props.findings ?? []).filter((f) => f.node === props.node.id && !props.acknowledged.has(ackKey(f))))
const notes = computed(() => (props.assistantNotes ?? []).filter((n) => n.node === props.node.id))
const TABS = computed(() => [{ id: 'set', name: 'Thiết lập' }, { id: 'data', name: 'Dữ liệu' }, { id: 'err', name: `Lỗi (${mine.value.length})` }])
const data = computed(() => blockData(dataMap.value, props.node.id))
const personal = (name) => dataMap.value[name]?.personal
const split = (list) => ({ user: list.filter((n) => !isSystem(props.graph, n)), system: list.filter((n) => isSystem(props.graph, n)) })
const seen = computed(() => (props.node.kind === 'approval' || props.node.kind === 'approvalTask' ? reviewerSees(props.graph, dataMap.value, props.node.id) : null))
const bodyProps = computed(() => ({ graph: props.graph, node: props.node, catalog: props.catalog, findings: mine.value, dataMap: dataMap.value, userRoles: props.userRoles, ...(props.node.kind === 'screening' ? { aiCriteria: props.aiCriteria } : {}) }))
const setProps = (path, value) => out([{ op: 'setProps', id: props.node.id, path, value }])
</script>

<template>
  <aside class="flex min-w-0 flex-col gap-3" :aria-label="titleOf(node.kind)">
    <div class="flex items-center justify-between gap-2">
      <h2 class="min-w-0 text-title font-semibold wrap-anywhere">{{ titleOf(node.kind) }}</h2>
      <UiButton id="i-close" size="sm" aria-label="Đóng bảng thiết lập" @click="emit('close')">×</UiButton>
    </div>
    <p v-if="unconnected" id="i-unconnected" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-body text-amber">
      Khối này chưa nối vào luồng. Kéo từ một cổng ⊕ tới khối này, hoặc kéo khối thả lên một dây.
    </p>
    <UiField v-if="naming" id="i-name" label="Tên bước">
      <input id="i-name" ref="nameBox" :class="control" maxlength="200" :value="node.name" @change="setProps('name', $event.target.value)"
        @keydown.enter="$event.target.blur()" @keydown.esc.stop="($event.target.value = node.name, naming = false)" @blur="naming = false" />
    </UiField>
    <div v-else class="flex min-w-0 flex-col gap-1.5">
      <span class="text-small font-semibold">Tên bước</span>
      <div class="flex items-center gap-2">
        <p id="i-name-text" class="min-w-0 text-body wrap-anywhere" :class="node.name ? '' : 'text-fog'">{{ node.name || titleOf(node.kind) }}</p>
        <UiButton id="i-name-edit" size="sm" aria-label="Sửa tên bước" @click="editName">✎</UiButton>
      </div>
    </div>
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
      <div v-if="node.kind === 'start'" class="flex flex-col gap-2">
        <h3 class="text-small font-semibold">{{ `Biểu mẫu ${t('nguoiGui')}` }}</h3>
        <ul class="flex flex-col gap-1 text-body">
          <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span></li>
        </ul>
        <div><UiButton id="i-open-builder" variant="primary" @click="builder = true">Mở trình tạo biểu mẫu</UiButton></div>
        <FormBuilder :open="builder" :graph="graph" :node="node" :findings="mine" @ops="out($event)" @close="builder = false" />
      </div>
      <template v-else-if="node.kind === 'rule'">
        <template v-if="!expanded">
          <RuleOverview v-if="ruleTable" :table="ruleTable" :label-of="labelFor" :name-of="valueFor" />
          <p v-else class="text-body text-fog">Bảng luật của khối này không còn.</p>
          <div><UiButton id="i-edit-rule" variant="primary" @click="expanded = true">Sửa quy tắc</UiButton></div>
        </template>
      </template>
      <template v-else>
        <component :is="FORM[node.kind]" v-bind="bodyProps" @ops="out($event)" />
      </template>
      <TimerEditor v-if="TIMER_KINDS.has(node.kind)" :graph="graph" :node="node" @ops="out($event)" />
    </div>
    <div id="i-panel-data" role="tabpanel" aria-labelledby="i-tab-data" :hidden="tab !== 'data'" class="flex min-w-0 flex-col gap-3">
      <section v-for="part in [{ id: 'out', title: 'Khối này tạo ra:', list: data.produces }, { id: 'in', title: 'Khối này dùng:', list: data.uses }]" :key="part.id">
        <h3 class="text-small font-semibold">{{ part.title }}</h3>
        <p v-if="!part.list.length" class="text-small text-fog">Không có.</p>
        <template v-else>
          <ul v-if="split(part.list).user.length" class="mt-1 flex flex-wrap gap-1">
            <li v-for="name in split(part.list).user" :key="name">
              <button :id="`i-var-${part.id}-${name}`" type="button" class="cursor-pointer rounded-button border px-2 py-0.5 text-small hover:bg-paper"
                :class="part.id === 'out' ? 'border-green bg-green-tint' : 'border-blue bg-blue-tint'" @click="emit('pick-variable', name)">
                {{ labelOf(graph, catalog, name) }}<span v-if="personal(name)" class="ml-1" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân">🔒</span>
              </button>
            </li>
          </ul>
          <details v-if="split(part.list).system.length" class="mt-1">
            <summary class="cursor-pointer text-small text-fog">Hệ thống tự ghi ({{ split(part.list).system.length }})</summary>
            <ul class="mt-1 flex flex-wrap gap-1">
              <li v-for="name in split(part.list).system" :key="name">
                <button :id="`i-var-${part.id}-${name}`" type="button" class="cursor-pointer rounded-button border px-2 py-0.5 text-small hover:bg-paper"
                  :class="part.id === 'out' ? 'border-green bg-green-tint' : 'border-blue bg-blue-tint'" @click="emit('pick-variable', name)">
                  {{ labelOf(graph, catalog, name) }}<span v-if="personal(name)" class="ml-1" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân">🔒</span>
                </button>
              </li>
            </ul>
          </details>
        </template>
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
    <UiDialog full info :open="expanded" :title="node.name || titleOf(node.kind)" @close="expanded = false">
      <RuleForm v-if="expanded" v-bind="bodyProps" @ops="out($event)" />
    </UiDialog>
  </aside>
</template>
