<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process's own settings: name, description, department, who manages it and who may start it. `inline` is for a test, as in DeployDialog. -->
<script setup>
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.js'
import { T, t } from '../../../core/terms.js'
import { cleanOps } from '../model/text.js'
import { roleChoices } from '../model/managers.js'
import GroupPicker from '../forms/GroupPicker.vue'

const props = defineProps({
  open: Boolean, graph: { type: Object, required: true }, catalog: { type: Object, default: () => ({ roles: [] }) },
  serverName: { type: String, default: '' }, inline: Boolean,
})
const emit = defineEmits(['ops', 'close'])
const set = (path, value) => emit('ops', cleanOps([{ op: 'setProcess', path: `process.${path}`, value }]))
const everyone = () => props.graph.process.starters === null
const deptHint = `Dùng để gom nhóm ${t('quyTrinh')} ở trang Tạo ${t('deNghi')} và Tìm nhanh; không ảnh hưởng ai được duyệt hay gửi.`
const dialog = () => ({ open: props.open, title: `Thông tin ${t('quyTrinh')}`, wide: true, confirmLabel: 'Xong', onClose: () => emit('close'), onConfirm: () => emit('close') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <div class="grid gap-6 md:grid-cols-2">
     <div class="flex flex-col gap-3">
      <p v-if="serverName && serverName !== graph.process.name" class="text-small text-fog">Tên trên máy chủ: {{ serverName }}</p>
      <UiField id="p-name" label="Tên">
        <input id="p-name" :class="control" maxlength="200" :value="graph.process.name" @change="set('name', $event.target.value)" />
      </UiField>
      <UiField id="p-desc" label="Mô tả">
        <textarea id="p-desc" :class="area" rows="3" maxlength="300" :value="graph.process.description" @change="set('description', $event.target.value)"></textarea>
      </UiField>
      <UiField id="p-dept" :label="T('phongBan')" :hint="deptHint">
        <input id="p-dept" :class="control" maxlength="80" :value="graph.process.department" @change="set('department', $event.target.value)" />
      </UiField>
     </div>
     <div class="flex flex-col gap-3">
      <GroupPicker grid id-prefix="p-mgr" legend="Nhóm quản lý" :choices="roleChoices(catalog.roles)" :model-value="graph.process.managers" @change="set('managers', $event)" />
      <fieldset class="flex flex-col gap-1.5">
        <legend class="text-small font-medium">Ai được gửi</legend>
        <label class="flex items-center gap-2 text-body">
          <input id="p-starters-all" type="radio" name="p-starters" :checked="everyone()" @change="set('starters', null)" />
          Mọi người
        </label>
        <label class="flex items-center gap-2 text-body">
          <input id="p-starters-some" type="radio" name="p-starters" :checked="!everyone()" @change="set('starters', [])" />
          Các nhóm sau
        </label>
        <GroupPicker v-if="!everyone()" grid id-prefix="p-st" legend="Nhóm được gửi" :choices="roleChoices(catalog.roles)" :model-value="graph.process.starters" @change="set('starters', $event)" />
      </fieldset>
     </div>
    </div>
  </component>
</template>
