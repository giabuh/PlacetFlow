<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, inject, ref, watch, type PropType } from 'vue'
import type { CustomerEntry } from '../../../../server/studio/enrollment/tracking.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE, RELOAD, ROUTE } from '../../core/run.ts'
import { shortDateTime } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
const props = defineProps({ callApi: { type: Function as PropType<CallApi>, default: api } })
const route = inject(ROUTE)!
const navigate = inject(NAVIGATE)!
const reload = inject(RELOAD)!
const id = computed(() => route.value.query.dangKy)
const rows = ref<CustomerEntry[]>([])
const selected = ref<CustomerEntry>()
const account = ref<string | null>(null) // null: no enrollment application is in use, so there is no link to receive
const message = ref('')
const error = ref('')
const pending = ref(false)
const retry = ref(0)
const labels = { checking:'Đang xét duyệt', received: 'Chờ xác nhận', processing: 'Đang ghi danh', placement: 'Chờ xếp lớp', placed: 'Đã xếp lớp', closed: 'Đã đóng' }
const next = {
  checking: 'Yêu cầu đang được xét duyệt. Bạn chưa cần thực hiện thêm thao tác nào.',
  received: 'Nhân viên sẽ liên hệ để xác nhận khóa học và học phí.',
  processing: 'Nơi tiếp nhận đang kiểm tra thông tin ghi danh.',
  placement: 'Thông tin đã được xác nhận. Nhân viên đang sắp xếp lớp học.',
  placed: 'Bạn đã được xếp lớp. Liên hệ nơi tiếp nhận nếu cần thêm thông tin.',
  closed: 'Yêu cầu này đã dừng. Bạn có thể liên hệ nơi tiếp nhận để biết thêm chi tiết.',
}
function open(value?: string) {
  navigate('mine', {}, { ...route.value.query, dangKy: value })
}
async function copy() {
  try { await navigator.clipboard.writeText(account.value!); message.value = 'Đã sao chép mã tài khoản.' }
  catch { message.value = 'Hãy chọn và sao chép mã bên trên.' }
}
watch([id, reload, retry], async ([key],_,onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  error.value = message.value = ''
  selected.value = undefined
  pending.value = true
  try {
    if (key) {
      const result = await props.callApi<CustomerEntry>('/studio/mine/' + encodeURIComponent(key))
      if (active) selected.value = result
    } else {
      const result = await props.callApi<{ account: string | null; items: CustomerEntry[] }>('/studio/mine')
      if (!active) return
      account.value = result.account
      rows.value = result.items
    }
  } catch (e) {
    if (active) {
      rows.value = []
      error.value = (e as {status?:number}).status === 404 ? 'Không tìm thấy yêu cầu đăng ký của bạn.' : 'Chưa tải được yêu cầu đăng ký của bạn.'
    }
  } finally { if (active) pending.value = false }
}, { immediate: true })
</script>
<template>
  <UiAlert v-if="error" tone="error" :class="!id && 'mt-4'">
    {{ error }}
    <UiButton size="sm" @click="retry++">Tải lại</UiButton>
    <UiButton v-if="id" variant="link" @click="open()">Về danh sách</UiButton>
  </UiAlert>
  <p v-else-if="pending && id" role="status">Đang tải tiến độ…</p>
  <UiPanel v-else-if="selected" :title="selected.course" :description="selected.heading">
    <template #actions><UiButton size="sm" @click="open()">Về danh sách</UiButton></template>
    <div class="space-y-2">
      <p class="font-semibold text-blue-deep">{{ labels[selected.state] }}</p>
      <p class="text-body">{{ next[selected.state] }}</p>
      <p class="text-small text-steel">Đã gửi {{ shortDateTime(selected.received) }}</p>
    </div>
  </UiPanel>
  <section v-else-if="!id && (account || rows.length)" class="mt-4 min-w-0 space-y-2">
    <UiPanel v-if="rows.length" title="Đăng ký khóa học của tôi" flush>
      <ul class="divide-y divide-ash">
        <li v-for="row in rows" :key="row.id">
          <button class="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-paper focus-visible:underline" @click="open(row.id)">
            <span class="min-w-0 wrap-anywhere"><strong>{{ row.course }}</strong><span class="block text-small text-steel">{{ row.heading }} · {{ shortDateTime(row.received) }}</span></span>
            <span class="text-small font-semibold text-blue-deep">{{ row.state === 'placement' || row.state === 'processing' ? 'Xem tiến độ' : labels[row.state] + ' →' }}</span>
          </button>
        </li>
      </ul>
      <p v-if="rows.length === 100" class="px-4 py-2 text-small text-steel">Đang hiển thị 100 yêu cầu mới nhất.</p>
    </UiPanel>
    <details v-if="account" class="text-small text-steel">
      <summary class="cursor-pointer py-2 font-semibold">Mã tài khoản để nhận liên kết đăng ký</summary>
      <p>Gửi mã này cho nơi tiếp nhận để họ cấp quyền cho tài khoản của bạn.</p>
      <div class="my-2 flex flex-wrap items-center gap-2">
        <code class="select-all wrap-anywhere">{{ account }}</code>
        <UiButton size="sm" @click="copy">Sao chép mã</UiButton>
      </div>
      <p role="status">{{ message }}</p>
    </details>
  </section>
</template>
