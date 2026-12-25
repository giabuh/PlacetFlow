<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Whether the system runs, in one sentence; then only what is in trouble, with what it stops and what to do. For quan-tri-he-thong,
     measured on open and on demand (the server remembers its answer for 5 s). -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted } from 'vue'
import type { HopDenStatus, ServiceStatus, SystemStatusResponse, WebhookStatus } from '../../../../server/system/types.ts'
import { api, kc } from '../../core/api.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { pages } from '../../layout/nav.ts'
import { number, shortDateTime } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { card } from '../../ui/classes.ts'
import { STILL_ODD, noticesOf, stateOf, troubleOf, verdictOf } from './status-view.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiTable from '../../ui/UiTable.vue'

// mcp: an outside assistant may be connected here.
const props = withDefaults(defineProps<{ userRoles?: string[]; mcp?: boolean; busy?: string }>(), { userRoles: () => [] })
const run = inject(RUN)!

const CLOCK = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

const services = ref<ServiceStatus[]>([])
const webhook = ref<WebhookStatus | null>(null)
const log = ref<HopDenStatus | null>(null)
const checkedAt = ref('')
const failed = ref('')

const load = () => run('Đang kiểm tra…', async () => {
  try {
    const answer = await api<SystemStatusResponse>('/admin/status')
    services.value = answer.services ?? []
    webhook.value = answer.webhook ?? null
    log.value = answer.hopDen ?? null
    checkedAt.value = answer.checkedAt
    failed.value = ''
  } catch (e) { failed.value = (e as Error).message }
})

