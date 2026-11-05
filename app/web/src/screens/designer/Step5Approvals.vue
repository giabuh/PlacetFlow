<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Approval steps and routing. Which conditions a card shows follows markedPattern: what the pattern wrote and what was written by
     hand both read as sentences with no control, so a click here never changes a condition the form does not own. Choosing "Theo
     cột được đánh dấu" writes nothing until a column is chosen, since a column decides who approves. -->
<script setup>
import { computed, nextTick, ref } from 'vue'
import { T, t } from '../../terms.js'
import { control } from '../../ui/classes.js'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import ConditionRows from './ConditionRows.vue'
import {
  addApproval, addCase, approverSummary, cardFootErrors, chooseWho, conditionText, doneIsWritable, errorAt, errorsUnder, isFallbackStep, markedColumns, markedPattern, moveApproval, moveCase,
  onlyIfChoices, patchApproval, patchCase, rememberStep, removeApproval, removeCase, removeEscalateIf, setDoneIsEnough, setFixedGroups,
  setMarkedColumn, setOffersSupplement, setOnlyIf, setRoutingDefault, setRoutingOn, toBranchValue, toggled, variablesOf,
} from './form-state.js'
import { roleChoices } from '../shared/managers.js'
import { parseValue } from '../shared/values.js'
import { stepProps } from './step-props.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])
const update = (next) => emit('update', next)
// Schema errors name a position: an edit that moves or takes away what they sit on asks again, or they stay on the wrong card.
const change = (next) => {
  update(next)
  emit('preview')
}

const GONE = '(không còn dùng được)'
const labels = () => ({ branch: 'Nhánh', initiator: T('nguoiGui'), found: 'có dữ liệu' })
const variables = computed(() => variablesOf(props.spec, props.catalog, labels()))
const columns = computed(() => markedColumns(props.spec, props.catalog))
const choices = computed(() => onlyIfChoices(props.spec, props.catalog, labels()))

// What each card holds beyond the spec, by position, moving and leaving with its step. `memory` is rememberStep's; `choosing` is
// "Theo cột được đánh dấu" picked with no column chosen yet, while the spec still holds the step's fixed groups.
const cards = ref([])
const card = (i) => (cards.value[i] ??= { memory: null, choosing: false })
const remember = (i) => {
  card(i).memory = rememberStep(props.spec.approvals[i], card(i).memory)
  return card(i).memory
}
const isMarked = (a, i) => !!a.groupFrom || (!!cards.value[i]?.choosing && columns.value.length > 0)
const markedDisabled = (a) => !columns.value.length && !a.groupFrom

function radio(i, who) {
  const answer = chooseWho(props.spec, i, who, cards.value[i]?.memory ?? null, columns.value)
  card(i).memory = answer.memory
  card(i).choosing = answer.choosing
  if (answer.spec !== props.spec) update(answer.spec)
}
function chooseColumn(i, column) {
  card(i).choosing = false
  update(setMarkedColumn(props.spec, i, column, remember(i)))
}
const roles = computed(() => roleChoices(props.catalog.roles))
// A group outside the list is still who approves here, so it stays visible and can be taken off. Its id does not show.
const groupsOf = (a) => [...roles.value, ...(a.group ?? []).filter((g) => !roles.value.some((r) => r.ma === g)).map((g) => ({ ma: g, ten: props.catalog.roles.find((r) => r.ma === g)?.ten ?? GONE }))]
const toggleGroup = (i, a, group, on) => update(setFixedGroups(props.spec, i, toggled(a.group, group, on), card(i).memory))
const columnChoices = (a) => (a.groupFrom && !columns.value.some((c) => c.id === a.groupFrom) ? [...columns.value, { id: a.groupFrom, label: GONE }] : columns.value)

const text = (c) => (c.var === 'capDuyet' ? `nhánh là ${c.value}` : conditionText({ var: c.var, op: '==', value: c.value }, variables.value))
const isLast = (i) => i === props.spec.approvals.length - 1

