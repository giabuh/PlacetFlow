<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Living style guide: every token and shared component in one page. Add each new component here. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '../src/ui/UiButton.vue'
import UiPanel from '../src/ui/UiPanel.vue'
import UiStatCard from '../src/ui/UiStatCard.vue'
import UiStatStrip from '../src/ui/UiStatStrip.vue'
import UiBadge from '../src/ui/UiBadge.vue'
import ChuoiHeQua from '../src/ui/ChuoiHeQua.vue'
import UiTable from '../src/ui/UiTable.vue'
import LegacyDemo from './LegacyDemo.vue'
import Sidebar from '../src/layout/Sidebar.vue'
import UiField from '../src/ui/UiField.vue'
import UiAlert from '../src/ui/UiAlert.vue'
import UiDialog from '../src/ui/UiDialog.vue'
import UiToastStack from '../src/ui/UiToastStack.vue'
import UiLineChart from '../src/ui/UiLineChart.vue'
import UiBarList from '../src/ui/UiBarList.vue'
import UiQuotaList from '../src/ui/UiQuotaList.vue'
import UiStepCards from '../src/ui/UiStepCards.vue'
import UiStepper from '../src/ui/UiStepper.vue'
import UiFormSteps from '../src/ui/UiFormSteps.vue'
import FlowDiagram from '../src/ui/FlowDiagram.vue'
import CanvasAssistant from '../src/features/canvas/components/CanvasAssistant.vue'
import AssistantNotes from '../src/features/canvas/components/AssistantNotes.vue'
import StartCard from '../src/features/canvas/components/StartCard.vue'
import { control, input, textarea } from '../src/ui/classes.ts'
import { TONES, type Tone } from '../src/ui/status.ts'
import { toast } from '../src/ui/toast.ts'
import type { SuggestResponse } from '../src/features/canvas/model/types.ts'

