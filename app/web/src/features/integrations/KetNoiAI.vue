<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How to connect Claude or ChatGPT to the MCP door (#/ket-noi-ai): the address, the client id, the steps, and what the door does and does not do. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import { t } from '../../core/terms.ts'

const CLIENT_ID = 'placetflow-mcp'
const address = `${location.origin}/mcp`
const copied = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = text
    clearTimeout(timer)
    timer = setTimeout(() => { copied.value = '' }, 2000) // so a second copy is announced again
  } catch { copied.value = '' } // blocked clipboard: the value stays on screen to select by hand
}

const claude = [
  'Mở Claude, vào Settings → Connectors → Add custom connector.',
  'Dán địa chỉ cửa MCP ở trên vào ô URL.',
  'Mở phần nâng cao, bật "Use your own OAuth client", điền OAuth Client ID là mã máy khách ở trên, để trống ô secret.',
  'Bấm Connect, đăng nhập bằng tài khoản PlacetFlow của bạn và đồng ý cấp quyền.',
]
const chatgpt = [
  'Mở ChatGPT, vào Settings → Apps & Connectors, bật developer mode.',
  'Tạo một connector mới, dán địa chỉ cửa MCP và điền mã máy khách ở trên.',
  'Đăng nhập bằng tài khoản PlacetFlow và đồng ý cấp quyền.',
]
const lam = [
  `Hỏi số liệu chi tiêu, ngân sách và tình trạng ${t('deNghi')} bằng lời thường; xem việc đang chờ bạn.`,
  `Duyệt các việc mà duyệt nhanh cho phép, trả lại hoặc từ chối kèm ý kiến, gửi ${t('deNghi')} và bổ sung ${t('deNghi')} bị trả lại (khi không cần tệp) thay bạn.`,
  'Mỗi lần bạn xác nhận đều được ghi lại, và quyết định niêm phong ghi rõ là qua MCP.',
  `Người quản trị ${t('quyTrinh')}: mô tả một ${t('quyTrinh')} mới để trợ lý thiết kế, chạy thử vài ca mẫu, rồi mở bản nháp trên khung vẽ; triển khai vẫn do bạn bấm trên web.`,
]
const web = [
  `Triển khai hoặc sửa ${t('quyTrinh')}, quản lý người dùng và vai trò, quy chế, liên thông dữ liệu, bản sao số, ${t('vanBan')} và thu hồi.`,
  `Nhắc việc và giao việc tạm thời; đính kèm tệp, kể cả bổ sung cần đính kèm tệp.`,
  'Việc có mức tác động cao hoặc chưa tính được, và xác nhận liên thông dữ liệu: trợ lý chỉ đưa đường dẫn về web.',
]
const biet = [
  'Những gì công cụ trả về được gửi cho dịch vụ AI bạn chọn, kể cả giá trị bạn đã nhập vào biểu mẫu.',
  'Máy chủ không phân biệt được người hay mô hình bấm xác nhận; thẻ xác nhận hiện đúng nội dung, hãy đọc trước khi đồng ý.',
  'Muốn ngắt kết nối: vào Tài khoản và mật khẩu, mở trang quản lý đăng nhập → Applications và gỡ "Trợ lý AI (Claude, ChatGPT)".',
  'Đăng nhập từ claude.ai mới được thử với một bản dựng thử trước đây, chưa với bản này; ChatGPT chưa thử, cách điền mã máy khách ở đó chưa được kiểm chứng.',
  'Claude và ChatGPT truy cập từ đám mây của họ nên cửa cần địa chỉ HTTPS công khai; Claude Code chạy được trên localhost.',
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="Địa chỉ để dán vào trợ lý" description="Hai giá trị bạn cần cho cả Claude và ChatGPT.">
      <dl class="flex flex-col gap-3">
        <div v-for="[label, what, value] in [['Địa chỉ cửa MCP', 'địa chỉ cửa MCP', address], ['Mã máy khách (OAuth Client ID)', 'mã máy khách', CLIENT_ID]]" :key="label" class="flex flex-wrap items-center gap-3">
          <dt class="w-full text-small font-semibold text-fog sm:w-60">{{ label }}</dt>
          <dd class="min-w-0 flex-1 rounded-input border border-smoke bg-paper px-3 py-2 font-mono text-small text-charcoal wrap-anywhere select-all">{{ value }}</dd>
          <UiButton size="sm" @click="copy(value)">{{ copied === value ? 'Đã chép' : `Chép ${what}` }}</UiButton>
          <span role="status" class="sr-only">{{ copied === value ? `Đã chép ${what}` : '' }}</span>
        </div>
      </dl>
    </UiPanel>

    <div class="grid gap-4 md:grid-cols-2">
      <UiPanel title="Kết nối Claude">
        <ol class="flex list-decimal flex-col gap-2 pl-5 text-body"><li v-for="s in claude" :key="s">{{ s }}</li></ol>
      </UiPanel>
      <UiPanel title="Kết nối ChatGPT" description="Chưa thử: các bước dưới đây theo hướng dẫn của ChatGPT, có thể khác trên máy bạn.">
        <ol class="flex list-decimal flex-col gap-2 pl-5 text-body"><li v-for="s in chatgpt" :key="s">{{ s }}</li></ol>
      </UiPanel>
    </div>

    <div class="grid gap-4 md:grid-cols-3">
      <UiPanel title="Làm được"><ul class="flex list-disc flex-col gap-2 pl-5 text-body"><li v-for="s in lam" :key="s">{{ s }}</li></ul></UiPanel>
      <UiPanel title="Phải làm trên web"><ul class="flex list-disc flex-col gap-2 pl-5 text-body"><li v-for="s in web" :key="s">{{ s }}</li></ul></UiPanel>
      <UiPanel title="Cần biết"><ul class="flex list-disc flex-col gap-2 pl-5 text-body"><li v-for="s in biet" :key="s">{{ s }}</li></ul></UiPanel>
    </div>
  </div>
</template>