const onlyOptions = (a) => (a.onlyIf && !choices.value.some((c) => c.id === a.onlyIf.var) ? [...choices.value, { id: a.onlyIf.var, label: GONE, gone: true }] : choices.value)
const onlyChoice = (a) => onlyOptions(a).find((c) => c.id === a.onlyIf?.var)
const onVar = (i, id) => {
  if (!id) return update(setOnlyIf(props.spec, i, null))
  const chosen = choices.value.find((c) => c.id === id)
  if (chosen) update(setOnlyIf(props.spec, i, { var: id, value: chosen.kind === 'boolean' ? true : '' }))
}
// A value outside the list stays selected. A source's value labels are not a closed list; a branch or a choice that went has no name.
const onlyValues = (a) => {
  const list = onlyChoice(a).values
  const value = a.onlyIf.value
  if (value === '' || value === undefined || list.some((v) => v.id === String(value))) return list
  return [...list, { id: String(value), name: onlyChoice(a).lookup ? String(value) : GONE }]
}
const onValue = (i, a, raw) => update(setOnlyIf(props.spec, i, { ...a.onlyIf, value: parseValue(onlyChoice(a).kind, raw) }))
const onBoolean = (i, a, raw) => update(setOnlyIf(props.spec, i, { ...a.onlyIf, value: raw === 'true' }))

const under = (path) => [errorAt(props.errors, path), ...errorsUnder(props.errors, path)].filter(Boolean)
const joined = (path) => under(path).join('; ')
const invalid = (path, id) => (under(path).length ? { 'aria-invalid': 'true', 'aria-describedby': id } : {})
// The value control has its own error while it shows; everything else about the condition sits on the first select.
const showsValue = (a) => !!a.onlyIf && !onlyChoice(a).gone
const onlyValueError = (a, i) => (showsValue(a) ? joined(`approvals.${i}.onlyIf.value`) : '')
const onlyError = (a, i) => {
  const base = `approvals.${i}.onlyIf`
  const own = showsValue(a) ? `${base}.value` : null
  return props.errors.filter((e) => {
    const path = pathOf(e)
    return (path === base || path.startsWith(`${base}.`)) && path !== own
  }).map((e) => e.message).join('; ')
}
const valueAttrs = (a, i) => (onlyValueError(a, i) ? { 'aria-invalid': 'true', 'aria-describedby': `d-step-${i}-only-value-error` } : {})
// Where the switch is not offered. A last step has no step after it to speak of; the schema's error says what it needs.
const fixedDone = (a, i) => {
  if (isLast(i)) return ''
  return markedPattern(a).done ? 'Duyệt xong là đủ: cấp sau chỉ chạy cho người không tìm thấy dữ liệu.' : 'Các cấp sau vẫn chạy cho mọi người sau cấp này.'
}
const fixedDoneHint = (a, i) => {
  if (isLast(i)) return ''
  return markedPattern(a).done ? 'Điều này chỉ đúng khi cấp sau là cấp cuối: chuyển cấp này tới ngay trước cấp cuối, hoặc bỏ điều kiện chuyển cấp.' : 'Muốn duyệt xong là đủ, chuyển cấp này tới ngay trước cấp cuối.'
}
const escalateStuck = (a, i) => under(`approvals.${i}.escalateIf`).length > 0 || (isLast(i) && !a.groupFrom)
const footErrors = (i) => cardFootErrors(props.errors, props.spec, 'approvals', i)
const pathOf = (e) => String(e.field ?? '').replace(/\[(\d+)\]/g, '.$1')
// A step or a case just removed keeps its error until the next preview, and has no card left to show it on.
const noCardErrors = computed(() => props.errors.filter((e) => {
  const path = pathOf(e)
  const step = /^approvals\.(\d+)/.exec(path)
  if (step) return Number(step[1]) >= props.spec.approvals.length
  if (!path.startsWith('routing')) return false
  if (!props.spec.routing) return true
  const item = /^routing\.cases\.(\d+)/.exec(path)
  return !!item && Number(item[1]) >= props.spec.routing.cases.length
}).map((e) => e.message))

const label = (id) => variables.value.find((v) => v.id === id)?.label ?? GONE
const ledgerText = (l) => `Sổ định mức: số tiền lấy từ ${label(l.amount)}, ${t('donVi')} lấy từ ${label(l.unit)}.`