const chuoiMat = [
  { ma: 'ho-so', icon: 'ho-so', nhan: 'Mua xe nâng tay', sau: '+12 tr', muc: 'trung-tinh', day: '', canCu: [] },
  { ma: 'budget.usage', icon: 'tien', nhan: 'Ngân sách QTVT', phu: '/ 30 tr', truoc: '20,7 tr', sau: '32,7 tr · 109%', muc: 'chan', day: 'Nếu duyệt, vượt ngân sách 109%', canCu: [{ node: 'Request:x', label: 'Hồ sơ này' }, { edge: 'chargedTo' }, { node: 'Budget:q', label: 'Ngân sách QTVT' }] },
]
const variants = ['primary', 'secondary', 'danger', 'link', 'link-danger']
const tones = TONES
const LONG = 'Xin giấy xác nhận đang học để bổ sung hồ sơ vay vốn tại Ngân hàng Chính sách xã hội chi nhánh huyện Củ Chi, hạn nộp hồ sơ là thứ Sáu tuần này nên em rất mong được xem xét sớm'
const rows = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, title: i === 0 ? LONG : `Đề nghị số ${i + 1}`, who: ['Nguyễn Văn An', 'Phạm Thu Hà', 'Đỗ Quang Huy'][i % 3], state: ['Đã duyệt', 'Đang chờ', 'Từ chối'][i % 3] }))
const columns = [{ key: 'title', label: 'Đề nghị', primary: true }, { key: 'who', label: 'Người gửi' }, { key: 'state', label: 'Trạng thái' }, { key: 'act', label: 'Hành động', actions: true }]
// 30 days ending 2026-11-01, as YYYY-MM-DD.
const days = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 9, 3 + i)).toISOString().slice(0, 10))
const incoming = days.map((_, i) => 6 + ((i * 7) % 11) + (i > 20 ? i - 20 : 0))
const handled = days.map((_, i) => 4 + ((i * 5) % 9))
const lineSeries = [{ id: 'incoming', label: 'Hồ sơ đến', values: incoming }, { id: 'handled', label: 'Hồ sơ đã xử lý', values: handled }]
const emptySeries = [{ id: 'incoming', label: 'Hồ sơ đến', values: days.map(() => 0) }, { id: 'handled', label: 'Hồ sơ đã xử lý', values: days.map(() => 0) }]
const segment = (tone: Tone, label: string) => (value: number) => ({ value, tone, label })
const approved = segment('good', 'Đã duyệt')
const rejected = segment('bad', 'Từ chối')
const running = segment('wait', 'Đang chạy')
const barRows = [
  { key: 'xac-nhan', label: 'Giấy xác nhận sinh viên', segments: [approved(24), rejected(3), running(5)] },
  { key: 'hoc-bong', label: 'Xét học bổng khuyến khích học tập, kèm đơn xin gia hạn nộp hồ sơ minh chứng', segments: [approved(9), rejected(6), running(4)] },
  { key: 'ky-tuc-xa', label: 'Đăng ký ký túc xá', segments: [approved(2), rejected(0), running(1)] },
]
const formSteps = [{ id: '0', name: 'Thông tin chung', errors: 0 }, { id: '1', name: 'Mục cần điền', errors: 2 }, { id: '2', name: 'Cấp duyệt', errors: 0 }]
const formStep = ref('1')
// Six nodes, the first review current, one back edge (the second review returns the request for more documents to the first).
const flowGraph = {
  start: 'start',
  nodes: [
    { id: 'start', kind: 'startEvent', name: '', review: false, supplement: false, issue: false },
    { id: 'lookup', kind: 'serviceTask', name: 'Tra cứu dữ liệu', review: false, supplement: false, issue: false },
    { id: 'lookupTimeout', kind: 'boundaryEvent', name: '', attachedTo: 'lookup', duration: 'PT2M', review: false, supplement: false, issue: false },
    { id: 'gw', kind: 'exclusiveGateway', name: 'Cần cấp 2?', review: false, supplement: false, issue: false },
    { id: 'reject', kind: 'endEvent', name: 'Từ chối', review: false, supplement: false, issue: false },
    { id: 'rev1', kind: 'userTask', name: 'Trưởng đơn vị duyệt', review: true, supplement: false, issue: false },
    { id: 'rev2', kind: 'userTask', name: 'Ban Giám đốc duyệt', review: true, supplement: false, issue: false },
    { id: 'issue', kind: 'serviceTask', name: 'Cấp phiếu', review: false, supplement: false, issue: true },
    { id: 'end', kind: 'endEvent', name: 'Hoàn tất', review: false, supplement: false, issue: false },
  ],
  edges: [{ from: 'start', to: 'lookup' }, { from: 'lookup', to: 'lookupTimeout' }, { from: 'lookupTimeout', to: 'reject', label: 'Hết giờ' }, { from: 'lookup', to: 'rev1' }, { from: 'rev1', to: 'gw', label: 'Duyệt' },
    { from: 'rev1', to: 'reject', label: 'Từ chối' }, { from: 'gw', to: 'rev2', label: 'Có' }, { from: 'gw', to: 'issue', label: 'Không' }, { from: 'rev2', to: 'issue', label: 'Duyệt' }, { from: 'issue', to: 'end' }, { from: 'issue', to: 'rev2', label: 'Cấp phiếu lỗi' }],
}
type GalleryStep = { id: string; name: string; state: 'done' | 'current' | 'next' | 'maybe'; by?: string; byName?: string; at?: string; decision?: 'duyet' | 'tu-choi' | 'bo-sung'; issue?: boolean }
const steps: GalleryStep[] = [
  { id: 'nop', name: 'Nộp đề nghị', state: 'done', by: '2280600001', byName: 'Nguyễn Văn An', at: '2026-10-28T02:15:00Z' },
  { id: 'ctsv', name: 'CTSV xem xét', state: 'done', by: 'canbo.ctsv', byName: 'Trần Thị Bích', at: '2026-10-28T08:40:00Z', decision: 'bo-sung' },
  { id: 'ctsv', name: 'CTSV xem xét', state: 'done', by: 'canbo.ctsv', at: '2026-10-29T03:05:00Z', decision: 'duyet' },
  { id: 'bgh', name: 'Ban giám hiệu ký', state: 'current' },
  { id: 'cap', name: 'Cấp văn bản', state: 'next', issue: true },
  { id: 'luu', name: 'Bổ sung hồ sơ lưu trữ', state: 'maybe' },
]
const rejectedSteps: GalleryStep[] = [
  { id: 'nop', name: 'Nộp đề nghị', state: 'done', by: '2280600001', byName: 'Nguyễn Văn An', at: '2026-10-30T01:00:00Z' },
  { id: 'ctsv', name: 'CTSV xem xét', state: 'done', by: 'canbo.ctsv', byName: 'Trần Thị Bích', at: '2026-10-30T09:20:00Z', decision: 'tu-choi' },
  { id: 'cap', name: 'Cấp văn bản', state: 'next', issue: true },
]
const open = ref(false)
// The canvas assistant's views: nothing is sent from here.
const noSend = async () => ({} as SuggestResponse)
const assistantNotes = [{ node: null, code: 'source_repeated', params: { label: 'Hồ sơ nhân viên' } }]
const reason = ref('')
const choice = ref('')
const colors = [
  ['bg-canvas', 'canvas'], ['bg-paper', 'paper'], ['bg-paper-soft', 'paper-soft'], ['bg-ash', 'ash'], ['bg-smoke', 'smoke'],
  ['bg-ink', 'ink'], ['bg-charcoal', 'charcoal'], ['bg-slate', 'slate'], ['bg-steel', 'steel'], ['bg-fog', 'fog'], ['bg-silver', 'silver'],
  ['bg-blue', 'blue'], ['bg-blue-deep', 'blue-deep'], ['bg-blue-tint', 'blue-tint'], ['bg-green', 'green'], ['bg-green-tint', 'green-tint'],
  ['bg-amber', 'amber'], ['bg-amber-tint', 'amber-tint'], ['bg-red', 'red'], ['bg-red-deep', 'red-deep'], ['bg-red-tint', 'red-tint'], ['bg-violet', 'violet'],
]
const sizes = [['text-micro', '12px'], ['text-small', '13px'], ['text-body', '14px'], ['text-title', '15px'], ['text-heading', '18px'], ['text-page', '26px'], ['text-stat', '30px']]
const navGroups = [
  { label: 'Việc của tôi', items: [{ id: 'home', title: 'Trang chủ', icon: 'layout-dashboard' }, { id: 'tasks', title: 'Việc cần xử lý', icon: 'inbox', count: 4 }, { id: 'mine', title: 'Đề nghị của tôi', icon: 'file-text' }] },
  { label: 'Quản trị', items: [{ id: 'users', title: 'Người dùng', icon: 'user-cog' }, { id: 'system', title: 'Hệ thống với một tên rất dài để thử cắt dòng', icon: 'heart-pulse' }] },
]
const galleryUser = { name: 'Nguyễn Văn An', username: 'an.nguyen' }
</script>

