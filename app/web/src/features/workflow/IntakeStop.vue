<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Ngừng nhận hồ sơ mới" and back again (D51), the same from the list of processes and from the editor. Stopping asks first and says what
     happens to the open cases; taking cases again does not ask. -->
<script setup lang="ts">
import { inject, ref } from 'vue'
import { RUN } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'

type Target = { key: string; name: string; running: number }
const props = defineProps<{ busy?: string; callApi: (path: string, options: { method: string; body: unknown }) => Promise<unknown> }>()
const emit = defineEmits<{ changed: [] }>()
const run = inject(RUN)!
const asking = ref<Target | null>(null)
const error = ref('')
const set = ({ key, name }: Target, open: boolean) => run('Đang lưu…', async () => {
  try { await props.callApi(`/admin/processes/${encodeURIComponent(key)}/intake`, { method: 'POST', body: { open } }) } catch (e) {
    if (open) toast({ title: `Chưa mở lại được ${name}`, message: (e as Error).message, tone: 'bad' })
    else error.value = (e as Error).message
    return
  }
  asking.value = null
  toast({ title: open ? `${name} nhận ${t('hoSo')} mới trở lại` : `Đã ngừng nhận ${t('hoSo')} mới: ${name}`, message: open ? '' : `Mở lại lúc nào cũng được trong menu “⋯”.` })
  emit('changed')
})
defineExpose({
  stop: (target: Target) => { error.value = ''; asking.value = target },
  resume: (target: Target) => set(target, true),
})
</script>

<template>
  <UiDialog v-if="asking" open :busy="!!busy" :title="`Ngừng nhận ${t('hoSo')} mới cho “${asking.name}”?`"
    :description="`Không ai gửi thêm được, kể cả từ liên kết đã chia sẻ. ${asking.running ? `${asking.running} ${t('hoSo')} đang xử lý vẫn đi tiếp tới khi xong. ` : ''}Bạn mở lại được bất cứ lúc nào.`"
    confirm-label="Ngừng nhận" @close="asking = null" @confirm="set(asking, false)">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  </UiDialog>
</template>