// After a move the same button of the moved card takes focus, or the other arrow when this one is now disabled.
async function focusMoved(prefix, to, delta, count) {
  await nextTick()
  const blocked = delta < 0 ? to === 0 : to === count - 1
  document.getElementById(`${prefix}-${to}-${(delta < 0) !== blocked ? 'up' : 'down'}`)?.focus()
}
function move(i, delta) {
  const count = props.spec.approvals.length
  const to = i + delta
  if (to < 0 || to >= count) return
  const list = cards.value
  list.length = Math.max(list.length, count)
  list.splice(to, 0, list.splice(i, 1)[0])
  change(moveApproval(props.spec, i, delta))
  focusMoved('d-step', to, delta, count)
}
// A removed control takes focus with it: the next control of the kind takes over, or the button that adds one.
async function focusAfterRemove(prefix, field, i, left, fallback) {
  await nextTick()
  const at = i < left ? i : i - 1
  document.getElementById(at >= 0 ? `${prefix}-${at}-${field}` : fallback)?.focus()
}
function remove(i) {
  const left = props.spec.approvals.length - 1
  cards.value.splice(i, 1)
  change(removeApproval(props.spec, i))
  focusAfterRemove('d-step', 'name', i, left, 'd-step-add')
}
async function dropCondition(i, next) {
  change(next)
  await nextTick()
  document.getElementById(`d-step-${i}-more`)?.focus()
}

