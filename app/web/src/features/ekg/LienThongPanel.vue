<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a confirmation of the knowledge graph asks (spec 2, C9), beside its form in place of the impact panel: the meaning
     of a department source's columns, the vendor a hand-typed name may be (the choice fills ungVien), the values the
     departments record differently (with no master, the right one fills giaTriDung), or a data change ticket to agree to or
     apply (Liên thông, luồng ghi). Values are shown in full only here, to the head who must fix them. -->
<script setup>
import { computed } from 'vue'
import { t, T } from '../../core/terms.js'
import { KIND_TITLE, shapeText } from './lien-thong.js'
import { changeLines, rowOf } from './phieu.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'

const props = defineProps({ proposal: Object, error: String, loading: Boolean, choice: String, pick: String })
const emit = defineEmits(['update:choice', 'update:pick'])
const title = computed(() => KIND_TITLE[props.proposal?.loai] ?? 'Nội dung cần xác nhận')
const cell = 'py-2 pr-3 align-top'
const head = 'py-2 pr-3 text-left text-micro font-semibold text-fog'
// A conflict with a master: the deviating record's value and the master's, as the ticket will ask.
const fix = computed(() => {
  const p = props.proposal
  const from = p?.master && p.members?.find((m) => m.view === p.deviating?.view)
  const to = from && p.members.find((m) => m.master)
  return to ? { from: from.value, to: to.value, department: from.department } : null
})
const ticket = computed(() => props.proposal?.phieu)
const why = computed(() => (ticket.value?.lyDo?.loai === 'ho-so'
  ? `Từ ${t('hoSo')} đã duyệt “${ticket.value.lyDo.tieuDe}”${ticket.value.lyDo.nguoiDuyet ? `, duyệt bởi ${ticket.value.lyDo.nguoiDuyet}` : ''}.`
  : `Từ chỗ dữ liệu lệch: ${ticket.value?.lyDo?.tieuDe ?? ''}${ticket.value?.lyDo?.goc ? `, phòng gốc là ${ticket.value.lyDo.goc.phongBan}` : ''}.`))
const ASKS = {
  confirmTicket: 'Chọn “Đồng ý thay đổi” để thay đổi đi theo mức kết nối của nguồn, hoặc “Không đồng ý” kèm lý do.',
  applyFile: 'Sửa trong tệp, tải bản mới lên trang Liên thông, rồi xác nhận. Phiếu tự đóng khi lần đọc sau thấy giá trị mới.',
  applyOwn: 'Sửa trong phần mềm của phòng rồi xác nhận. Phiếu tự đóng khi lần đọc sau thấy giá trị mới.',
}
</script>