const notices = computed(() => noticesOf(webhook.value, log.value))
const verdict = computed(() => verdictOf(services.value, notices.value.length))
const LOOK = { good: ['circle-check', 'text-green'], wait: ['triangle-alert', 'text-amber'], bad: ['circle-alert', 'text-red'] } as const
const troubles = computed(() => [...services.value.filter((s) => !s.ok).map(troubleOf), ...notices.value])
const webhookLine = computed(() => {
  const w = webhook.value
  if (!w) return ''
  if (!w.on) return ''
  return [w.lastSent ? `gửi gần nhất ${shortDateTime(w.lastSent)}` : 'chưa gửi tin nào', w.pending !== undefined && `${number(w.pending, 0)} tin chờ`, w.failed !== undefined && `${number(w.failed, 0)} tin lỗi`].filter(Boolean).join(' · ')
})
// Only for whoever installs the system.
const webhookSetup = computed(() => (webhook.value && !webhook.value.on ? `${webhook.value.note ? `${webhook.value.note}. ` : ''}Đặt WEBHOOK_URL và WEBHOOK_SECRET trong tệp .env trên máy chủ, cùng chỗ với docker-compose.yml, rồi khởi động lại ứng dụng.` : ''))
const rows = computed(() => [
  ...services.value.map((s) => ({ id: s.id, label: s.label, state: stateOf(s), tone: s.off ? 'neutral' : s.ok ? 'good' : troubleOf(s).tone, ms: s.off ? '' : `${number(s.ms, 0)} ms`, note: s.note ?? (s.id === 'ai' && s.off ? 'Trợ lý vẫn trả lời, theo quy tắc có sẵn.' : '') })),
  ...webhook.value ? [{ id: 'webhook', label: 'Báo tin sang phần mềm khác (webhook)', state: webhook.value.on ? 'Hoạt động' : 'Chưa bật', tone: webhook.value.on ? 'good' : 'neutral', ms: '', note: webhookLine.value }] : [],
])
const columns = [{ key: 'label', label: 'Dịch vụ', primary: true, class: 'min-w-48' }, { key: 'state', label: 'Trạng thái' }, { key: 'ms', label: 'Trả lời sau', class: 'text-right whitespace-nowrap' }, { key: 'note', label: 'Ghi chú', class: 'w-1/2 min-w-40 wrap-anywhere' }]
const mcpSetup = computed(() => (props.mcp ? '' : 'Đặt MCP_ENABLED=1 trong tệp .env trên máy chủ, cùng chỗ với docker-compose.yml, rồi khởi động lại ứng dụng.'))
// Everything that can be joined to other software, in one place; each is set up on its own page.
const links = computed(() => [
  { id: 'assistant', title: 'Claude hoặc ChatGPT', meta: `Để hỏi và làm việc với PlacetFlow ngay trong Claude hoặc ChatGPT. ${props.mcp ? 'Mỗi người tự nối bằng tài khoản của mình.' : 'Chưa bật: người đã cài hệ thống bật trên máy chủ. Không bật thì mọi trang vẫn dùng như thường.'}`, href: props.mcp ? routeOf('ketNoiAI') : '' },
  { id: 'data', title: pages().cauHinhDuLieu.title, meta: 'Lấy dữ liệu từ phần mềm của từng phòng về, và gửi thay đổi đã duyệt sang.', href: routeOf('cauHinhDuLieu') },
  { id: 'webhook', title: 'Báo tin sang phần mềm khác', meta: webhook.value?.on ? `Đang bật: ${webhookLine.value}.` : 'Chưa bật: người đã cài hệ thống bật trên máy chủ.', href: '' },
  { id: 'plugins', title: pages().plugins.title, meta: pages().plugins.desc, href: routeOf('plugins') },
])
const setup = computed<Record<string, string>>(() => ({ assistant: mcpSetup.value, webhook: webhookSetup.value }))
async function copy(command: string) {
  try { await navigator.clipboard.writeText(command); toast({ title: 'Đã sao chép lệnh' }) } catch { toast({ title: 'Không sao chép được', message: 'Hãy chọn lệnh và sao chép bằng tay.', tone: 'bad' }) }
}
// Everything runs and somebody still complains: what whoever supports the installation asks for first.
async function copyState() {
  const lines = [`PlacetFlow ${location.origin}, ${shortDateTime(checkedAt.value)}`, ...rows.value.map((r) => `${r.label}: ${[r.state, r.ms, r.note].filter(Boolean).join(', ')}`)]
  try { await navigator.clipboard.writeText(lines.join('\n')); toast({ title: 'Đã sao chép tình trạng' }) } catch { toast({ title: 'Không sao chép được', message: 'Hãy mở “Xem tất cả dịch vụ” ở dưới và chụp màn hình.', tone: 'bad' }) }
}
const consoleUrl = `${kc.authServerUrl ?? ''}/admin/${kc.realm}/console/`

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="pages().system.title">
      <template #actions><UiButton id="status-again" variant="primary" icon="refresh-cw" :disabled="!!busy" @click="load">Kiểm tra lại</UiButton></template>
    </UiPageHeader>
    <UiAlert v-if="failed" tone="error">Chưa kiểm tra được: {{ failed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-if="!checkedAt && !failed" role="status" class="text-steel">Đang kiểm tra…</p>

    <template v-if="checkedAt">
      <section id="status-verdict" :class="card" class="flex items-start gap-3 p-4.5" role="status">
        <UiIcon :name="LOOK[verdict.tone][0]" class="mt-0.5 size-6 shrink-0" :class="LOOK[verdict.tone][1]" />
        <div class="min-w-0">
          <h2 class="font-display text-heading font-bold wrap-anywhere">{{ verdict.title }}</h2>
          <p v-if="verdict.text" class="mt-0.5 text-body wrap-anywhere">{{ verdict.text }}</p>
          <div v-if="verdict.tone === 'good'" id="status-still" class="mt-2 flex flex-col items-start gap-2 text-body">
            <p>{{ STILL_ODD }}</p>
            <UiButton id="status-copy" size="sm" icon="copy" wrap @click="copyState">Sao chép tình trạng để gửi</UiButton>
          </div>
          <p class="mt-2 text-small text-fog">{{ failed ? 'Lần kiểm tra gần nhất' : 'Đã kiểm tra' }} lúc {{ CLOCK.format(new Date(checkedAt)) }}</p>
        </div>
      </section>

      <UiPanel v-if="troubles.length" title="Cần xem" flush>
        <ul class="divide-y divide-ash">
          <li v-for="x in troubles" :id="`trouble-${x.id}`" :key="x.id" class="flex flex-col gap-2.5 px-4.5 py-4">
            <div class="flex flex-wrap items-center gap-2.5"><h3 class="font-semibold wrap-anywhere">{{ x.name }}</h3><UiBadge :tone="x.tone">{{ x.state }}</UiBadge></div>
            <dl class="grid grid-cols-label-value gap-x-4 gap-y-1.5 text-body">
              <dt class="text-steel">Ảnh hưởng</dt><dd class="wrap-anywhere">{{ x.effect }}</dd>
              <dt class="text-steel">Cần làm</dt><dd class="wrap-anywhere">{{ x.todo }}</dd>
            </dl>
            <div v-for="c in x.commands" :key="c" class="flex flex-wrap items-center gap-2">
              <code class="min-w-0 rounded-input border border-ash bg-paper px-3 py-1.5 font-mono text-small wrap-anywhere select-all">{{ c }}</code>
              <UiButton size="sm" icon="copy" :aria-label="`Sao chép lệnh ${c}`" @click="copy(c)">Sao chép</UiButton>
            </div>
          </li>
        </ul>
      </UiPanel>

      <UiPanel id="status-links" flush title="Kết nối với phần mềm khác">
        <ul class="divide-y divide-ash">
          <UiRow v-for="l in links" :key="l.id" :title="l.title" :meta="l.meta" :href="l.href || undefined">
            <template v-if="l.href" #action><UiButton size="sm" :href="l.href">Mở<span class="sr-only"> {{ l.title }}</span></UiButton></template>
            <UiDisclosure v-if="setup[l.id]" summary="Chi tiết kỹ thuật"><p class="text-small text-steel wrap-anywhere">{{ setup[l.id] }}</p></UiDisclosure>
          </UiRow>
        </ul>
      </UiPanel>

      <UiDisclosure id="status-all" framed summary="Xem tất cả dịch vụ">
        <UiTable :columns="columns" :rows="rows">
          <template #cell-label="{ row }"><span class="font-medium">{{ row.label }}</span></template>
          <template #cell-state="{ row }"><UiBadge :tone="row.tone">{{ row.state }}</UiBadge></template>
        </UiTable>
      </UiDisclosure>
      <UiDisclosure id="status-tools" framed summary="Công cụ cho kỹ thuật viên">
        <ul class="flex flex-col gap-2 text-body">
          <li><a :href="consoleUrl" target="_blank" rel="noopener" class="font-medium text-blue hover:underline">Mở trang quản trị đăng nhập (Keycloak)</a> <span class="text-steel">để đặt chính sách mật khẩu, thư điện tử, kết nối tài khoản. Trang bằng tiếng Anh.</span></li>
          <li v-if="props.userRoles.includes('quan-tri-quy-trinh')"><a :href="routeOf('admin')" class="font-medium text-blue hover:underline">{{ pages().admin.title }}</a> <span class="text-steel">để xem việc tự động bị kẹt trong từng {{ t('quyTrinh') }}.</span></li>
        </ul>
      </UiDisclosure>
    </template>
  </div>
</template>