// The routing from before it was turned off, so turning it back on loses no case.
let keptRouting = null
function toggleRouting(on) {
  if (!on) keptRouting = props.spec.routing ?? keptRouting
  update(setRoutingOn(props.spec, on, keptRouting))
}
function moveOneCase(i, delta) {
  const count = props.spec.routing.cases.length
  const to = i + delta
  if (to < 0 || to >= count) return
  change(moveCase(props.spec, i, delta))
  focusMoved('d-case', to, delta, count)
}
function removeOneCase(i) {
  const left = props.spec.routing.cases.length - 1
  change(removeCase(props.spec, i))
  focusAfterRemove('d-case', 'value', i, left, 'd-case-add')
}
// The box then shows the code that was stored, also when the words typed give the code it already held.
function branchInput(event) {
  const value = toBranchValue(event.target.value)
  event.target.value = value
  return value
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="Cấp duyệt">
      <div class="flex flex-col gap-4">
        <p v-if="errorAt(errors, 'approvals')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'approvals') }}</p>
        <p v-if="!spec.approvals.length" class="text-fog">Chưa có cấp duyệt nào.</p>

        <template v-for="(a, i) in spec.approvals" :key="i">
        <p v-if="i > 0" aria-hidden="true" class="text-center text-steel">↓</p>
        <div class="flex flex-col gap-3 rounded-card border border-ash p-3.5">
          <div class="flex flex-wrap items-center gap-2">
            <UiBadge tone="neutral">Cấp {{ i + 1 }}</UiBadge>
            <span class="min-w-0 text-small text-steel">{{ approverSummary(a, spec, catalog) }}</span>
          </div>
          <UiField :id="`d-step-${i}-name`" label="Tên cấp duyệt" required :error="joined(`approvals.${i}.name`)" v-slot="{ attrs }">
            <input :id="`d-step-${i}-name`" type="text" v-bind="attrs" :class="control" placeholder="Ví dụ: Trưởng nhóm duyệt" :value="a.name"
              @input="update(patchApproval(spec, i, { name: $event.target.value }))" />
          </UiField>
          <div v-if="isFallbackStep(spec, i)" class="flex flex-col gap-1">
            <UiBadge tone="current">Khi không tìm thấy</UiBadge>
            <small class="text-small text-fog">Cấp này chỉ chạy cho người không tìm thấy dữ liệu.</small>
          </div>

          <fieldset class="flex min-w-0 flex-col gap-2">
            <legend class="mb-2 text-small font-medium">Ai duyệt</legend>
            <label class="flex items-center gap-2 text-body" :for="`d-step-${i}-who-fixed`">
              <input :id="`d-step-${i}-who-fixed`" type="radio" :name="`d-step-${i}-who`" value="fixed" :checked="!isMarked(a, i)" @change="radio(i, 'fixed')" />
              Nhóm cố định
            </label>
            <label class="flex items-center gap-2 text-body" :for="`d-step-${i}-who-marked`">
              <input :id="`d-step-${i}-who-marked`" type="radio" :name="`d-step-${i}-who`" value="marked" :checked="isMarked(a, i)" :disabled="markedDisabled(a)" @change="radio(i, 'marked')" />
              Theo cột được đánh dấu
            </label>
            <small v-if="markedDisabled(a)" class="text-micro text-fog">Chọn một nguồn có cột nhóm duyệt ở bước 3.</small>
          </fieldset>

          <template v-if="isMarked(a, i)">
            <UiField :id="`d-step-${i}-column`" label="Cột" required :hint="a.groupFrom ? undefined : 'Cấp này vẫn giữ nhóm cố định cho tới khi chọn cột.'" :error="a.groupFrom ? joined(`approvals.${i}.groupFrom`) : undefined" v-slot="{ attrs }">
              <select :id="`d-step-${i}-column`" v-bind="attrs" :class="control" :value="a.groupFrom ?? ''" @change="chooseColumn(i, $event.target.value)">
                <option value="" disabled>Chọn cột…</option>
                <option v-for="c in columnChoices(a)" :key="c.id" :value="c.id">{{ c.label }}</option>
              </select>
            </UiField>
            <!-- While choosing, the group errors belong to groups that are still in force with their control hidden. -->
            <template v-if="!a.groupFrom">
              <p v-for="(message, k) in under(`approvals.${i}.group`)" :key="k" role="alert" class="text-small text-red-deep">{{ message }}</p>
            </template>
          </template>
          <div v-else class="flex flex-col gap-2">
            <div class="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Nhóm cố định" v-bind="invalid(`approvals.${i}.group`, `d-step-${i}-group-error`)">
              <label v-for="(r, k) in groupsOf(a)" :key="r.ma" class="flex items-center gap-2 text-body" :for="`d-step-${i}-group-${k}`">
                <input :id="`d-step-${i}-group-${k}`" type="checkbox" :value="r.ma" :checked="(a.group ?? []).includes(r.ma)" @change="toggleGroup(i, a, r.ma, $event.target.checked)" />
                {{ r.ten }}
              </label>
            </div>
            <p v-if="joined(`approvals.${i}.group`)" :id="`d-step-${i}-group-error`" role="alert" class="text-small text-red-deep">{{ joined(`approvals.${i}.group`) }}</p>
          </div>

          <template v-if="markedPattern(a)">
            <p class="text-small text-steel">Chỉ chạy khi tìm thấy dữ liệu.</p>
            <div v-if="doneIsWritable(spec, i)" class="flex flex-col gap-1">
              <label class="flex items-center gap-2 text-body" :for="`d-step-${i}-done`">
                <input :id="`d-step-${i}-done`" type="checkbox" :checked="markedPattern(a).done" @change="update(setDoneIsEnough(spec, i, $event.target.checked))" />
                Duyệt xong là đủ
              </label>
              <small class="text-micro text-fog">Tắt thì cấp sau vẫn chạy cho mọi người sau cấp này.</small>
            </div>
            <div v-else class="flex flex-col items-start gap-1">
              <p v-if="fixedDone(a, i)" class="text-small text-steel">{{ fixedDone(a, i) }}</p>
              <small v-if="fixedDoneHint(a, i)" class="text-micro text-fog">{{ fixedDoneHint(a, i) }}</small>
              <UiButton v-if="markedPattern(a).done" :id="`d-step-${i}-escalate-remove`" variant="link-danger" @click="dropCondition(i, removeEscalateIf(spec, i))">Bỏ điều kiện chuyển cấp</UiButton>
            </div>
          </template>
          <p v-else-if="a.groupFrom && a.onlyIf" class="text-small text-steel">{{ `Cấp này chỉ chạy khi ${text(a.onlyIf)}.` }}</p>
          <div v-else-if="!a.groupFrom && !isLast(i)" class="flex flex-col gap-2">
            <UiField :id="`d-step-${i}-only`" label="Cấp này chỉ chạy khi" :error="onlyError(a, i)" v-slot="{ attrs }">
              <select :id="`d-step-${i}-only`" v-bind="attrs" :class="control" :value="a.onlyIf?.var ?? ''" @change="onVar(i, $event.target.value)">
                <option value="">Luôn chạy</option>
                <option v-for="c in onlyOptions(a)" :key="c.id" :value="c.id">{{ c.label }}</option>
              </select>
            </UiField>
            <template v-if="showsValue(a)">
              <label :for="`d-step-${i}-only-value`" class="sr-only">Giá trị</label>
              <select v-if="onlyChoice(a).kind === 'boolean'" :id="`d-step-${i}-only-value`" v-bind="valueAttrs(a, i)" :class="control" :value="String(a.onlyIf.value)" @change="onBoolean(i, a, $event.target.value)">
                <option value="true">có</option>
                <option value="false">không</option>
              </select>
              <select v-else-if="onlyChoice(a).values" :id="`d-step-${i}-only-value`" v-bind="valueAttrs(a, i)" :class="control" :value="String(a.onlyIf.value ?? '')" @change="onValue(i, a, $event.target.value)">
                <option value="" disabled>Chọn giá trị…</option>
                <option v-for="v in onlyValues(a)" :key="v.id" :value="v.id">{{ v.name }}</option>
              </select>
              <input v-else :id="`d-step-${i}-only-value`" v-bind="valueAttrs(a, i)" type="text" :inputmode="onlyChoice(a).kind === 'number' ? 'numeric' : undefined" :class="control" :value="a.onlyIf.value" @change="onValue(i, a, $event.target.value)" />
              <small v-if="onlyValueError(a, i)" :id="`d-step-${i}-only-value-error`" class="text-small text-red-deep">{{ onlyValueError(a, i) }}</small>
            </template>
          </div>
          <div v-else-if="!a.groupFrom && a.onlyIf" class="flex flex-col items-start gap-1">
            <p class="text-small text-steel">{{ `Cấp này chỉ chạy khi ${text(a.onlyIf)}.` }}</p>
            <p v-if="joined(`approvals.${i}.onlyIf`)" role="alert" class="text-small text-red-deep">{{ joined(`approvals.${i}.onlyIf`) }}</p>
            <UiButton :id="`d-step-${i}-only-remove`" variant="link-danger" @click="dropCondition(i, setOnlyIf(spec, i, null))">Bỏ điều kiện này</UiButton>
          </div>

          <div v-if="a.escalateIf && !markedPattern(a)" class="flex flex-col items-start gap-1">
            <p class="text-small text-steel">{{ `Sau khi duyệt, chỉ chuyển sang cấp sau khi ${text(a.escalateIf)}.` }}</p>
            <UiButton v-if="escalateStuck(a, i)" :id="`d-step-${i}-escalate-remove`" variant="link-danger" @click="dropCondition(i, removeEscalateIf(spec, i))">Bỏ điều kiện chuyển cấp</UiButton>
          </div>

          <label class="flex items-center gap-2 text-body" :for="`d-step-${i}-more`">
            <input :id="`d-step-${i}-more`" type="checkbox" :checked="a.decisions?.includes('bo-sung')" v-bind="invalid(`approvals.${i}.decisions`, `d-step-${i}-more-error`)" @change="update(setOffersSupplement(spec, i, $event.target.checked))" />
            Cho phép Yêu cầu bổ sung
          </label>
          <p v-if="joined(`approvals.${i}.decisions`)" :id="`d-step-${i}-more-error`" role="alert" class="text-small text-red-deep">{{ joined(`approvals.${i}.decisions`) }}</p>

          <p v-for="(message, k) in footErrors(i)" :key="k" role="alert" class="text-small text-red-deep">{{ message }}</p>

          <div class="flex flex-wrap items-center gap-2">
            <UiButton :id="`d-step-${i}-up`" size="sm" aria-label="Chuyển cấp này lên" :disabled="i === 0" @click="move(i, -1)">↑</UiButton>
            <UiButton :id="`d-step-${i}-down`" size="sm" aria-label="Chuyển cấp này xuống" :disabled="isLast(i)" @click="move(i, 1)">↓</UiButton>
            <UiButton :id="`d-step-${i}-remove`" variant="link-danger" @click="remove(i)">Xóa cấp này</UiButton>
          </div>
        </div>
        </template>

        <div><UiButton id="d-step-add" @click="update(addApproval(spec))">Thêm cấp duyệt</UiButton></div>

        <div v-if="spec.document?.ledger" class="flex flex-col gap-1">
          <p class="text-small text-steel">{{ ledgerText(spec.document.ledger) }}</p>
          <small class="text-micro text-fog">Không sửa được ở đây; phần này được giữ nguyên khi lưu.</small>
        </div>

        <p v-for="(message, k) in noCardErrors" :key="k" role="alert" class="text-small text-red-deep">{{ message }}</p>
      </div>
    </UiPanel>

    <UiPanel title="Chọn cấp duyệt theo điều kiện">
      <div class="flex flex-col gap-4">
        <label class="flex items-center gap-2 text-body" for="d-routing">
          <input id="d-routing" type="checkbox" :checked="!!spec.routing" @change="toggleRouting($event.target.checked)" />
          Chọn cấp duyệt theo điều kiện
        </label>

        <template v-if="spec.routing">
          <p v-if="errorAt(errors, 'routing')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'routing') }}</p>
          <p v-if="errorAt(errors, 'routing.cases')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'routing.cases') }}</p>

          <div v-for="(c, i) in spec.routing.cases" :key="i" class="flex flex-col gap-3 rounded-card border border-ash p-3.5">
            <div class="flex flex-col gap-2">
              <span class="text-small font-medium">Nếu</span>
              <ConditionRows :spec="spec" :path="`routing.cases.${i}.when`" :variables="variables" :errors="errors" :prefix="`d-case-${i}`" @update="update($event)" />
            </div>
            <UiField :id="`d-case-${i}-value`" label="thì đi nhánh" required :error="errorAt(errors, `routing.cases.${i}.value`)" v-slot="{ attrs }">
              <input :id="`d-case-${i}-value`" type="text" v-bind="attrs" :class="control" placeholder="Ví dụ: cap-cao" :value="c.value"
                @change="update(patchCase(spec, i, { value: branchInput($event) }))" />
            </UiField>
            <UiField :id="`d-case-${i}-reason`" label="Vì" :error="errorAt(errors, `routing.cases.${i}.reason`)" v-slot="{ attrs }">
              <input :id="`d-case-${i}-reason`" type="text" v-bind="attrs" :class="control" :value="c.reason"
                @change="update(patchCase(spec, i, { reason: $event.target.value }))" />
            </UiField>
            <p v-if="errorAt(errors, `routing.cases.${i}`)" role="alert" class="text-small text-red-deep">{{ errorAt(errors, `routing.cases.${i}`) }}</p>
            <div class="flex flex-wrap items-center gap-2">
              <UiButton :id="`d-case-${i}-up`" size="sm" aria-label="Chuyển nhánh này lên" :disabled="i === 0" @click="moveOneCase(i, -1)">↑</UiButton>
              <UiButton :id="`d-case-${i}-down`" size="sm" aria-label="Chuyển nhánh này xuống" :disabled="i === spec.routing.cases.length - 1" @click="moveOneCase(i, 1)">↓</UiButton>
              <UiButton :id="`d-case-${i}-remove`" variant="link-danger" @click="removeOneCase(i)">Bỏ nhánh này</UiButton>
            </div>
          </div>

          <div><UiButton id="d-case-add" @click="update(addCase(spec))">Thêm nhánh</UiButton></div>

          <UiField id="d-routing-default" label="Còn lại đi nhánh" required :error="errorAt(errors, 'routing.default')" v-slot="{ attrs }">
            <input id="d-routing-default" type="text" v-bind="attrs" :class="control" placeholder="Ví dụ: cap-cao" :value="spec.routing.default"
              @change="update(setRoutingDefault(spec, branchInput($event)))" />
          </UiField>
        </template>
      </div>
    </UiPanel>
  </div>
</template>
