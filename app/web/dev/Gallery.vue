<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Living style guide: every token and shared component in one page. Add each new component here. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiButton from '../src/ui/UiButton.vue'
import UiPanel from '../src/ui/UiPanel.vue'
import UiStatStrip from '../src/ui/UiStatStrip.vue'
import UiBadge from '../src/ui/UiBadge.vue'
import ChuoiHeQua from '../src/ui/ChuoiHeQua.vue'
import UiTable from '../src/ui/UiTable.vue'
import Sidebar from '../src/layout/Sidebar.vue'
import type { NavGroup } from '../src/layout/nav.ts'
import UiField from '../src/ui/UiField.vue'
import UiAlert from '../src/ui/UiAlert.vue'
import UiDialog from '../src/ui/UiDialog.vue'
import UiToastStack from '../src/ui/UiToastStack.vue'
import UiLineChart from '../src/ui/UiLineChart.vue'
import UiBarList from '../src/ui/UiBarList.vue'
import UiQuotaList from '../src/ui/UiQuotaList.vue'
import UiStepCards from '../src/ui/UiStepCards.vue'
import UiFormSteps from '../src/ui/UiFormSteps.vue'
import UiActionBar from '../src/ui/UiActionBar.vue'
import UiCount from '../src/ui/UiCount.vue'
import UiDisclosure from '../src/ui/UiDisclosure.vue'
import UiEmpty from '../src/ui/UiEmpty.vue'
import UiFilterTabs from '../src/ui/UiFilterTabs.vue'
import UiIcon from '../src/ui/UiIcon.vue'
import UiIconButton from '../src/ui/UiIconButton.vue'
import UiMenu from '../src/ui/UiMenu.vue'
import UiInfo from '../src/ui/UiInfo.vue'
import UiNotice from '../src/ui/UiNotice.vue'
import UiPageHeader from '../src/ui/UiPageHeader.vue'
import UiPager from '../src/ui/UiPager.vue'
import UiRow from '../src/ui/UiRow.vue'
import UiSegment from '../src/ui/UiSegment.vue'
import UiSelect from '../src/ui/UiSelect.vue'
import UiSheet from '../src/ui/UiSheet.vue'
import UiTabs from '../src/ui/UiTabs.vue'
import FlowDiagram from '../src/ui/FlowDiagram.vue'
import CanvasAssistant from '../src/features/canvas/components/CanvasAssistant.vue'
import AssistantNotes from '../src/features/canvas/components/AssistantNotes.vue'
import StartCard from '../src/features/canvas/components/StartCard.vue'
import { input, textarea } from '../src/ui/classes.ts'
import { TONES, type Tone } from '../src/ui/status.ts'
import { toast } from '../src/ui/toast.ts'
import type { SuggestResponse } from '../src/features/canvas/model/types.ts'

