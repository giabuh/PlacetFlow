<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the person has just done (done.ts), first thing on the page they land on: it takes the focus, which reads it once, leads to the next
     case, and stays until they go on. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import { holderText } from '../../../../server/requests/holder.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { done } from './done.ts'
import type { HandledRow } from './handled.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ next: String,
  // What this person handled, read again after the decision: where the case stands now.
  handled: { type: Array as PropType<Pick<HandledRow, 'processInstanceId' | 'waitingFor' | 'ending' | 'holder' | 'withSender' | 'paper' | 'ahead'>[]>, default: () => [] },
  callApi: { type: Function as PropType<CallApi>, default: api } })
const box = ref<HTMLElement | null>(null), said = ref<HTMLElement | null>(null)
// What the system does now, by the names the process gives its steps.
function ahead({ paper, ahead = [] }: Pick<HandledRow, 'paper' | 'ahead'>): string {
  const sure = ahead.filter((s) => !s.maybe), maybe = ahead.filter((s) => s.maybe).map((s) => `“${s.name}”`).join(', ')
  if (paper === 'issuing') return `Hệ thống đang làm bước “${sure.at(-1)?.name ?? `Cấp ${t('vanBan')}`}”.`
  if (!sure.length) return maybe ? `Tiếp theo có thể là ${maybe}.` : 'Hệ thống đang hoàn tất.'
  return `Tiếp theo là bước “${sure[0]!.name}”${maybe && `, trước đó có thể qua ${maybe}`}.`
}
const onward = computed(() => {
  const row = done.value?.approved && props.handled.find((h) => h.processInstanceId === done.value!.approved)
  if (!row) return ''
  if (row.ending) return row.paper === 'issued' ? `Đã cấp ${t('vanBan')}, không còn bước nào nữa.` : `Không còn bước nào nữa: ${row.ending}.`
  return !row.waitingFor || row.waitingFor === 'Đang xử lý tự động' ? `${ahead(row)} Bạn không cần làm gì.` : `Tiếp theo: ${row.holder ? holderText(row.holder) : row.waitingFor}.`
})
const applying = ref<'' | 'busy' | 'on'>(''), error = ref('')
watch(done, async (now) => {
  applying.value = error.value = ''
  if (!now) return
  now.seen = true
  await nextTick()
  box.value?.scrollIntoView?.({ block: 'nearest' })
  said.value?.focus?.({ preventScroll: true })
}, { immediate: true })
async function applyNow(view: string) {
  applying.value = 'busy'
  error.value = ''
  try {
    await props.callApi(`/lien-thong/nguon/${encodeURIComponent(view)}/ap-ngay`, { method: 'PUT', body: { apNgay: true } })
    applying.value = 'on'
  } catch (e) {
    applying.value = ''
    error.value = (e as Error).message || 'Chưa lưu được.'
  }
}
</script>

<template>
  <!-- No live region: the focus reads it, and it would be said twice. -->
  <div v-if="done" id="vua-xong" ref="box" class="mb-5 scroll-mt-below-topbar">
    <UiAlert :tone="done.left?.length ? 'wait' : 'good'" role="group">
      <div ref="said" tabindex="-1" class="focus:outline-none">
        <p class="font-semibold">{{ done.text }}</p>
        <p v-if="done.detail || onward" class="text-small text-steel">{{ [onward, done.detail].filter(Boolean).join(' ') }}</p>
      </div>
      <ul v-if="done.left?.length" class="mt-2 flex flex-col gap-1 text-small">
        <li v-for="(x, i) in done.left" :key="i"><a v-if="x.href" :href="x.href" class="font-semibold text-blue-deep underline underline-offset-2">{{ x.title }}</a><b v-else class="font-semibold">{{ x.title }}</b>: {{ x.why }}</li>
      </ul>
      <p v-if="applying === 'on'" role="status" class="mt-2 text-small">Từ nay không hỏi lại. Tắt lại ở <a :href="routeOf('lienThong', {}, { phieu: done.applyNow!.ticket })" class="font-semibold text-blue-deep underline underline-offset-2">Dữ liệu của phòng</a>.</p>
      <div v-else-if="done.applyNow" class="mt-2 flex flex-wrap items-center gap-2 text-small">
        <span>Lần sau, thay đổi từ {{ t('hoSo') }} đã duyệt của nguồn này không cần hỏi lại?</span>
        <UiButton size="sm" :loading="applying === 'busy'" @click="applyNow(done.applyNow.view)">Không cần hỏi lại</UiButton>
      </div>
      <p v-if="error" role="alert" class="mt-2 text-small text-red-deep">{{ error }}</p>
      <template v-if="next" #action><UiButton id="viec-tiep" size="sm" icon="arrow-right" :href="next">Mở việc tiếp theo</UiButton></template>
    </UiAlert>
  </div>
</template>
