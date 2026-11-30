<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process's own settings: name, description, department, who manages it and who may start it. `inline` is for a test, as in DeployDialog. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.ts'
import { T, t } from '../../../core/terms.ts'
import { cleanOps } from '../model/text.ts'
import { roleChoices } from '../model/managers.ts'
import type { CanvasCatalog, CanvasCatalogRole, CanvasGraph } from '../model/types.ts'
import type { FocusTarget } from '../forms/form-props.ts'
import GroupPicker from '../forms/GroupPicker.vue'

type GroupPickerRef = { focusFirst?: () => void }

const props = defineProps({
  open: Boolean,
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog & { roles: CanvasCatalogRole[] }>, default: () => ({ roles: [] }) },
  serverName: { type: String, default: '' },
  inline: Boolean,
  focusTarget: { type: Object as PropType<FocusTarget | null>, default: null },
})
const emit = defineEmits(['ops', 'close'])
const nameInput = ref<HTMLInputElement | null>(null)
const mgrPicker = ref<GroupPickerRef | null>(null)
const stPicker = ref<GroupPickerRef | null>(null)
const startersBox = ref<HTMLElement | null>(null)
const startersSome = ref<HTMLInputElement | null>(null)
const set = (path: string, value: unknown) => emit('ops', cleanOps([{ op: 'setProcess', path: `process.${path}`, value }]))
const everyone = () => props.graph.process.starters === null
const focusSection = computed(() => props.focusTarget?.section ?? '')
const deptHint = `Dùng để gom nhóm ${t('quyTrinh')} ở trang Tạo ${t('deNghi')} và Tìm nhanh; không ảnh hưởng ai được duyệt hay gửi.`
const dialog = () => ({ open: props.open, title: `Thông tin ${t('quyTrinh')}`, wide: true, confirmLabel: 'Xong', onClose: () => emit('close'), onConfirm: () => emit('close') })

async function applyFocus() {
  if (!props.open) return
  const sec = focusSection.value
  if (!sec) return
  await nextTick()
  await nextTick()
  if (sec === 'managers') {
    mgrPicker.value?.focusFirst?.()
  } else if (sec === 'starters') {
    startersBox.value?.scrollIntoView?.({ block: 'center' })
    if (!everyone()) stPicker.value?.focusFirst?.()
    else startersSome.value?.focus?.()
  } else if (sec === 'name') {
    nameInput.value?.focus?.()
  }
}
watch(() => [props.open, props.focusTarget], ([isOpen]) => { if (isOpen) applyFocus() }, { immediate: true })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <div class="grid gap-6 md:grid-cols-2">
     <div class="flex flex-col gap-3">
      <p v-if="serverName && serverName !== graph.process.name" class="text-small text-fog">Tên trên máy chủ: {{ serverName }}</p>
      <UiField id="p-name" label="Tên">
        <input ref="nameInput" id="p-name" :data-autofocus="focusSection === 'name' ? '' : undefined" :class="control" maxlength="200" :value="graph.process.name" @change="set('name', ($event.target as HTMLInputElement).value)" />
      </UiField>
      <UiField id="p-desc" label="Mô tả">
        <textarea id="p-desc" :class="area" rows="3" maxlength="300" :value="graph.process.description" @change="set('description', ($event.target as HTMLTextAreaElement).value)"></textarea>
      </UiField>
      <UiField id="p-dept" :label="T('phongBan')" :hint="deptHint">
        <input id="p-dept" :class="control" maxlength="80" :value="graph.process.department" @change="set('department', ($event.target as HTMLInputElement).value)" />
      </UiField>
     </div>
     <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-2">
        <p v-if="focusSection === 'managers' && focusTarget?.title" class="rounded-button border border-blue/30 bg-blue-tint px-2.5 py-1.5 text-small font-medium text-blue-deep">{{ focusTarget.title }}</p>
        <GroupPicker ref="mgrPicker" grid id-prefix="p-mgr" legend="Nhóm quản lý" :highlight="focusSection === 'managers'" :autofocus-first="focusSection === 'managers'" :choices="roleChoices(catalog.roles)" :model-value="graph.process.managers" @change="set('managers', $event)" />
      </div>
      <fieldset ref="startersBox" class="flex flex-col gap-1.5" :class="focusSection === 'starters' && 'rounded-card border border-blue bg-blue-tint/50 p-3'">
        <legend class="text-small font-medium">Ai được gửi</legend>
        <p v-if="focusSection === 'starters' && focusTarget?.title" class="rounded-button bg-blue-tint px-2.5 py-1.5 text-small font-medium text-blue-deep">{{ focusTarget.title }}</p>
        <label class="flex items-center gap-2 text-body">
          <input id="p-starters-all" type="radio" name="p-starters" :checked="everyone()" @change="set('starters', null)" />
          Mọi người
        </label>
        <label class="flex items-center gap-2 text-body">
          <input ref="startersSome" id="p-starters-some" :data-autofocus="focusSection === 'starters' && everyone() ? '' : undefined" type="radio" name="p-starters" :checked="!everyone()" @change="set('starters', [])" />
          Các nhóm sau
        </label>
        <GroupPicker v-if="!everyone()" ref="stPicker" grid id-prefix="p-st" legend="Nhóm được gửi" :autofocus-first="focusSection === 'starters'" :choices="roleChoices(catalog.roles)" :model-value="graph.process.starters as string[]" @change="set('starters', $event)" />
      </fieldset>
     </div>
    </div>
  </component>
</template>
