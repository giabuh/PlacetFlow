<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The selected block's panel: its name and one Thiết lập button on top, then Tổng quan, Dữ liệu and Lỗi. The kind's dialog opens from the button
     or from outside (openSetup). Changes leave as graph ops. -->
<script setup>
import { computed, nextTick, ref } from 'vue'
import { T, t } from '../../../core/terms.js'
import { canvasNoteText } from '../model/assistant.js'
import { blockFacts } from '../model/block-facts.js'
import { TILE, TONE } from '../model/tile-tones.js'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.js'
import { KIND_SVG, titleOf } from '../model/blocks.js'
import { UNNAMED_FIELD, valueNamer } from '../model/labels.js'
import { KINDS } from '../model/form-fields.js'
import { cleanOps } from '../model/text.js'
import { rulesOf } from '../model/sentences.js'
import { TIMER_KINDS } from '../model/contract.js'
import ApprovalPanel from '../forms/ApprovalPanel.vue'
import BranchPanel from '../forms/BranchPanel.vue'
import EndForm from '../forms/EndForm.vue'
import IssuePanel from '../forms/IssuePanel.vue'
import LookupPanel from '../forms/LookupPanel.vue'
import RevisePanel from '../forms/RevisePanel.vue'
import RuleCards from './RuleCards.vue'
import RuleForm from '../forms/RuleForm.vue'
import ScreeningPanel from '../forms/ScreeningPanel.vue'
import TimerEditor from '../forms/TimerEditor.vue'
import { formProps } from '../forms/form-props.js'
import FindingActions from './FindingActions.vue'
import FormBuilder from './FormBuilder.vue'
import { ackKey } from '../model/fixes.js'
import { labelsFor, labelCtx } from '../model/label-ctx.js'
import { blockData, isSystem, labelOf, reviewerSees } from '../model/data-view.js'

const props = defineProps({ ...formProps, assistantNotes: { type: Array, default: () => [] }, acknowledged: { type: Object, default: () => new Set() }, aiCriteria: { type: Array, default: () => [] } })
const emit = defineEmits(['ops', 'close', 'fix', 'ack', 'pick-variable'])
const FORM = {
  approval: ApprovalPanel, approvalTask: ApprovalPanel, staff: ApprovalPanel, revise: RevisePanel, end: EndForm,
  lookup: LookupPanel, screening: ScreeningPanel, issue: IssuePanel, issueTask: IssuePanel, rule: RuleForm, branch: BranchPanel,
}
// The rule block's popup (its first rules are read in the panel).
const expanded = ref(false)
// The name reads as text until the pencil is pressed.
const naming = ref(false)
const nameBox = ref(null)
const editName = async () => { naming.value = true; await nextTick(); nameBox.value?.focus?.() }
const tab = ref('set')
// A rule block is edited in the popup only; the panel shows its first rules to read.
const ruleTable = computed(() => (props.node.kind === 'rule' ? props.graph.tables.find((x) => x.key === props.node.props.table) : null))
const ruleCount = computed(() => (ruleTable.value ? rulesOf(ruleTable.value).length : 0))
const labelFor = computed(() => labelsFor(props.graph, props.catalog))
const valueFor = computed(() => valueNamer(props.graph, labelCtx(props.catalog)))
// The kind's own dialog opens only from the Thiết lập button or the screen's double-click, never on a plain selection.
const builder = ref(false)
const form = ref(null)
const SETUP_ID = { rule: 'i-edit-rule', approval: 'i-open-approval', approvalTask: 'i-open-approval', staff: 'i-open-approval', start: 'i-open-builder',
  branch: 'i-open-branch', lookup: 'i-open-lookups', screening: 'i-open-screening', issue: 'i-open-issue', issueTask: 'i-open-issue', revise: 'i-open-revise' }