const chuoiMat = [
  { ma: 'ho-so', icon: 'ho-so', nhan: 'Mua xe nâng tay', sau: '+12 tr', muc: 'trung-tinh', day: '', canCu: [] },
  { ma: 'budget.usage', icon: 'tien', nhan: 'Ngân sách QTVT', phu: '/ 30 tr', truoc: '20,7 tr', sau: '32,7 tr · 109%', muc: 'chan', day: 'Nếu duyệt, vượt ngân sách 109%', canCu: [{ node: 'Request:x', label: 'Hồ sơ này' }, { edge: 'chargedTo' }, { node: 'Budget:q', label: 'Ngân sách QTVT' }] },
]
const variants = ['primary', 'secondary', 'quiet', 'danger', 'quiet-danger'] as const
const icons = ['plus', 'search', 'pencil', 'trash-2', 'check', 'x', 'arrow-left', 'chevron-down', 'ellipsis', 'refresh-cw', 'download', 'upload', 'sparkles', 'triangle-alert', 'circle-alert', 'info', 'lock', 'paperclip', 'calendar', 'printer', 'bell', 'mail', 'house', 'inbox']
const part = ref('info')
const parts = [{ id: 'info', label: 'Thông tin' }, { id: 'steps', label: 'Các bước', count: 5 }, { id: 'history', label: 'Lịch sử' }]
const narrow = ref('all')
const filters = [{ id: 'all', label: 'Tất cả', count: 23 }, { id: 'wait', label: 'Đang chờ', count: 8 }, { id: 'done', label: 'Đã xong', count: 15 }, { id: 'back', label: 'Bị trả lại', count: 0 }]
const view = ref('steps')
const views = [{ id: 'steps', label: 'Các bước', icon: 'list' }, { id: 'map', label: 'Sơ đồ', icon: 'workflow' }, { id: 'page', label: 'Giao diện', disabled: true }]
const page = ref(4)
const unit = ref<string | number>('')
const units = ['Bộ môn Công nghệ thông tin', 'Phòng Công tác sinh viên', 'Phòng Đào tạo', 'Phòng Hành chính', 'Phòng Quản trị vật tư'].map((label, i) => ({ value: i, label, disabled: i === 3 }))
const sheet = ref(false)
const sheetBusy = ref(false)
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
  ['bg-canvas', 'canvas'], ['bg-paper', 'paper'], ['bg-paper-soft', 'paper-soft'], ['bg-ash', 'ash'], ['bg-smoke', 'smoke'], ['bg-field', 'field'],
  ['bg-ink', 'ink'], ['bg-charcoal', 'charcoal'], ['bg-slate', 'slate'], ['bg-steel', 'steel'], ['bg-fog', 'fog'], ['bg-silver', 'silver'],
  ['bg-blue', 'blue'], ['bg-blue-deep', 'blue-deep'], ['bg-blue-tint', 'blue-tint'], ['bg-green', 'green'], ['bg-green-tint', 'green-tint'],
  ['bg-amber', 'amber'], ['bg-amber-tint', 'amber-tint'], ['bg-red', 'red'], ['bg-red-deep', 'red-deep'], ['bg-red-tint', 'red-tint'], ['bg-violet', 'violet'],
]
const sizes = [['text-label', '12px'], ['text-micro', '13px'], ['text-small', '14px'], ['text-body', '15px'], ['text-title', '16px'], ['text-heading', '19px'], ['text-page', '26px'], ['text-stat', '28px']]
const navGroups: NavGroup[] = [
  { id: 'work', label: 'Công việc hằng ngày', items: [{ id: 'home', title: 'Trang chính', icon: 'house', href: '#' }, { id: 'tasks', title: 'Việc cần làm', icon: 'inbox', count: 4, href: '#' }, { id: 'mine', title: 'Đề nghị của tôi', icon: 'file-text', href: '#' }] },
  { id: 'system', label: 'Hệ thống', items: [{ id: 'users', title: 'Người dùng', icon: 'user-cog', href: '#' }, { id: 'system', title: 'Hệ thống với một tên rất dài để thử cắt dòng', icon: 'heart-pulse', href: '#' }] },
]
const galleryUser = { name: 'Nguyễn Văn An', username: 'an.nguyen' }
</script>

