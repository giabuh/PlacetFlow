<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Somebody who has an account already comes to a unit: chosen here, or named as its approver just before and asked about. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref } from 'vue'
import type { UnitSummary, UserListRow } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { nameOf } from './people.ts'
import PersonPick from './PersonPick.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'

// Mounted while it is open. person: who was just named as approver; without one, somebody is looked for.
const props = defineProps<{ unit: { ma: string; ten: string }; person: UserListRow | null; units: UnitSummary[]; managed: Set<string>; busy?: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const run = inject(RUN)!

const who = ref<UserListRow | null>(props.person)
const title = ref(props.person ? `Trưởng ${props.unit.ten}` : '')
const missing = ref('')
const error = ref('')
const from = computed(() => who.value?.unit && (props.units.find((u) => u.ma === who.value!.unit)?.ten ?? who.value.unit))
function choose(u: UserListRow) {
  who.value = u
  title.value = u.title || 'Nhân viên'
  error.value = ''
  nextTick(() => document.getElementById('move-title')?.focus())
}
function save() {
  const u = who.value
  if (!u) return
  missing.value = title.value.trim() ? '' : 'Nhập chức vụ.'
  if (missing.value) return nextTick(() => document.getElementById('move-title')?.focus())
  if (!u.email) { error.value = `${nameOf(u)} chưa có email. Hãy mở người này trong danh sách, điền email rồi đổi ${t('donVi')} ở đó.`; return }
  return run('Đang lưu…', async () => {
    error.value = ''
    const roles = u.roles.filter((r) => !props.managed.has(r)) // sent as they were shown: moving changes none
    try {
      await api(`/users/${encodeURIComponent(u.id)}`, { method: 'PUT', body: { firstName: u.firstName, lastName: u.lastName, email: u.email, roles, had: roles, unit: props.unit.ma, title: title.value.trim() } })
    } catch (e) { error.value = (e as Error).message; return }
    toast({ title: `${nameOf(u)} đã thuộc ${props.unit.ten}` })
    emit('changed')
    emit('close')
  })
}
</script>

<template>
  <UiDialog open :title="person ? `${from ? 'Chuyển' : 'Thêm'} ${nameOf(person)} vào ${unit.ten}?` : `Chọn người vào ${unit.ten}`" :description="person ? undefined : 'Người đã có tài khoản. Họ giữ tên đăng nhập, mật khẩu và vai trò đang có.'"
    :confirm-label="from ? 'Chuyển vào đây' : 'Thêm vào đây'" :cancel-label="person ? 'Để nguyên' : 'Hủy'" :confirm-disabled="!who" :busy="!!busy" @close="emit('close')" @confirm="save">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <PersonPick v-if="!who" id="move" label="Tìm người đã có tài khoản" :exclude="[]" none="" data-autofocus @pick="choose" @failed="error = $event" />
      <template v-else>
        <p id="move-who" class="text-body wrap-anywhere"><b class="font-semibold">{{ nameOf(who) }}</b>{{ from ? ` đang ở ${from}${who.title ? `, ${who.title}` : ''}. Người này sẽ rời ${from}.` : ` chưa thuộc ${t('donVi')} nào.` }}
          {{ person ? `Bạn vừa chọn họ làm ${t('nguoiDuyet')} của ${unit.ten}.` : `${T('deNghi')} họ gửi sẽ do ${t('nguoiDuyet')} của ${unit.ten} duyệt.` }}</p>
        <UiField id="move-title" v-slot="{ attrs }" label="Chức vụ" required :error="missing"><input id="move-title" v-bind="attrs" v-model="title" :class="input" maxlength="100" autocomplete="off" /></UiField>
      </template>
    </div>
  </UiDialog>
</template>