<template>
  <UiPanel :title="title" class="border-l-3 border-l-amber">
    <p v-if="loading" class="text-steel">Đang tải nội dung cần xác nhận…</p>
    <p v-else-if="error" class="text-steel">{{ error }}</p>
    <div v-else-if="proposal" class="flex flex-col gap-4">
      <UiAlert v-if="proposal.lanTruoc" tone="wait">{{ proposal.lanTruoc }}</UiAlert>

      <template v-if="proposal.loai === 'nguon'">
        <p class="wrap-anywhere">{{ proposal.nhan }} ({{ proposal.view }}) của {{ proposal.phong_ban }}: mỗi dòng là một {{ proposal.kindLabel }}; {{ t('donVi') }} sở hữu: {{ proposal.unitName }}.</p>
        <table class="w-full text-small">
          <thead><tr class="border-b border-ash"><th scope="col" :class="head">Cột</th><th scope="col" :class="head">Nghĩa</th><th scope="col" :class="head">Dạng giá trị</th></tr></thead>
          <tbody>
            <tr v-for="m in proposal.mapping" :key="m.column" class="border-b border-ash">
              <td :class="cell"><span class="block font-medium">{{ m.label }}</span><span class="block text-micro text-fog wrap-anywhere">{{ m.column }}</span></td>
              <td :class="cell">
                <span>{{ m.conceptLabel ?? 'Không dùng' }}</span>
                <span class="mt-1 flex flex-wrap gap-1.5">
                  <UiBadge v-if="m.key" tone="current">Khóa</UiBadge>
                  <UiBadge v-if="m.master" tone="good">Gốc</UiBadge>
                </span>
              </td>
              <td :class="cell" class="text-steel">{{ shapeText(m.shape) }}</td>
            </tr>
          </tbody>
        </table>
        <DauAi v-if="proposal.nguon === 'ai'" nhan="AI đề xuất nghĩa cột" />
        <small class="text-micro text-fog">{{ proposal.nguon === 'ai' ? 'AI đề xuất từ tên cột và dạng giá trị, không thấy giá trị nào' : 'Đề xuất theo tên cột' }}; quản trị hệ thống đã xem lại trước khi gửi.</small>
      </template>

      <template v-else-if="proposal.loai === 'gop'">
        <p class="wrap-anywhere">{{ proposal.subject.department }} ghi nhà cung cấp là “{{ proposal.subject.name }}” ({{ proposal.subject.id }}). Chọn đúng nhà cung cấp rồi quyết định “Đúng là nhà cung cấp này”, hoặc quyết định “Không phải”.</p>
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-only">Nhà cung cấp được chọn</legend>
          <label v-for="c in proposal.candidates" :key="c.key" class="flex cursor-pointer gap-3 rounded-button border-2 p-3"
            :class="choice === c.key ? 'border-blue bg-blue-tint' : 'border-ash'">
            <input type="radio" name="ungVien" class="mt-1" :value="c.key" :checked="choice === c.key" @change="emit('update:choice', c.key)" />
            <span class="min-w-0">
              <span class="block font-medium wrap-anywhere">{{ c.label }}</span>
              <span class="block text-small text-steel">{{ c.reason }}</span>
              <span v-for="m in c.members" :key="`${m.view}:${m.id}`" class="block text-small text-fog wrap-anywhere">{{ m.department }} · {{ m.id }} · {{ m.name }}</span>
            </span>
          </label>
        </fieldset>
      </template>

      <template v-else-if="proposal.loai === 'xung-dot'">
        <p class="wrap-anywhere">{{ proposal.conceptLabel }} của {{ proposal.entityLabel }} không giống nhau giữa các {{ t('phongBan') }}.
          <template v-if="proposal.master">Chọn “Sửa theo phòng gốc” để DX-OS gửi phiếu sửa tới {{ t('phongBan') }} giữ bản ghi lệch, hoặc “Phòng tôi đúng” kèm lý do.</template>
          <template v-else>Chưa rõ phòng gốc: chọn giá trị đúng rồi “Sửa theo phòng gốc (hoặc giá trị đã chọn)”; mỗi bản ghi khác giá trị đó thành một phiếu cho {{ t('phongBan') }} chủ nguồn xác nhận.</template>
        </p>
        <p v-if="fix" class="font-medium wrap-anywhere">Sẽ sửa: {{ fix.from }} → {{ fix.to }} ({{ fix.department }})</p>
        <table class="w-full text-small">
          <thead><tr class="border-b border-ash"><th scope="col" :class="head">{{ T('phongBan') }}</th><th scope="col" :class="head">Mã</th><th scope="col" :class="head">{{ proposal.conceptLabel }}</th></tr></thead>
          <tbody>
            <tr v-for="m in proposal.members" :key="`${m.view}:${m.id}`" class="border-b border-ash">
              <td :class="cell">{{ m.department }} <UiBadge v-if="m.master" tone="good">Gốc</UiBadge></td>
              <td :class="cell">{{ m.id }}</td>
              <td :class="cell">
                <span class="block font-medium wrap-anywhere">{{ m.value }}</span>
                <span v-if="proposal.master && proposal.deviating?.view === m.view" class="block text-micro text-red">Lệch so với gốc</span>
              </td>
            </tr>
          </tbody>
        </table>
        <fieldset v-if="!proposal.master" class="flex flex-col gap-2">
          <legend class="mb-1 text-small font-semibold">Giá trị đúng</legend>
          <label v-for="v in proposal.values" :key="v" class="flex cursor-pointer items-center gap-3 rounded-button border-2 p-3"
            :class="pick === v ? 'border-blue bg-blue-tint' : 'border-ash'">
            <input type="radio" name="giaTriDung" :value="v" :checked="pick === v" @change="emit('update:pick', v)" />
            <span class="font-medium wrap-anywhere">{{ v }}</span>
          </label>
        </fieldset>
      </template>

      <template v-else-if="proposal.loai === 'phieu' && ticket">
        <p class="wrap-anywhere">{{ ticket.ma }} · {{ ticket.nguon }} của {{ ticket.phongBan }}: {{ ticket.thaoTac === 'sua' ? 'sửa' : 'thêm' }} dòng {{ rowOf(ticket) }}</p>
        <ul class="flex flex-col gap-1 rounded-button border border-ash bg-paper-soft px-3.5 py-2.5">
          <li v-for="(line, i) in changeLines(ticket)" :key="i" class="font-medium wrap-anywhere">{{ line }}</li>
        </ul>
        <p class="text-small text-steel wrap-anywhere">{{ why }}</p>
        <p class="text-small text-steel">{{ ASKS[proposal.buoc] }}</p>
      </template>
    </div>
  </UiPanel>
</template>
