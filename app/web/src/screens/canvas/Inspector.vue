<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The selected block's panel: its name and note, then Thiết lập (the kind's form), Dữ liệu and Lỗi. Changes leave as graph ops. -->
<script setup>
import { computed, ref } from 'vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { control, area } from '../../ui/classes.js'
import { KIND_TITLE } from './blocks.js'
import { cleanOps } from './text.js'
import { TIMER_KINDS } from './contract.js'
import ApprovalForm from './forms/ApprovalForm.vue'
import BranchForm from './forms/BranchForm.vue'
import EndForm from './forms/EndForm.vue'
import IssueForm from './forms/IssueForm.vue'
import LookupForm from './forms/LookupForm.vue'
import ReviseForm from './forms/ReviseForm.vue'
import RuleForm from './forms/RuleForm.vue'
import ScreeningForm from './forms/ScreeningForm.vue'
import StartForm from './forms/StartForm.vue'
import TimerEditor from './forms/TimerEditor.vue'
import { formProps } from './forms/form-props.js'

const props = defineProps(formProps)
const emit = defineEmits(['ops', 'close'])
const FORM = {
  start: StartForm, approval: ApprovalForm, approvalTask: ApprovalForm, staff: ApprovalForm, revise: ReviseForm, end: EndForm,
  lookup: LookupForm, screening: ScreeningForm, issue: IssueForm, issueTask: IssueForm, rule: RuleForm, branch: BranchForm,
}
const tab = ref('set')
const dataMap = computed(() => props.dataMap ?? {})
const out = (ops) => emit('ops', cleanOps(ops))
const mine = computed(() => (props.findings ?? []).filter((f) => f.node === props.node.id))
const TABS = computed(() => [{ id: 'set', name: 'Thiết lập' }, { id: 'data', name: 'Dữ liệu' }, { id: 'err', name: `Lỗi (${mine.value.length})` }])
const vars = (role) => Object.entries(dataMap.value).filter(([, v]) => v[role].includes(props.node.id)).map(([name, v]) => ({ name, personal: v.personal }))
const produced = computed(() => vars('producers'))
const used = computed(() => vars('users'))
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
      <component :is="FORM[node.kind]" :graph="graph" :node="node" :catalog="catalog" :findings="mine" :data-map="dataMap" :user-roles="userRoles" @ops="out($event)" />
      <TimerEditor v-if="TIMER_KINDS.has(node.kind)" :graph="graph" :node="node" @ops="out($event)" />
    </div>
    <div id="i-panel-data" role="tabpanel" aria-labelledby="i-tab-data" :hidden="tab !== 'data'" class="flex min-w-0 flex-col gap-3">
      <section v-for="part in [{ title: 'Khối này tạo ra', list: produced }, { title: 'Khối này dùng', list: used }]" :key="part.title">
        <h3 class="text-small font-semibold">{{ part.title }}</h3>
        <p v-if="!part.list.length" class="text-small text-fog">Không có.</p>
        <ul v-else class="mt-1 flex flex-col gap-1">
          <li v-for="v in part.list" :key="v.name" class="text-body">{{ v.name }}<span v-if="v.personal" class="ml-1" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân">🔒</span></li>
        </ul>
      </section>
    </div>
    <div id="i-panel-err" role="tabpanel" aria-labelledby="i-tab-err" :hidden="tab !== 'err'" class="min-w-0">
      <p v-if="!mine.length" class="text-small text-fog">Khối này không có lỗi.</p>
      <ul v-else class="flex flex-col gap-1">
        <li v-for="(f, i) in mine" :key="i" class="text-body" :class="f.severity === 'error' ? 'text-red-deep' : 'text-charcoal'">{{ f.message }}</li>
      </ul>
    </div>
  </aside>
</template>
