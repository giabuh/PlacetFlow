<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The sender takes a request back while nobody has worked on it. The dialog says what happens, and holds a failure where it was
     pressed: pressing again is safe, since a request already taken back just answers so. -->
<script setup lang="ts">
import { inject, ref, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { REFRESH } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'

const props = defineProps({ id: { type: String, required: true }, title: { type: String, required: true }, disabled: Boolean,
  callApi: { type: Function as PropType<<T = unknown>(path: string, opts?: ApiOptions) => Promise<T>>, default: api } })
// changed: the request stands elsewhere now, so whoever shows it reads it again.
const emit = defineEmits<{ changed: [] }>()
const refresh = inject(REFRESH, null)
const open = ref(false)
const busy = ref(false)
const problem = ref('')
const late = ref('') // somebody was first: nothing is left to confirm

function ask() {
  problem.value = late.value = ''
  open.value = true
}
async function send() {
  busy.value = true
  problem.value = ''
  try {
    await props.callApi(`/requests/${encodeURIComponent(props.id)}/withdraw`, { method: 'POST', body: {} })
    open.value = false
    toast({ title: `Đã rút lại ${t('deNghi')}`, message: props.title })
    emit('changed')
    refresh?.()
  } catch (e) {
    if ((e as ApiError).body?.code === 'withdraw-late') late.value = (e as Error).message
    else problem.value = isNoAnswer(e) ? `Mất kết nối nên chưa rõ ${t('deNghi')} đã được rút lại hay chưa. Bấm lại để hoàn tất.` : (e as Error).message
  } finally {
    busy.value = false
  }
}
function close() {
  open.value = false
  // After a failure the request may stand elsewhere than this page says.
  if (late.value || problem.value) { emit('changed'); refresh?.() }
}
</script>

<template>
  <UiButton id="withdraw" variant="quiet" :disabled="disabled || busy" @click="ask">Rút lại {{ t('deNghi') }}</UiButton>
  <UiDialog v-if="late" :open="open" title="Không rút lại được nữa" :description="late" info @close="close" />
  <UiDialog v-else :open="open" :title="`Rút lại ${t('deNghi')} này?`" :confirm-label="`Rút lại ${t('deNghi')}`" cancel-label="Không rút" :busy="busy" @close="close" @confirm="send">
    <p class="font-semibold wrap-anywhere">{{ title }}</p>
    <ul class="flex list-disc flex-col gap-1.5 pl-5">
      <li>{{ T('deNghi') }} dừng lại, không ai phải xử lý nữa.</li>
      <li>Bạn vẫn xem lại được trong danh sách đã gửi, với trạng thái “Đã rút lại”.</li>
      <li>Không khôi phục được. Muốn gửi lại, bạn tạo {{ t('deNghi') }} mới, nội dung cũ được điền sẵn.</li>
    </ul>
    <UiAlert v-if="problem" tone="error">{{ problem }}</UiAlert>
  </UiDialog>
</template>