const startFields = computed(() => props.graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? [])
// A revise block with no start field has nothing to pick, as its old button was hidden.
const canSetup = computed(() => props.node.kind in SETUP_ID && !(props.node.kind === 'revise' && !startFields.value.length))
function openSetup() {
  if (!canSetup.value) return
  if (props.node.kind === 'rule') expanded.value = true
  else if (props.node.kind === 'start') builder.value = true
  else form.value?.openSetup?.()
}
defineExpose({ openSetup })
// The note shows as text; the pencil or "+ Thêm ghi chú" turns it into a box.
const noting = ref(false)
const noteBox = ref(null)
const editNote = async () => { noting.value = true; await nextTick(); noteBox.value?.focus?.() }
const unconnected = computed(() => props.node.kind !== 'start' && !props.graph.edges.some((e) => e.target === props.node.id))
const dataMap = computed(() => props.dataMap ?? {})
const out = (ops) => emit('ops', cleanOps(ops))
const mine = computed(() => (props.findings ?? []).filter((f) => f.node === props.node.id && !props.acknowledged.has(ackKey(f))))
const notes = computed(() => (props.assistantNotes ?? []).filter((n) => n.node === props.node.id))
const TABS = computed(() => [{ id: 'set', name: 'Tổng quan' }, { id: 'data', name: 'Dữ liệu' }, { id: 'err', name: `Lỗi (${mine.value.length})` }])
const data = computed(() => blockData(dataMap.value, props.node.id))
const personal = (name) => dataMap.value[name]?.personal
const split = (list) => ({ user: list.filter((n) => !isSystem(props.graph, n)), system: list.filter((n) => isSystem(props.graph, n)) })
const facts = computed(() => blockFacts(props.node, props.graph, { catalog: props.catalog, dataMap: dataMap.value, findings: mine.value }, { full: true }))
const seen = computed(() => (props.node.kind === 'approval' || props.node.kind === 'approvalTask' ? reviewerSees(props.graph, dataMap.value, props.node.id) : null))
const bodyProps = computed(() => ({ graph: props.graph, node: props.node, catalog: props.catalog, findings: mine.value, dataMap: dataMap.value, userRoles: props.userRoles, ...(props.node.kind === 'screening' ? { aiCriteria: props.aiCriteria } : {}) }))
const setProps = (path, value) => out([{ op: 'setProps', id: props.node.id, path, value }])
</script>

