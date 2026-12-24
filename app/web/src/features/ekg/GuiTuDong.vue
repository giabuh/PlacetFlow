<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Where approved changes are sent by themselves: the receive address and secret of each source a department's software keeps. The secret
     goes one way and is never shown again. -->
<script setup lang="ts">
import { ref } from 'vue'
import type { PhieuSourceGroup } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'

defineProps<{ sources: PhieuSourceGroup[] }>()
const emit = defineEmits<{ changed: [] }>()
const open = ref<{ source: PhieuSourceGroup; off: boolean } | null>(null)
const address = ref(''), secret = ref(''), problem = ref(''), saving = ref(false)
function start(source: PhieuSourceGroup, off = false) { address.value = secret.value = problem.value = ''; open.value = { source, off } }
async function save() {
  const { source, off } = open.value!
  saving.value = true
  problem.value = ''
  try {
    await api(`/admin/lien-thong/nguon/${encodeURIComponent(source.view)}/dich`, { method: 'PUT', body: off ? { diaChi: '', khoaBiMat: '' } : { diaChi: address.value.trim(), khoaBiMat: secret.value } })
    open.value = null
    toast({ title: off ? `Đã tắt gửi tự động cho ${source.nhan}` : `Đã bật gửi tự động cho ${source.nhan}` })
    emit('changed')
  } catch (e) { problem.value = (e as Error).message } finally { saving.value = false }
}
</script>

<template>
  <UiPanel v-if="sources.length" flush title="Gửi thay đổi sang phần mềm của phòng" description="Thay đổi đã duyệt được gửi thẳng tới địa chỉ này. Không có địa chỉ thì phòng tự sửa trong phần mềm của mình.">
    <ul class="divide-y divide-ash">
      <UiRow v-for="s in sources" :key="s.view" :title="s.nhan" :meta="s.phongBan">
        <template v-if="s.coDiaChi" #status><UiBadge tone="good">Đang gửi tự động</UiBadge></template>
        <template #action>
          <UiButton v-if="s.coDiaChi" variant="quiet-danger" :id="`tat-dich-${s.view}`" :aria-label="`Tắt gửi tự động: ${s.nhan}`" @click="start(s, true)">Tắt</UiButton>
          <UiButton :id="`dich-${s.view}`" :aria-label="`${s.coDiaChi ? 'Đổi địa chỉ' : 'Đặt địa chỉ'}: ${s.nhan}`" @click="start(s)">{{ s.coDiaChi ? 'Đổi địa chỉ' : 'Đặt địa chỉ' }}</UiButton>
        </template>
      </UiRow>
    </ul>
    <UiDialog :open="!!open" :danger="open?.off" :title="open?.off ? `Tắt gửi tự động cho ${open.source.nhan}?` : `Địa chỉ nhận của ${open?.source.nhan ?? ''}`" :confirm-label="open?.off ? 'Tắt' : 'Lưu'" :busy="saving"
      :confirm-disabled="!open?.off && (!address.trim() || secret.length < 16)" :description="open?.off ? 'Phòng sẽ tự sửa trong phần mềm của mình. Địa chỉ và khóa bí mật bị xóa.' : undefined" @close="open = null" @confirm="save">
      <div class="flex flex-col gap-3">
        <UiAlert v-if="problem" tone="error">{{ problem }}</UiAlert>
        <template v-if="open && !open.off">
          <UiField id="dia-chi-nhan" label="Địa chỉ nhận" required><input id="dia-chi-nhan" v-model="address" :class="input" type="url" maxlength="2000" autocomplete="off" placeholder="https://phanmem.example.vn/thay-doi"></UiField>
          <UiField id="khoa-bi-mat" label="Khóa bí mật" required hint="16 đến 200 ký tự. Không hiện lại sau khi lưu."><input id="khoa-bi-mat" v-model="secret" :class="input" type="password" maxlength="200" autocomplete="new-password"></UiField>
        </template>
      </div>
    </UiDialog>
  </UiPanel>
</template>
