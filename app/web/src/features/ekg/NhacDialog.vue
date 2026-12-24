<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Reminds whoever holds a late step, for all its late cases at once (POST /api/ban-tin/nhac). Who gets the message is read and named
     before anything is sent; one message per person, step and day. -->
<script setup lang="ts">
import { ref, watch, type PropType } from 'vue'
import type { BanTinNhacResponse, BanTinNhacXemResponse } from '../../../../server/ekg/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { t } from '../../core/terms.ts'
import { nhacFeedback, peopleText, reminderWhere, type NhacFeedback } from './nhac.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'

export type NhacItem = { key: string; step: string; process: string } // key: the item of the bulletin
type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ item: { type: Object as PropType<NhacItem | null>, default: null }, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits<{ close: []; done: [said: NhacFeedback] }>()
const who = ref<BanTinNhacXemResponse | null>(null)
const error = ref('')
const sending = ref(false)

watch(() => props.item?.key, async (key) => {
  who.value = null
  error.value = ''
  if (!key) return
  try {
    const found = await props.callApi<BanTinNhacXemResponse>(`/ban-tin/nhac?key=${encodeURIComponent(key)}`)
    if (props.item?.key === key) who.value = found
  } catch (e) {
    if (props.item?.key === key) error.value = (e as Error).message
  }
})
async function send() {
  if (sending.value || !who.value?.nguoiNhan.length) return
  sending.value = true
  error.value = ''
  try {
    emit('done', nhacFeedback(await props.callApi<BanTinNhacResponse>('/ban-tin/nhac', { method: 'POST', body: { key: props.item!.key } })))
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <UiDialog :open="!!item" title="Nhắc người đang giữ" confirm-label="Gửi lời nhắc" :confirm-disabled="!who?.nguoiNhan.length" :busy="sending" @close="emit('close')" @confirm="send">
    <p v-if="item" class="wrap-anywhere">Lời nhắc nói về mọi {{ t('hoSo') }} quá hạn ở bước “{{ item.step }}” của {{ item.process }}. Mỗi người chỉ được nhắc một lần mỗi ngày.</p>
    <p v-if="!who && !error" role="status" class="text-fog">Đang xem ai sẽ nhận…</p>
    <template v-else-if="who">
      <p v-if="who.nguoiNhan.length" id="nhac-ai" class="wrap-anywhere"><strong>{{ peopleText(who.nguoiNhan) }}</strong> {{ reminderWhere(who.kenh) }}</p>
      <p v-else-if="!who.daNhac.length">Không có ai khác để nhắc.</p>
      <p v-if="who.daNhac.length" class="text-steel wrap-anywhere">Hôm nay {{ peopleText(who.daNhac) }} đã được nhắc rồi.</p>
    </template>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  </UiDialog>
</template>
