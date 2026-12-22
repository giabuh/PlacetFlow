<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The groups an application template needs before it becomes a draft: who manages it, who creates cases, who does each step. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { ApplicationTemplate } from '../../../../../server/studio/templates.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { t } from '../../../core/terms.ts'
import GroupPicker from '../forms/GroupPicker.vue'
import { graphFromTemplate } from '../model/app-workspace.ts'
import { defaultManager, roleChoices } from '../model/managers.ts'
import type { CanvasCatalogRole } from '../model/types.ts'

const props = defineProps({
  template: { type: Object as PropType<ApplicationTemplate>, required: true },
  roles: { type: Array as PropType<CanvasCatalogRole[]>, default: () => [] },
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  inline: Boolean, // for a test, as in DeployDialog
})
const emit = defineEmits(['create', 'close', 'roles'])
const choices = computed(() => roleChoices(props.roles))
const manager = ref(defaultManager(props.userRoles, props.roles) ?? '')
const starter = ref('')
const oneGroup = ref(false)
const shared = ref('')
const assignees = ref(props.template.steps.map(() => ''))
const error = ref('')
const groups = computed(() => (oneGroup.value ? props.template.steps.map(() => shared.value) : [...assignees.value]))
const ready = computed(() => [manager.value, starter.value, ...groups.value].every(Boolean))
const list = (code: string) => (code ? [code] : [])
const first = (codes: string[]) => codes[0] ?? ''
function toggleOne(on: boolean) {
  oneGroup.value = on
  if (on) shared.value ||= assignees.value.find(Boolean) ?? ''
}
function create() {
  error.value = ''
  try {
    emit('create', graphFromTemplate(props.template, manager.value, starter.value, groups.value))
  } catch (e) {
    error.value = (e as Error).message
  }
}
const dialog = () => ({
  open: true, title: `Tạo ứng dụng ${props.template.name}`, confirmLabel: 'Tạo bản nháp', confirmDisabled: !ready.value,
  onClose: () => emit('close'), onConfirm: create,
})
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <!-- First focus lands on the explanation: a focused picker opens its list over the rest of the form. -->
    <p tabindex="-1" data-autofocus class="text-body text-slate outline-none">Chọn nhóm phụ trách trong tổ chức của bạn. Chưa có gì chạy cho tới khi bạn triển khai.</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <div v-if="!choices.length" class="flex flex-col items-start gap-2">
      <UiAlert tone="wait">Tổ chức chưa có nhóm nào để giao việc. Hãy tạo nhóm trước rồi quay lại chọn mẫu.</UiAlert>
      <UiButton id="app-roles" @click="emit('roles')">Mở Vai trò</UiButton>
    </div>
    <div v-else class="flex flex-col gap-4">
      <GroupPicker single id-prefix="app-manager" legend="Nhóm quản lý ứng dụng" :choices="choices" :model-value="list(manager)" @change="manager = first($event)" />
      <GroupPicker single id-prefix="app-starter" :legend="`Nhóm tạo ${t('hoSo')}`" :choices="choices" :model-value="list(starter)" @change="starter = first($event)" />
      <div class="flex flex-col gap-3 border-t border-ash pt-4">
        <label v-if="template.steps.length > 1" class="flex cursor-pointer items-center gap-2 text-body text-charcoal">
          <input id="app-one-group" type="checkbox" :checked="oneGroup" @change="toggleOne(($event.target as HTMLInputElement).checked)" />
          Cùng một nhóm cho mọi bước
        </label>
        <GroupPicker v-if="oneGroup" single id-prefix="app-shared" legend="Nhóm xử lý mọi bước" :choices="choices" :model-value="list(shared)" @change="shared = first($event)" />
        <template v-else>
          <GroupPicker v-for="(step, i) in template.steps" :key="i" single :id-prefix="`app-step-${i}`" :legend="`Bước ${i + 1}: ${step.name}`" :choices="choices"
            :model-value="list(assignees[i])" @change="assignees[i] = first($event)" />
        </template>
      </div>
    </div>
  </component>
</template>
