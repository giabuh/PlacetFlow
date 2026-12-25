<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a template asks before it becomes a draft: who may send, and who does each step. A step without a group can wait: it stands among
     what is still missing in the draft. An approval goes to the head of the sender's
     unit unless a group is chosen; the group that manages the process is asked for only when the person belongs to none. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { ApplicationTemplate } from '../../../../../server/studio/templates.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { capitalize, t } from '../../../core/terms.ts'
import GroupPicker from '../forms/GroupPicker.vue'
import { graphFromTemplate } from '../model/app-workspace.ts'
import { headGaps } from '../model/head.ts'
import { defaultManager, roleChoices, roleNamer } from '../model/managers.ts'
import type { CanvasCatalog } from '../model/types.ts'
import HeadNote from './HeadNote.vue'

const props = defineProps({
  template: { type: Object as PropType<ApplicationTemplate>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  inline: Boolean, // for a test, as in DeployDialog
})
const emit = defineEmits(['create', 'close', 'roles'])
const roles = computed(() => props.catalog.roles ?? [])
const choices = computed(() => roleChoices(roles.value))
const own = defaultManager(props.userRoles, roles.value)
const manager = ref(own ?? '')
const everyone = ref(true)
const starters = ref<string[]>([])
const headless = computed(() => headGaps(props.catalog).some((g) => g.stop))
const byHead = ref(props.template.steps.map((s) => s.approves && !headless.value))
const oneGroup = ref(false)
const shared = ref('')
const assignees = ref(props.template.steps.map(() => ''))
const error = ref('')
const steps = computed(() => props.template.steps.map((_, i) => (byHead.value[i] ? null : oneGroup.value ? shared.value : assignees.value[i]!)))
const grouped = computed(() => byHead.value.filter((x) => !x).length)
const missing = computed(() => [
  ...(everyone.value || starters.value.length ? [] : ['nhóm được gửi']),
  ...(manager.value ? [] : ['nhóm quản lý']),
])
const later = computed(() => props.template.steps.filter((_, i) => steps.value[i] === '').map((s) => `“${s.name}”`))
const list = (code: string) => (code ? [code] : [])
const first = (codes: string[]) => codes[0] ?? ''
function toggleOne(on: boolean) {
  oneGroup.value = on
  if (on) shared.value ||= assignees.value.find(Boolean) ?? ''
}
function create() {
  error.value = ''
  try {
    emit('create', graphFromTemplate(props.template, manager.value, everyone.value ? null : starters.value, steps.value, props.catalog))
  } catch (e) {
    error.value = (e as Error).message
  }
}
const dialog = () => ({
  open: true, title: `Tạo ${t('quyTrinh')} ${props.template.name}`, confirmLabel: 'Tạo bản nháp', confirmDisabled: !!missing.value.length,
  onClose: () => emit('close'), onConfirm: create,
})
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <!-- First focus lands on the explanation: a focused picker opens its list over the rest of the form. -->
    <p tabindex="-1" data-autofocus class="text-body text-slate outline-none">Mọi thứ đều sửa được sau. Chưa ai gửi được cho tới khi bạn đưa vào sử dụng.</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <div v-if="!choices.length" class="flex flex-col items-start gap-2">
      <UiAlert tone="wait">Tổ chức chưa có nhóm nào để giao việc. Hãy tạo nhóm trước rồi quay lại chọn mẫu.</UiAlert>
      <UiButton id="app-roles" @click="emit('roles')">Mở Vai trò</UiButton>
    </div>
    <div v-else class="flex flex-col gap-5">
      <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend class="mb-1 p-0 text-body font-semibold">Ai được gửi?</legend>
        <label class="flex cursor-pointer items-center gap-2 text-body"><input id="app-everyone" type="radio" name="app-senders" :checked="everyone" @change="everyone = true" /> Mọi người</label>
        <label class="flex cursor-pointer items-center gap-2 text-body"><input id="app-some" type="radio" name="app-senders" :checked="!everyone" @change="everyone = false" /> Chọn nhóm</label>
        <GroupPicker v-if="!everyone" id-prefix="app-starter" legend="Nhóm được gửi" :choices="choices" :model-value="starters" @change="starters = $event" />
      </fieldset>
      <fieldset v-for="(step, i) in template.steps" :key="i" v-show="byHead[i] || step.approves || !oneGroup" class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend class="mb-1 p-0 text-body font-semibold">{{ step.approves ? `Ai duyệt bước “${step.name}”?` : `Ai làm bước “${step.name}”?` }}</legend>
        <template v-if="step.approves">
          <label class="flex items-center gap-2 text-body" :class="headless ? 'cursor-not-allowed text-fog' : 'cursor-pointer'"><input :id="`app-step-${i}-head`" type="radio" :name="`app-step-${i}`" :checked="byHead[i]" :disabled="headless" @change="byHead[i] = true" /> Trưởng {{ t('donVi') }} của {{ t('nguoiGui') }}</label>
          <HeadNote :catalog="catalog" :chosen="byHead[i]" />
          <label class="flex cursor-pointer items-center gap-2 text-body"><input :id="`app-step-${i}-group`" type="radio" :name="`app-step-${i}`" :checked="!byHead[i]" @change="byHead[i] = false" /> Một nhóm</label>
        </template>
        <GroupPicker v-if="!byHead[i] && !oneGroup" single :id-prefix="`app-step-${i}`" :legend="step.approves ? 'Nhóm duyệt' : 'Nhóm làm bước này'" :choices="choices"
          :model-value="list(assignees[i]!)" @change="assignees[i] = first($event)" />
      </fieldset>
      <div v-if="grouped > 1" class="flex flex-col gap-2">
        <label class="flex cursor-pointer items-center gap-2 text-body">
          <input id="app-one-group" type="checkbox" :checked="oneGroup" @change="toggleOne(($event.target as HTMLInputElement).checked)" />
          Một nhóm làm mọi bước
        </label>
        <GroupPicker v-if="oneGroup" single id-prefix="app-shared" legend="Nhóm làm các bước" :choices="choices" :model-value="list(shared)" @change="shared = first($event)" />
      </div>
      <GroupPicker v-if="!own" single id-prefix="app-manager" :legend="`Nhóm quản lý ${t('quyTrinh')} này`" :choices="choices" :model-value="list(manager)" @change="manager = first($event)" />
      <p v-else class="text-small text-fog">{{ capitalize(t('quyTrinh')) }} này do nhóm {{ roleNamer(roles)(own) }} quản lý.</p>
      <p v-if="missing.length" id="app-missing" class="text-small text-amber" role="status">Còn thiếu: {{ missing.join(', ') }}.</p>
      <p v-if="later.length" id="app-later" class="text-small text-slate" role="status">Nhóm cho bước {{ later.join(', ') }}: chọn bây giờ, hoặc để trống và chọn sau. Bước còn thiếu nhóm sẽ được nhắc trước khi đưa vào sử dụng.</p>
    </div>
  </component>
</template>