<template>
  <main class="mx-auto flex max-w-page flex-col gap-10 p-4 md:p-7">
    <header>
      <h1 class="font-display text-page font-extrabold tracking-page">Trưng bày giao diện PlacetFlow</h1>
    </header>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Màu</h2>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <div v-for="[cls, name] in colors" :key="name" class="overflow-hidden rounded-card border border-ash">
          <div class="h-12" :class="cls"></div>
          <p class="px-3 py-2 text-small">{{ name }}</p>
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Chữ</h2>
      <p v-for="[cls, px] in sizes" :key="cls" :class="cls">{{ px }} · Trình duyệt số cho phòng ban</p>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Nút (UiButton), nút biểu tượng (UiIconButton), menu (UiMenu), biểu tượng (UiIcon)</h2>
      <div v-for="size in (['md', 'sm'] as const)" :key="size" class="flex flex-wrap items-center gap-3">
        <UiButton v-for="v in variants" :key="v" :variant="v" :size="size">{{ v }} {{ size }}</UiButton>
        <UiButton variant="primary" :size="size" icon="plus">Tạo đề nghị</UiButton>
        <UiButton :size="size" href="#lien-ket">Liên kết</UiButton>
        <UiButton variant="primary" :size="size" loading>Đang lưu</UiButton>
        <UiButton :size="size" disabled>Bị khóa</UiButton>
      </div>
      <div class="max-w-xs"><UiButton wrap>{{ LONG }}</UiButton></div>
      <div class="flex flex-wrap items-center gap-3">
        <UiIconButton icon="refresh-cw" label="Làm mới" variant="secondary" /><UiIconButton icon="ellipsis" label="Thao tác khác" /><UiIconButton icon="trash-2" label="Xóa dòng" variant="danger" />
        <UiIconButton icon="plus" label="Thêm" variant="primary" /><UiIconButton icon="x" label="Đóng" size="sm" /><UiIconButton icon="refresh-cw" label="Đang tải" loading /><UiIconButton icon="pencil" label="Sửa" disabled />
        <UiMenu label="Thao tác khác với Nghỉ phép" :items="[{ id: 'edit', label: 'Sửa quy trình' }, { id: 'off', label: 'Đang khóa', disabled: true }, { id: 'drop', label: 'Xóa bản nháp', danger: true }]" />
      </div>
      <div class="flex flex-wrap gap-4 text-slate"><span v-for="n in icons" :key="n" class="flex items-center gap-1.5 text-micro"><UiIcon :name="n" />{{ n }}</span></div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Đầu trang (UiPageHeader)</h2>
      <UiPanel><UiPageHeader title="Mua máy in cho phòng Đào tạo" description="Gửi ngày 12/11/2026, đang chờ Trưởng phòng duyệt." :back="{ label: 'Đề nghị của tôi', href: '#dau-trang' }">
        <template #status><UiBadge tone="current">Đang chờ duyệt</UiBadge></template>
        <template #actions><UiButton>In</UiButton><UiButton variant="primary">Sửa và gửi lại</UiButton></template>
      </UiPageHeader></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Thẻ (UiTabs), lọc (UiFilterTabs), cách xem (UiSegment), trang (UiPager)</h2>
      <UiTabs id="g-parts" v-model="part" label="Các phần của hồ sơ" :items="parts" />
      <div :id="`g-parts-panel-${part}`" role="tabpanel" :aria-labelledby="`g-parts-tab-${part}`" class="text-small text-steel">Phần đang mở: {{ part }}</div>
      <UiFilterTabs v-model="narrow" label="Lọc đề nghị" :items="filters" />
      <div><UiSegment v-model="view" label="Cách xem" :items="views" /></div>
      <UiPanel flush><UiPager v-model="page" :pages="12" note="Hiển thị 31–40 trên 118" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Dòng danh sách (UiRow), số đếm (UiCount), trống (UiEmpty), phần mở thêm (UiDisclosure)</h2>
      <UiPanel title="Việc cần làm" flush>
        <template #actions><UiCount :value="3" label="việc đang chờ" /><UiCount :value="128" tone="strong" label="việc đang chờ" /></template>
        <ul class="divide-y divide-ash">
          <UiRow title="Mua máy in" meta="Trần Thị Bích · Phòng Đào tạo · chờ 2 ngày" href="#dong"><template #status><UiBadge tone="current">Chờ bạn duyệt</UiBadge></template><template #action><UiButton variant="primary" size="sm">Xử lý</UiButton></template></UiRow>
          <UiRow :title="LONG" meta="Nguyễn Văn An"><template #status><UiBadge tone="wait">Quá hạn 1 ngày</UiBadge></template><template #action><UiButton size="sm">Xem</UiButton></template></UiRow>
        </ul>
      </UiPanel>
      <div class="grid gap-3 md:grid-cols-2">
        <UiPanel><UiEmpty icon="inbox" title="Không có việc nào đang chờ bạn" text="Khi có người gửi đề nghị cần bạn duyệt, việc đó hiện ở đây."><template #action><UiButton icon="plus">Tạo đề nghị</UiButton></template></UiEmpty></UiPanel>
        <UiPanel tone="sunken" title="Phần phụ (tone=sunken)" :level="3"><UiDisclosure summary="Chi tiết kỹ thuật">Mã tiến trình pi-2, khóa quy trình mua-sam.</UiDisclosure></UiPanel>
      </div>
      <UiDisclosure framed open summary="Lịch sử xử lý · 4">Đang mở sẵn, có khung.</UiDisclosure>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Bảng bên (UiSheet), ghi chú (UiInfo), tin tốt (UiNotice)</h2>
      <div class="flex flex-wrap items-center gap-3">
        <UiButton @click="sheet = true">Mở bảng bên</UiButton><UiInfo id="g-info" :lines="['Số liệu tính trong 30 ngày.', 'Cập nhật lúc 8:00.']" down /><UiNotice class="h-10" />
      </div>
      <UiSheet :open="sheet" title="Từ chối đề nghị" description="Mua máy in cho phòng Đào tạo" :busy="sheetBusy" @close="sheet = false" @submit="sheet = false">
        <UiField id="g-why" label="Lý do" required hint="Người gửi đọc được lý do này."><textarea id="g-why" rows="4" :class="textarea"></textarea></UiField>
        <template #footer><UiButton :disabled="sheetBusy" @click="sheet = false">Hủy</UiButton><UiButton type="submit" variant="danger" :loading="sheetBusy">Từ chối</UiButton></template>
      </UiSheet>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Chuỗi hệ quả (ChuoiHeQua)</h2>
      <ChuoiHeQua :mat="chuoiMat" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Nhãn trạng thái (UiBadge)</h2>
      <div class="flex flex-wrap gap-2"><UiBadge v-for="t in tones" :key="t" :tone="t">{{ t }}</UiBadge></div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Số liệu (UiStatStrip)</h2>
      <UiStatStrip :items="[{ label: 'Đơn vị', value: 12, hint: '3 thêm mới, 9 cập nhật' }, { label: 'Nhân sự', value: 1480, hint: '20 thêm mới' }, { label: 'Định mức', value: 12, note: '2 đơn vị vượt mức' }, { label: 'Quy trình', value: 8 }, { label: 'Sẽ cài', value: 3 }]" />
      <UiStatStrip :items="[
        { id: 'g-run', label: 'Hồ sơ đang chạy', mobileLabel: 'Đang chạy', value: 4 },
        { id: 'g-stale', label: 'Hồ sơ chờ quá 3 ngày', shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày', value: 0 },
        { id: 'g-fin', label: 'Hồ sơ kết thúc trong kỳ', shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc', value: 7, trend: { prev: 0, pct: null } as { prev: number } },
        { id: 'g-doc', label: 'Văn bản đã cấp trong kỳ', shortLabel: 'Văn bản đã cấp', mobileLabel: 'Văn bản', value: 6, trend: { prev: 8, pct: -25 } as { prev: number } },
      ]" :on-source="() => {}" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Biểu đồ đường (UiLineChart)</h2>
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
      <h2 class="font-display text-heading font-bold">Danh sách cột (UiBarList)</h2>
      <div class="grid gap-3 lg:grid-cols-2">
        <UiPanel title="Hồ sơ theo quy trình"><UiBarList :rows="barRows" empty="Chưa có hồ sơ nào." /></UiPanel>
        <UiPanel title="Danh sách rỗng"><UiBarList :rows="[]" empty="Chưa có hồ sơ nào." /></UiPanel>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Các bước của một đề nghị (UiStepCards)</h2>
      <UiPanel title="Thẻ bước V2" description="Dãy thẻ ngang trên màn rộng, dọc ở 390px"><UiStepCards :steps="steps" /></UiPanel>
      <UiPanel title="Đề nghị bị từ chối (UiStepCards)"><UiStepCards :steps="rejectedSteps" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Định mức đơn vị (UiQuotaList)</h2>
      <UiPanel title="Định mức năm"><UiQuotaList :quotas="[{ unit: 'Bộ môn CNTT', used: 188000000, limit: 500000000, left: 312000000 }, { unit: 'Phòng Quản trị Vật tư', used: 410000000, limit: 500000000, left: 90000000 }]" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Bước của biểu mẫu (UiFormSteps)</h2>
      <UiPanel title="Không có lỗi, rồi 2 lỗi" description="Mỗi bước là một nút; số lỗi ghi bằng chữ."><UiFormSteps :steps="formSteps" :current="formStep" @select="formStep = $event" /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Sơ đồ (FlowDiagram)</h2>
      <UiPanel title="Sáu bước, đang ở cấp duyệt đầu" description="Nét đứt là đường quay lại."><FlowDiagram :graph="flowGraph" current="rev1" label="Sơ đồ quy trình mẫu" toggle /></UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Khung vẽ: thẻ bắt đầu, trợ lý vẽ giúp và ghi chú (StartCard, CanvasAssistant, AssistantNotes)</h2>
      <StartCard />
      <CanvasAssistant :send="noSend" />
      <AssistantNotes :notes="assistantNotes" />
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Thẻ (UiPanel) và cảnh báo (UiAlert)</h2>
      <UiPanel title="Tiêu đề thẻ" description="Mô tả ngắn dưới tiêu đề.">
        <template #actions><UiButton size="sm">Phụ</UiButton><UiButton variant="primary" size="sm">Chính</UiButton></template>
        <div class="flex flex-col gap-3">
          <UiAlert tone="error">Không tải được danh sách văn bản.</UiAlert>
          <UiAlert tone="error">Không tải được danh sách.<template #action><UiButton size="sm">Thử lại</UiButton></template></UiAlert>
          <UiAlert tone="wait">Còn 2 mục nên xem lại.</UiAlert>
          <UiAlert tone="good">Đã gửi đề nghị.</UiAlert>
          <UiAlert>Dữ liệu cập nhật mỗi sáng.</UiAlert>
        </div>
        <template #footer><UiButton>Quay lại</UiButton><UiButton variant="primary">Xác nhận</UiButton></template>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Ô nhập (UiField), chọn (UiSelect)</h2>
      <UiPanel>
        <div class="grid gap-4 md:grid-cols-2">
          <UiField id="g-type" label="Loại giấy" required>
            <select id="g-type" v-model="choice" :class="input"><option value="" disabled>Chọn…</option><option>Vay vốn</option></select>
          </UiField>
          <UiField id="g-money" label="Số tiền (đồng)" hint="Chỉ nhập số."><input id="g-money" :class="input" inputmode="numeric" /></UiField>
          <UiField id="g-name" label="Tên" required error="Hãy đặt tên" v-slot="{ attrs }"><input id="g-name" v-bind="attrs as Record<string, never>" :class="input" /></UiField>
          <UiField id="g-unit" label="Đơn vị" hint="Gõ chữ đầu để tìm nhanh, không cần dấu."><UiSelect id="g-unit" v-model="unit" :options="units" placeholder="Chọn đơn vị…" /></UiField>
          <UiField id="g-off" label="Mã số (không sửa được)"><input id="g-off" :class="input" value="TB-0001" disabled /></UiField>
          <UiField id="g-note" label="Ghi chú" wide><textarea id="g-note" rows="3" :class="textarea"></textarea></UiField>
        </div>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Bảng (UiTable)</h2>
      <UiPanel title="Đề nghị" flush>
        <UiTable :columns="columns" :rows="rows" :search="(r) => [r.title, r.who]" search-label="Tìm theo tiêu đề, người gửi…" empty="Chưa có đề nghị.">
          <template #cell-title="{ row }"><span class="wrap-anywhere font-medium">{{ row.title }}</span></template>
          <template #cell-state="{ row }"><UiBadge :tone="row.state === 'Đã duyệt' ? 'good' : row.state === 'Từ chối' ? 'bad' : 'wait'">{{ row.state }}</UiBadge></template>
          <template #cell-act><UiButton size="sm">Mở</UiButton></template>
        </UiTable>
      </UiPanel>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="font-display text-heading font-bold">Thanh bên (Sidebar): mục đang chọn, mục thường, số đếm, tên dài</h2>
      <div class="flex flex-wrap gap-6">
        <div v-for="cur in ['tasks', 'system']" :key="cur" class="relative h-80 w-72 will-change-transform overflow-hidden rounded-card">
          <Sidebar :groups="navGroups" :current="cur" :user="galleryUser" unit="Quản trị viên" can-create open />
        </div>
      </div>
    </section>

    <section class="flex flex-wrap gap-3">
      <UiButton variant="quiet-danger" @click="open = true">Mở hộp thoại thu hồi</UiButton>
      <UiButton @click="toast({ title: 'Đã thu hồi văn bản', message: 'Giấy xác nhận sinh viên · Vay vốn' })">Bắn toast</UiButton>
      <UiButton @click="toast({ title: 'Không gửi được', tone: 'bad' })">Toast lỗi</UiButton>
    </section>
    <UiDialog :open="open" danger title="Thu hồi văn bản" description="Giấy xác nhận sinh viên · Vay vốn — Nguyễn Văn An"
      confirm-label="Xác nhận thu hồi" :confirm-disabled="!reason.trim()" @close="open = false" @confirm="open = false">
      <UiField id="g-reason" label="Lý do thu hồi" required><input id="g-reason" v-model="reason" maxlength="500" :class="input" /></UiField>
    </UiDialog>
    <UiToastStack />
    <UiActionBar><template #info>Thanh thao tác (UiActionBar) luôn ở cuối cột nội dung.</template><UiButton>Từ chối</UiButton><UiButton variant="primary">Duyệt</UiButton></UiActionBar>
  </main>
</template>
