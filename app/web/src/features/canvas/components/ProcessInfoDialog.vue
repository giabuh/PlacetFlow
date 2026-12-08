<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The process's own settings: name, description, department, who manages it and who may start it. `inline` is for a test, as in DeployDialog. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { control, area } from '../../../ui/classes.ts'
import { T, t } from '../../../core/terms.ts'
import { cleanOps } from '../model/text.ts'
import { batCongKhai, chuanTienTo, datCongKhai, datLuuTru, gioiHan, maTuTen, tatCongKhai } from '../model/cong-khai.ts'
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
  managerChoices: { type: Array as PropType<CanvasCatalogRole[] | null>, default: null }, // fewer than the catalog: the pack screen offers only the admin's own groups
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
const ck = computed(() => props.graph.process.congKhai)
const val = (e: Event): string => (e.target as HTMLInputElement).value
const on = (e: Event): boolean => (e.target as HTMLInputElement).checked
const datCk = (doi: Parameters<typeof datCongKhai>[1]) => emit('ops', cleanOps(datCongKhai(props.graph, doi)))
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
        <GroupPicker ref="mgrPicker" grid id-prefix="p-mgr" legend="Nhóm quản lý" :highlight="focusSection === 'managers'" :autofocus-first="focusSection === 'managers'" :choices="roleChoices(managerChoices ?? catalog.roles)" :model-value="graph.process.managers" @change="set('managers', $event)" />
      </div>
      <fieldset ref="startersBox" class="flex flex-col gap-1.5" :class="focusSection === 'starters' && 'rounded-card border border-blue bg-blue-tint/50 p-3'">
        <legend class="text-small font-medium">Ai được gửi</legend>
        <p v-if="focusSection === 'starters' && focusTarget?.title" class="rounded-button bg-blue-tint px-2.5 py-1.5 text-small font-medium text-blue-deep">{{ focusTarget.title }}</p>
        <label class="flex items-center gap-2 text-body">
          <input id="p-starters-all" type="radio" name="p-starters" :disabled="!!ck" :checked="everyone()" @change="set('starters', null)" />
          Mọi người
        </label>
        <label class="flex items-center gap-2 text-body">
          <input ref="startersSome" id="p-starters-some" :data-autofocus="focusSection === 'starters' && everyone() ? '' : undefined" type="radio" name="p-starters" :checked="!everyone()" @change="set('starters', [])" />
          Các nhóm sau
        </label>
        <GroupPicker v-if="!everyone()" ref="stPicker" grid id-prefix="p-st" legend="Nhóm được gửi" :autofocus-first="focusSection === 'starters'" :choices="roleChoices(catalog.roles)" :model-value="graph.process.starters as string[]" @change="set('starters', $event)" />
      </fieldset>
      <div class="flex flex-col gap-3 border-t border-ash pt-3">
        <label class="flex items-center gap-2 text-body">
          <input id="p-cong-khai" type="checkbox" :checked="!!ck" @change="emit('ops', cleanOps(on($event) ? batCongKhai(graph) : tatCongKhai(graph)))" />
          Công khai: người dân lấy {{ t('phieu') }} mà không cần tài khoản
        </label>
        <template v-if="ck">
          <UiField id="p-ck-ma" label="Mã dịch vụ" :hint="`Người dân mở /dich-vu/${ck.ma}. Màn hình sảnh mở /man-hinh?dv=${ck.ma}.`">
            <input id="p-ck-ma" :class="control" maxlength="40" :value="ck.ma" @change="datCk({ ma: maTuTen(val($event)) })" />
          </UiField>
          <p class="text-small text-fog">Mục “Ai được gửi” ở trên là các nhóm được cấp {{ t('phieu') }} tại chỗ (kiosk, nhân viên {{ t('quay') }}).</p>
          <details>
            <summary class="cursor-pointer text-small font-medium">Nâng cao</summary>
            <div class="mt-3 grid grid-cols-2 gap-3">
              <UiField id="p-ck-tien-to" label="Chữ đầu của số" hint="1 đến 2 chữ cái, ví dụ A">
                <input id="p-ck-tien-to" :class="control" maxlength="2" :value="ck.tienTo" @change="datCk({ tienTo: chuanTienTo(val($event)) })" />
              </UiField>
              <UiField id="p-ck-tran" label="Số lấy từ xa mỗi ngày" hint="0: chỉ cấp tại chỗ">
                <input id="p-ck-tran" type="number" min="0" max="5000" :class="control" :value="ck.tranTuXa" @change="datCk({ tranTuXa: gioiHan(val($event), 0, 5000) })" />
              </UiField>
              <UiField id="p-ck-gio-mo" label="Nhận số từ">
                <input id="p-ck-gio-mo" type="time" :class="control" :value="ck.gioMo" @change="datCk({ gioMo: val($event) })" />
              </UiField>
              <UiField id="p-ck-gio-dong" label="Đến">
                <input id="p-ck-gio-dong" type="time" :class="control" :value="ck.gioDong" @change="datCk({ gioDong: val($event) })" />
              </UiField>
              <UiField id="p-ck-xen-ke" label="Xen kẽ ưu tiên" hint="Sau một người ưu tiên, gọi tối đa mấy người thường">
                <input id="p-ck-xen-ke" type="number" min="1" max="10" :class="control" :value="ck.xenKe" @change="datCk({ xenKe: gioiHan(val($event), 1, 10) })" />
              </UiField>
            </div>
          </details>
        </template>
        <label class="flex items-center gap-2 text-body">
          <input id="p-luu-tru" type="checkbox" :checked="graph.process.luuTru !== undefined" @change="emit('ops', datLuuTru(graph, on($event) ? 30 : null))" />
          Tự xóa {{ t('hoSo') }} sau khi kết thúc
        </label>
        <UiField v-if="graph.process.luuTru !== undefined" id="p-luu-tru-ngay" label="Giữ bao nhiêu ngày" hint="Từ 1 đến 3650 ngày">
          <input id="p-luu-tru-ngay" type="number" min="1" max="3650" :class="control" :value="graph.process.luuTru" @change="emit('ops', datLuuTru(graph, gioiHan(val($event), 1, 3650)))" />
        </UiField>
      </div>
     </div>
    </div>
  </component>
</template>
