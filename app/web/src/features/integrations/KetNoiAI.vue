<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How to connect Claude or ChatGPT to the MCP door (#/ket-noi-ai): choose one, follow the steps, each with the value it needs beside it.
     The words of the machine are under "Chi tiết kỹ thuật". -->
<script setup lang="ts">
import { ref } from 'vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiSegment from '../../ui/UiSegment.vue'
import { t } from '../../core/terms.ts'

defineProps<{ admin?: boolean }>()
const CLIENT_ID = 'placetflow-mcp'
const address = `${location.origin}/mcp`
// Both services call from the internet: a page on this machine or inside the office cannot be reached.
const site = location.origin
const { protocol, hostname } = new URL(location.origin)
const reachable = protocol === 'https:' && /\.[a-z][a-z0-9-]*$/i.test(hostname) && !/\.(local|localhost|internal|lan|home|test)$/i.test(hostname)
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

type Step = { text: string; value?: string; what?: string }
const ADDRESS = { value: address, what: 'địa chỉ kết nối' }
const ID = { value: CLIENT_ID, what: 'mã kết nối' }
const chosen = ref<'claude' | 'chatgpt'>('claude')
const steps: Record<'claude' | 'chatgpt', Step[]> = {
  claude: [
    { text: 'Mở Claude, vào Settings → Connectors → Add custom connector.' },
    { text: 'Dán địa chỉ này vào ô URL.', ...ADDRESS },
    { text: 'Mở phần nâng cao (Advanced settings), dán mã này vào ô OAuth Client ID. Ô còn lại để trống.', ...ID },
    { text: 'Bấm Connect, đăng nhập bằng tài khoản PlacetFlow của bạn và đồng ý.' },
  ],
  chatgpt: [
    { text: 'Mở ChatGPT, vào Settings → Apps & Connectors, bật Developer mode.' },
    { text: 'Tạo một connector mới và dán địa chỉ này.', ...ADDRESS },
    { text: 'Dán mã này vào ô OAuth Client ID.', ...ID },
    { text: 'Đăng nhập bằng tài khoản PlacetFlow của bạn và đồng ý.' },
  ],
}
const may = [
  `Trợ lý chỉ thấy những gì bạn được xem, và trả lời về ${t('hopViec')}, ${t('deNghi')} và chi tiêu của bạn.`,
  `Muốn gửi, duyệt hay sửa gì, trợ lý đều hỏi lại và chỉ làm khi bạn đồng ý. Việc quan trọng thì trợ lý đưa bạn về PlacetFlow để tự làm.`,
  'Những gì trợ lý đọc được sẽ gửi tới dịch vụ AI bạn chọn.',
]
const technical = [
  `Địa chỉ kết nối là một cửa MCP (Model Context Protocol), đăng nhập bằng OAuth. Trợ lý không đính kèm tệp được; việc cần tệp hoặc có tác động cao thì trợ lý đưa đường dẫn về trang này.`,
  'Mỗi lần xác nhận đều được ghi lại, kèm việc nó đến từ trợ lý. Máy chủ không phân biệt được người hay mô hình bấm đồng ý, nên hãy đọc thẻ xác nhận trước.',
]
const forAdmin = [
  'Claude và ChatGPT truy cập từ đám mây của họ nên cần địa chỉ HTTPS công khai; Claude Code chạy được trên localhost.',
  'Đăng nhập từ claude.ai mới được thử với một bản dựng trước đây, chưa với bản này. ChatGPT chưa được thử.',
  `Người quản trị ${t('quyTrinh')} có thể nhờ trợ lý soạn ${t('quyTrinh')} mới thành bản nháp; đưa vào sử dụng vẫn do bạn bấm trên trang.`,
]
</script>

<template>
  <div class="flex max-w-4xl flex-col gap-4">
    <UiPanel title="Các bước kết nối">
      <UiSegment v-model="chosen" label="Trợ lý bạn dùng" :items="[{ id: 'claude', label: 'Claude' }, { id: 'chatgpt', label: 'ChatGPT' }]" />
      <UiAlert v-if="!reachable" id="not-reachable" tone="wait" class="mt-4">Chưa nối được: {{ site }} chưa mở ra internet, còn Claude và ChatGPT cần một địa chỉ https công khai.
        {{ admin ? 'Hãy đặt tên miền và https cho máy chủ này trước, rồi làm các bước dưới đây ở địa chỉ mới.' : 'Hãy nhờ quản trị hệ thống. Khi trang có địa chỉ mới, mở lại trang này để làm các bước dưới đây.' }}</UiAlert>
      <ol class="mt-4 flex flex-col gap-4">
        <li v-for="(s, i) in steps[chosen]" :key="chosen + i" class="flex gap-3">
          <span class="grid size-6 shrink-0 place-items-center rounded-pill bg-paper text-small font-semibold text-slate tabular-nums" aria-hidden="true">{{ i + 1 }}</span>
          <div class="min-w-0 flex-1">
            <p>{{ s.text }}</p>
            <div v-if="s.value" class="mt-2 flex flex-wrap items-center gap-2">
              <code class="min-w-0 rounded-input border border-ash bg-paper px-3 py-2 font-mono text-small text-charcoal wrap-anywhere select-all">{{ s.value }}</code>
              <UiButton size="sm" icon="copy" @click="copy(s.value)">{{ copied === s.value ? 'Đã sao chép' : `Sao chép ${s.what}` }}</UiButton>
              <span v-if="s.value === address && !reachable" class="text-small text-amber">Địa chỉ này chưa dùng được</span>
              <span role="status" class="sr-only">{{ copied === s.value ? `Đã sao chép ${s.what}` : '' }}</span>
            </div>
          </div>
        </li>
      </ol>
      <p v-if="chosen === 'chatgpt'" class="mt-4 text-small text-fog">Tên các mục trong ChatGPT có thể khác trên máy bạn.</p>
    </UiPanel>

    <UiPanel title="Trợ lý được làm gì">
      <ul class="flex list-disc flex-col gap-2 pl-5"><li v-for="s in may" :key="s">{{ s }}</li></ul>
      <p class="mt-3 text-small text-fog">Ngắt kết nối: mở menu tài khoản → Tài khoản và mật khẩu → Mở trang quản lý đăng nhập → Applications, rồi gỡ “Trợ lý AI (Claude, ChatGPT)”.</p>
    </UiPanel>

    <UiDisclosure framed summary="Chi tiết kỹ thuật">
      <ul class="mt-2 flex list-disc flex-col gap-2 pl-5 text-small"><li v-for="s in [...technical, ...admin ? forAdmin : []]" :key="s">{{ s }}</li></ul>
    </UiDisclosure>
  </div>
</template>