<template>
  <main class="mx-auto flex max-w-page flex-col gap-10 p-4 md:p-7">
    <header>
      <p class="text-micro uppercase text-fog">PlacetFlow · hệ thống giao diện</p>
      <h1 class="text-page font-semibold">Trưng bày giao diện</h1>
    </header>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Màu</h2>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <div v-for="[cls, name] in colors" :key="name" class="overflow-hidden rounded-card border border-ash">
          <div class="h-12" :class="cls"></div>
          <p class="px-3 py-2 text-small">{{ name }}</p>
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Chữ</h2>
      <p v-for="[cls, px] in sizes" :key="cls" :class="cls">{{ px }} · Trình duyệt số cho phòng ban</p>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Nút (UiButton)</h2>
      <div v-for="size in ['md', 'sm']" :key="size" class="flex flex-wrap items-center gap-3">
        <UiButton v-for="v in variants" :key="v" :variant="v" :size="size">{{ v }} {{ size }}</UiButton>
        <UiButton variant="primary" :size="size" disabled>đang tải</UiButton>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Chuỗi hệ quả (ChuoiHeQua)</h2>
      <ChuoiHeQua :mat="chuoiMat" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Nhãn (UiBadge) và thẻ số liệu (UiStatCard)</h2>
      <div class="flex flex-wrap gap-2"><UiBadge v-for="t in tones" :key="t" :tone="t">{{ t }}</UiBadge></div>
      <div class="grid gap-3 md:grid-cols-3">
        <UiStatCard label="Hồ sơ được xem" :value="100" note="100 hồ sơ gần nhất" />
        <UiStatCard label="Cần bổ sung" :value="18" />
        <UiStatCard label="Đã từ chối" :value="7" />
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Thẻ số liệu có xu hướng (UiStatCard trend)</h2>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <UiStatCard label="Hồ sơ kết thúc trong kỳ" :value="48" :trend="{ pct: 17.5, prev: 41 }" />
        <UiStatCard label="Văn bản đã cấp trong kỳ" :value="21" :trend="{ pct: -12, prev: 24 }" />
        <UiStatCard label="Tôi đã xử lý trong kỳ" :value="14" :trend="{ pct: 0, prev: 14 }" note="3 việc quá 3 ngày" />
        <UiStatCard label="Hồ sơ kết thúc trong kỳ" :value="6" :trend="{ pct: null, prev: 0 }" />
      </div>
      <UiStatCard label="Nhãn so sánh khác" :value="9" :trend="{ pct: 50, prev: 6 }" compare-label="so với 7 ngày trước" />
      <UiStatStrip :items="[
        { id: 'g-run', label: 'Hồ sơ đang chạy', mobileLabel: 'Đang chạy', value: 4 },
        { id: 'g-stale', label: 'Hồ sơ chờ quá 3 ngày', shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày', value: 0 },
        { id: 'g-fin', label: 'Hồ sơ kết thúc trong kỳ', shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc', value: 7, trend: { prev: 0, pct: null } as { prev: number } },
        { id: 'g-doc', label: 'Văn bản đã cấp trong kỳ', shortLabel: 'Văn bản đã cấp', mobileLabel: 'Văn bản', value: 6, trend: { prev: 8, pct: -25 } as { prev: number } },
      ]" :on-source="() => {}" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Biểu đồ đường (UiLineChart)</h2>
      <div class="grid gap-3 lg:grid-cols-2">
        <UiPanel title="Hồ sơ đến và đã xử lý" description="30 ngày gần nhất">
          <!-- @vue-expect-error Volar keeps aria-label kebab-cased; UiLineChart.vue (outside scope) declares required ariaLabel prop -->
          <UiLineChart :labels="days" :series="lineSeries" aria-label="Số hồ sơ đến và đã xử lý mỗi ngày trong 30 ngày" />
        </UiPanel>
        <UiPanel title="Chưa có dữ liệu" description="Toàn số 0">
          <!-- @vue-expect-error Volar keeps aria-label kebab-cased; UiLineChart.vue (outside scope) declares required ariaLabel prop -->
          <UiLineChart :labels="days" :series="emptySeries" aria-label="Số hồ sơ đến và đã xử lý mỗi ngày" />
        </UiPanel>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Danh sách cột (UiBarList)</h2>
      <div class="grid gap-3 lg:grid-cols-2">
        <UiPanel title="Hồ sơ theo quy trình"><UiBarList :rows="barRows" empty="Chưa có hồ sơ nào." /></UiPanel>
        <UiPanel title="Danh sách rỗng"><UiBarList :rows="[]" empty="Chưa có hồ sơ nào." /></UiPanel>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Thẻ bước (UiStepCards) và thanh tiến trình (UiStepper)</h2>
      <UiPanel title="Thẻ bước V2" description="Dãy thẻ ngang trên màn rộng, dọc ở 390px"><UiStepCards :steps="steps" /></UiPanel>
      <UiPanel title="Đề nghị bị từ chối (UiStepCards)"><UiStepCards :steps="rejectedSteps" /></UiPanel>
      <UiPanel title="Xin giấy xác nhận sinh viên (UiStepper)" description="Đã xong, đang chờ, sắp tới, nếu cần; bước CTSV xem xét xong hai lần"><UiStepper :steps="steps" /></UiPanel>
      <UiPanel title="Đề nghị bị từ chối (UiStepper)"><UiStepper :steps="rejectedSteps" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Định mức đơn vị (UiQuotaList)</h2>
      <UiPanel title="Định mức năm"><UiQuotaList :quotas="[{ unit: 'Bộ môn CNTT', used: 188000000, limit: 500000000, left: 312000000 }, { unit: 'Phòng Quản trị Vật tư', used: 410000000, limit: 500000000, left: 90000000 }]" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Bước của biểu mẫu (UiFormSteps)</h2>
      <UiPanel title="Không có lỗi, rồi 2 lỗi" description="Mỗi bước là một nút; số lỗi ghi bằng chữ."><UiFormSteps :steps="formSteps" :current="formStep" @select="formStep = $event" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Sơ đồ (FlowDiagram)</h2>
      <UiPanel title="Sáu bước, đang ở cấp duyệt đầu" description="Nét đứt là đường quay lại."><FlowDiagram :graph="flowGraph" current="rev1" label="Sơ đồ quy trình mẫu" toggle /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Khung vẽ: thẻ bắt đầu, trợ lý vẽ giúp và ghi chú (StartCard, CanvasAssistant, AssistantNotes)</h2>
      <StartCard />
      <CanvasAssistant :send="noSend" />
      <AssistantNotes :notes="assistantNotes" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Thẻ (UiPanel) và cảnh báo (UiAlert)</h2>
      <UiPanel title="Tiêu đề thẻ" description="Mô tả ngắn dưới tiêu đề.">
        <template #actions><UiButton size="sm">Phụ</UiButton><UiButton variant="primary" size="sm">Chính</UiButton></template>
        <div class="flex flex-col gap-3">
          <UiAlert tone="error">Không tải được danh sách văn bản.</UiAlert>
          <UiAlert>Trợ lý AI chưa tổng hợp được nhóm vướng mắc.</UiAlert>
        </div>
        <template #footer><UiButton variant="link">Quay lại</UiButton><UiButton variant="primary">Xác nhận</UiButton></template>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Ô nhập (UiField)</h2>
      <UiPanel>
        <div class="grid gap-4 md:grid-cols-2">
          <UiField id="g-type" label="Loại giấy" required>
            <select id="g-type" v-model="choice" :class="input"><option value="" disabled>Chọn…</option><option>Vay vốn</option></select>
          </UiField>
          <UiField id="g-money" label="Số tiền (đồng)" hint="Chỉ nhập số."><input id="g-money" :class="input" inputmode="numeric" /></UiField>
          <UiField id="g-name" label="Tên" required error="Hãy đặt tên" v-slot="{ attrs }"><input id="g-name" v-bind="attrs as Record<string, never>" :class="input" /></UiField>
          <UiField id="g-note" label="Ghi chú" wide><textarea id="g-note" rows="3" :class="textarea"></textarea></UiField>
        </div>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Bảng (UiTable)</h2>
      <UiPanel title="Đề nghị" flush>
        <UiTable :columns="columns" :rows="rows" :search="(r) => [r.title, r.who]" search-label="Tìm theo tiêu đề, người gửi…" empty="Chưa có đề nghị.">
          <template #cell-title="{ row }"><span class="wrap-anywhere font-medium">{{ row.title }}</span></template>
          <template #cell-state="{ row }"><UiBadge :tone="row.state === 'Đã duyệt' ? 'good' : row.state === 'Từ chối' ? 'bad' : 'wait'">{{ row.state }}</UiBadge></template>
          <template #cell-act><UiButton size="sm">Mở</UiButton></template>
        </UiTable>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Thanh bên (Sidebar): mục đang chọn, mục thường, số đếm, tên dài</h2>
      <div class="flex flex-wrap gap-6">
        <div v-for="cur in ['tasks', 'system']" :key="cur" class="relative h-80 w-58 transform overflow-hidden rounded-card">
          <Sidebar :groups="navGroups" :current="cur" :user="galleryUser" unit="Quản trị viên" open />
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Giao diện cũ của khung vẽ (data-theme-legacy), cạnh giao diện mới</h2>
      <div class="grid gap-4 md:grid-cols-2">
        <UiPanel title="Mới" description="Thẻ nổi, nút tròn."><UiAlert tone="error">Không tải được.</UiAlert><div class="mt-3 flex gap-2"><UiButton>Phụ</UiButton><UiButton variant="primary">Chính</UiButton></div></UiPanel>
        <LegacyDemo>
          <UiPanel title="Cũ" description="Viền phẳng, nút vuông."><UiAlert tone="error">Không tải được.</UiAlert><div class="mt-3 flex gap-2"><UiButton>Phụ</UiButton><UiButton variant="primary">Chính</UiButton></div></UiPanel>
        </LegacyDemo>
      </div>
    </section>

    <section class="flex flex-wrap gap-3">
      <UiButton variant="link-danger" @click="open = true">Mở hộp thoại thu hồi</UiButton>
      <UiButton @click="toast({ title: 'Đã thu hồi văn bản', message: 'Giấy xác nhận sinh viên · Vay vốn' })">Bắn toast</UiButton>
      <UiButton @click="toast({ title: 'Không gửi được', tone: 'bad' })">Toast lỗi</UiButton>
    </section>
    <UiDialog :open="open" danger title="Thu hồi văn bản" description="Giấy xác nhận sinh viên · Vay vốn — Nguyễn Văn An"
      confirm-label="Xác nhận thu hồi" :confirm-disabled="!reason.trim()" @close="open = false" @confirm="open = false">
      <UiField id="g-reason" label="Lý do thu hồi" required><input id="g-reason" v-model="reason" maxlength="500" :class="control" /></UiField>
    </UiDialog>
    <UiToastStack />
  </main>
</template>