<template>
  <aside class="flex min-w-0 flex-col gap-3" :aria-label="titleOf(node.kind)">
    <header class="sticky -top-4 z-10 -mx-4 -mt-4 flex flex-col gap-2 border-b border-ash bg-canvas px-4 pt-4">
      <div class="flex items-start gap-2.5">
        <span class="grid size-9 flex-none place-items-center rounded-lg" :class="TILE[facts.tile] ?? TILE.data">
          <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="KIND_SVG[facts.icon]" />
        </span>
        <div class="min-w-0 flex-1">
          <UiField v-if="naming" id="i-name" label="Tên bước">
            <input id="i-name" ref="nameBox" :class="control" maxlength="200" :value="node.name" @change="setProps('name', $event.target.value)"
              @keydown.enter="$event.target.blur()" @keydown.esc.stop="($event.target.value = node.name, naming = false)" @blur="naming = false" />
          </UiField>
          <h2 v-else class="flex min-w-0 items-start gap-1 text-title font-semibold text-charcoal">
            <span id="i-name-text" class="min-w-0 line-clamp-2 wrap-anywhere" :class="node.name ? '' : 'text-fog'">{{ node.name || titleOf(node.kind) }}</span>
            <UiButton id="i-name-edit" size="sm" aria-label="Sửa tên bước" @click="editName">✎</UiButton>
          </h2>
          <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-micro text-fog">
            <span>{{ facts.kind }}</span>
            <span v-if="facts.badges.warnings" class="rounded-pill bg-amber-tint px-1.5 font-semibold text-amber">⚠ {{ facts.badges.warnings }} lưu ý</span>
            <span v-if="facts.badges.errors" class="rounded-pill bg-red-tint px-1.5 font-semibold text-red-deep">{{ facts.badges.errors }} lỗi</span>
            <span v-if="facts.badges.personal" class="rounded-pill bg-paper px-1.5 font-semibold text-steel">🔒 Dữ liệu cá nhân</span>
          </div>
        </div>
        <UiButton id="i-close" size="sm" aria-label="Đóng bảng thiết lập" @click="emit('close')">×</UiButton>
      </div>
      <UiButton v-if="canSetup" :id="SETUP_ID[node.kind]" variant="primary" class="w-full" @click="openSetup">⚙ Thiết lập</UiButton>
      <p v-if="unconnected" id="i-unconnected" role="note" class="rounded-card border border-amber bg-amber-tint p-2 text-small text-amber">
        Khối này chưa nối vào luồng. Kéo từ một cổng ⊕ tới khối này, hoặc kéo khối thả lên một dây.
      </p>
      <div role="tablist" aria-label="Bảng thiết lập" class="flex gap-4.5">
        <button v-for="x in TABS" :id="`i-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="tab === x.id" :aria-controls="`i-panel-${x.id}`"
          class="-mb-px cursor-pointer border-b-2 pt-1 pb-2 text-small font-medium"
          :class="tab === x.id ? 'border-blue text-blue-deep' : 'border-transparent text-fog hover:text-charcoal'" @click="tab = x.id">
          {{ x.name }}
        </button>
      </div>
    </header>
    <div id="i-panel-set" role="tabpanel" aria-labelledby="i-tab-set" :hidden="tab !== 'set'" class="flex min-w-0 flex-col gap-4">
      <div v-if="facts.rows.length" class="flex flex-col gap-2.5">
        <template v-for="(row, i) in facts.rows" :key="i">
          <div v-if="row.port" class="flex items-start gap-1.5 text-body">
            <span class="flex-none font-semibold" :class="[TONE[row.tone], row.tone === 'label' && 'w-20 whitespace-nowrap pt-0.5']">{{ row.icon ? `${row.icon} ` : '' }}{{ row.word }}</span>
            <span class="flex-none text-silver">→</span>
            <span class="min-w-0 text-charcoal wrap-anywhere">{{ row.to }}</span>
          </div>
          <div v-else class="flex flex-col gap-1">
            <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ row.label }}</h3>
            <ul v-if="row.chips" class="flex flex-wrap gap-1.5">
              <li v-for="c in row.chips" :key="c" class="max-w-full rounded-md border border-ash bg-row-hover px-2 text-small text-slate wrap-anywhere">{{ c }}</li>
            </ul>
            <p v-else class="text-body text-charcoal wrap-anywhere">{{ row.text }}</p>
          </div>
        </template>
      </div>
      <div v-if="node.kind === 'start'" class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ `Biểu mẫu ${t('nguoiGui')}` }}</h3>
        <ul class="flex flex-col gap-1 text-body">
          <li v-for="f in node.props.fields" :key="f.id">{{ f.name?.trim() ? f.name : UNNAMED_FIELD }} <span class="text-small text-fog">({{ KINDS.find((k) => k.value === f.type)?.label }}{{ f.required ? ', bắt buộc' : '' }})</span></li>
        </ul>
        <FormBuilder :open="builder" :graph="graph" :node="node" :findings="mine" @ops="out($event)" @close="builder = false" />
      </div>
      <template v-else-if="node.kind === 'rule'">
        <template v-if="ruleTable">
          <RuleCards :table="ruleTable" :label-of="labelFor" :name-of="valueFor" />
          <button v-if="ruleCount" id="i-rule-all" type="button" class="cursor-pointer self-start text-small font-medium text-blue hover:underline" @click="openSetup">Xem cả {{ ruleCount }} luật ›</button>
        </template>
        <p v-else class="text-body text-fog">Bảng luật của khối này không còn.</p>
      </template>
      <component :is="FORM[node.kind]" v-else ref="form" v-bind="bodyProps" @ops="out($event)" />
      <section v-if="seen" class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ T('nguoiDuyet') }} sẽ thấy</h3>
        <p v-if="!seen.length" class="text-small text-fog">Chưa có gì.</p>
        <ul v-else class="flex flex-wrap gap-1.5"><li v-for="name in seen" :key="name" class="max-w-full rounded-md border border-ash bg-row-hover px-2 text-small text-slate wrap-anywhere">{{ labelOf(graph, catalog, name) }}</li></ul>
      </section>
      <div v-if="TIMER_KINDS.has(node.kind)" class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Hạn xử lý</h3>
        <TimerEditor :graph="graph" :node="node" @ops="out($event)" />
      </div>
      <section class="flex flex-col gap-1">
        <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Ghi chú</h3>
        <textarea v-if="noting" id="i-doc" ref="noteBox" :class="area" rows="3" maxlength="2000" :value="node.doc" aria-label="Ghi chú"
          @change="setProps('doc', $event.target.value)" @blur="noting = false"></textarea>
        <div v-else-if="node.doc" class="flex items-start gap-2">
          <p id="i-doc-text" class="min-w-0 flex-1 text-body text-charcoal wrap-anywhere">{{ node.doc }}</p>
          <UiButton id="i-doc-edit" size="sm" aria-label="Sửa ghi chú" @click="editNote">✎</UiButton>
        </div>
        <button v-else id="i-doc-add" type="button" class="cursor-pointer self-start text-small text-fog hover:text-blue" @click="editNote">+ Thêm ghi chú</button>
      </section>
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
    </div>
    <div id="i-panel-err" role="tabpanel" aria-labelledby="i-tab-err" :hidden="tab !== 'err'" class="min-w-0">
      <p v-if="!mine.length" class="flex flex-col items-center gap-2 py-8 text-small text-fog"><span class="grid size-9 place-items-center rounded-full bg-green-tint text-green" aria-hidden="true">✓</span>Khối này không có lỗi.</p>
      <ul v-else class="flex flex-col gap-2">
        <li v-for="(f, i) in mine" :key="i" class="flex flex-col items-start gap-1.5 rounded-card border border-l-3 bg-canvas px-3 py-2.5 text-small text-charcoal"
          :class="f.severity === 'error' ? 'border-ash border-l-red' : 'border-ash border-l-amber'">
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
