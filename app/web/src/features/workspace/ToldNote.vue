<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- On the page of a case whose result a group of the reader is told of (D62): why it opens for them, and "Đã đọc". -->
<script setup lang="ts">
import { inject, ref } from 'vue'
import { REFRESH } from '../../core/run.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import type { CallApi } from './live.ts'

const props = defineProps<{ id: string; read: boolean; callApi: CallApi }>()
const refresh = inject(REFRESH, async () => {}) // the home page shows it no more
const marked = ref(props.read)
const busy = ref(false)
const failed = ref('')
const said = ref<HTMLElement | null>(null)
async function mark() {
  busy.value = true
  failed.value = ''
  try {
    await props.callApi(`/told/${encodeURIComponent(props.id)}/read`, { method: 'POST' })
    marked.value = true
    said.value?.focus?.()
    void refresh()
  } catch (e) { failed.value = (e as Error)?.message || 'Lỗi không rõ' } finally { busy.value = false }
}
</script>

<template>
  <UiPanel title="Để bạn biết">
    <div class="flex flex-col items-start gap-3">
      <p ref="said" tabindex="-1" class="text-body focus:outline-none">Nhóm của bạn được báo kết quả này. Bạn không phải làm gì, và xem lại được trong 30 ngày kể từ ngày có kết quả.</p>
      <UiAlert v-if="failed" tone="error">Chưa đánh dấu được: {{ failed }}</UiAlert>
      <p v-if="marked" role="status" class="flex items-center gap-2 text-steel"><UiIcon name="circle-check" class="text-green" />Bạn đã đọc.</p>
      <UiButton v-else id="told-read" size="sm" :disabled="busy" @click="mark">Đã đọc</UiButton>
    </div>
  </UiPanel>
</template>
