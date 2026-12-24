<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The two lines a person needs to sign in for the first time, shown this once to whoever made the account or a new password. -->
<script lang="ts">
export type Handed = { id: string; username: string; name: string; password: string | null; isNew: boolean; note?: string }
</script>

<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { PasswordResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import { RUN } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'

const props = defineProps<{ it: Handed; busy?: string }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const run = inject(RUN)!
const password = ref(props.it.password)
const error = ref('')
const lines = ref<HTMLElement | null>(null)
const byHand = ref(false) // the browser did not let the page copy: the lines are selected instead
const title = computed(() => (props.it.isNew ? `Đã tạo tài khoản cho ${props.it.name}` : `Mật khẩu mới của ${props.it.name}`))

const site = `${location.origin}${location.pathname}`

async function copy() {
  byHand.value = false
  try {
    await navigator.clipboard.writeText(`Địa chỉ: ${site}\nTên đăng nhập: ${props.it.username}\nMật khẩu tạm: ${password.value}`)
    toast({ title: 'Đã sao chép địa chỉ, tên đăng nhập và mật khẩu' })
  } catch {
    byHand.value = true
    if (lines.value) globalThis.getSelection?.()?.selectAllChildren(lines.value)
  }
}
const make = () => run('Đang tạo mật khẩu…', async () => {
  error.value = ''
  try {
    password.value = (await api<PasswordResponse>(`/users/${encodeURIComponent(props.it.id)}/password`, { method: 'POST', body: {} })).password ?? null
    emit('changed')
  } catch (e) { error.value = (e as Error).message }
})
</script>

<template>
  <UiDialog open info persistent :close-label="password ? 'Xong' : 'Để sau'" close-id="handover-done" :title="title" @close="emit('close')">
    <template v-if="password">
      <p class="text-body">Gửi riêng cho người này ba dòng dưới đây. Họ sẽ đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
      <dl ref="lines" class="grid grid-cols-label-value gap-x-4 gap-y-2 rounded-input border border-ash bg-paper px-3.5 py-3 text-body">
        <dt class="text-steel">Địa chỉ</dt><dd id="handover-site" class="font-mono font-medium break-all select-all">{{ site }}</dd>
        <dt class="text-steel">Tên đăng nhập</dt><dd class="font-mono font-medium break-all select-all">{{ it.username }}</dd>
        <dt class="text-steel">Mật khẩu tạm</dt><dd id="handover-password" class="font-mono font-medium break-all select-all">{{ password }}</dd>
      </dl>
      <UiButton id="handover-copy" icon="copy" wrap class="self-start" data-autofocus @click="copy">Sao chép để gửi</UiButton>
      <UiAlert v-if="byHand" id="handover-by-hand" tone="wait">Trình duyệt không cho trang tự sao chép. Ba dòng trên đã được chọn sẵn: nhấn Ctrl+C, hoặc trên điện thoại giữ ngón tay vào chỗ đã chọn rồi bấm Sao chép.</UiAlert>
      <p class="text-small text-steel">Mật khẩu này chỉ hiện một lần. Nếu lỡ mất, mở người này trong danh sách rồi bấm Cấp lại mật khẩu.</p>
    </template>
    <template v-else>
      <UiAlert tone="wait">{{ it.note ? `${it.note}. ` : '' }}Tài khoản chưa có mật khẩu nên người này chưa đăng nhập được.</UiAlert>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiButton id="handover-make" class="self-start" data-autofocus :disabled="!!busy" @click="make">Tạo mật khẩu tạm</UiButton>
    </template>
  </UiDialog>
</template>
