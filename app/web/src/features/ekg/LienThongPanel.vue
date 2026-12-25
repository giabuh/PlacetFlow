<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a confirmation of the knowledge graph asks (spec 2, C9), on the page of its step: the meaning
     of a department source's columns, the vendor a hand-typed name may be (the choice fills ungVien), the values the
     departments record differently (with no master, the right one fills giaTriDung), or a data change ticket to agree to or
     apply (Liên thông, luồng ghi). Values are shown in full only here, to the head who must fix them. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch, type PropType } from 'vue'
import type { ColumnShape, PhieuView } from '../../../../server/ekg/types.ts'
import { t, T } from '../../core/terms.ts'
import { KEY } from './ban-do.ts'
import { agreeing, byHand, changeLines, doubts, KIND_TITLE, placeOf, readFrom, shapeText } from './lien-thong.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'

type MappingRow = { column: string; label?: string; conceptLabel?: string | null; key?: boolean; master?: boolean; shape?: ColumnShape | null }
type GopSubject = { department: string; name: string; id: string }
type GopMember = { view: string; id: string; department: string; name: string }
type GopCandidate = { key: string; label: string; reason: string; members: GopMember[] }
type ConflictMember = { view: string; label?: string; id: string; department: string; value: string; master?: boolean; muc?: string; docLuc?: string | null }
type LienThongProposal = {
  id?: number
  loai: string
  state?: string
  lanTruoc?: string | null
  // nguon
  nhan?: string
  view?: string
  phong_ban?: string
  kindLabel?: string
  unitName?: string
  mapping?: MappingRow[]
  nguon?: string
  // gop
  subject?: { department: string; name: string; id: string }
  candidates?: GopCandidate[]
  // xung-dot
  concept?: string
  conceptLabel?: string
  entityLabel?: string
  master?: { department: string; view?: string } | null
  deviating?: { view: string } | null
  members?: ConflictMember[]
  values?: string[]
  // phieu
  phieu?: PhieuView | null
  buoc?: string
  laChu?: boolean
  apNgay?: boolean
}

const props = defineProps({ proposal: Object as PropType<LienThongProposal | null>, error: String, loading: Boolean, choice: String, pick: String,
  missing: String }) // what still has to be chosen here before the decision
const emit = defineEmits(['update:choice', 'update:pick'])
const title = computed(() => KIND_TITLE[props.proposal?.loai as string] ?? 'Nội dung cần xác nhận')
const cell = 'py-2 pr-3 last:pr-0 align-top'
const head = 'py-2 pr-3 last:pr-0 text-left text-micro font-semibold text-fog'
// A conflict with a master: the deviating record's value and the master's, as the ticket will ask.
const fix = computed(() => {
  const p = props.proposal
  const from = p?.master && p.members?.find((m) => m.view === p.deviating?.view)
  const to = from && p.members!.find((m) => m.master)
  return to ? { from: from.value, to: to.value, department: from.department } : null
})
const ticket = computed(() => props.proposal?.phieu)
const why = computed(() => (ticket.value?.lyDo?.loai === 'ho-so'
  ? `Từ ${t('hoSo')} đã duyệt “${ticket.value.lyDo.tieuDe}”${ticket.value.lyDo.nguoiDuyet ? `, duyệt bởi ${ticket.value.lyDo.nguoiDuyet}` : ''}.`
  : `Vì hai phòng ghi khác nhau${ticket.value?.lyDo?.goc ? `; giá trị của ${ticket.value.lyDo.goc.phongBan} được lấy làm chuẩn` : ''}.`))
const agree = computed(() => agreeing(props.proposal)?.fix)
const asks = computed(() => (props.proposal?.buoc === 'confirmTicket' ? `${agree.value!.before} Nếu không, chọn “Không đồng ý” và ghi lý do.`
  : `Bạn cần tự ${byHand(placeOf(ticket.value!))}. Xong thì bấm nút ở cuối trang. Yêu cầu tự đóng khi thấy giá trị mới.`))
const said = ref<HTMLElement | null>(null)
watch(() => props.missing, async (now) => { if (!now) return; await nextTick(); said.value?.scrollIntoView?.({ block: 'center' }) })
</script>

<template>
  <UiPanel :title="title">
    <p v-if="loading" class="text-steel">Đang tải nội dung cần xác nhận…</p>
    <p v-else-if="error" class="text-steel">{{ error }}</p>
    <div v-else-if="proposal" class="flex flex-col gap-4">
      <div v-if="missing" ref="said"><UiAlert tone="error">{{ missing }}</UiAlert></div>
      <UiAlert v-if="proposal.lanTruoc" tone="wait">{{ proposal.lanTruoc }}</UiAlert>

      <template v-if="proposal.loai === 'nguon'">
        <p class="wrap-anywhere">{{ proposal.nhan }} của {{ proposal.phong_ban }}: mỗi dòng là một {{ proposal.kindLabel?.toLowerCase() }}. {{ proposal.unitName }} giữ dữ liệu này.</p>
        <table class="w-full text-small">
          <thead><tr class="border-b border-ash"><th scope="col" :class="head">Cột</th><th scope="col" :class="head">Ghi gì</th><th scope="col" :class="head">Dạng giá trị</th></tr></thead>
          <tbody>
            <tr v-for="m in proposal.mapping" :key="m.column" class="border-b border-ash">
              <td :class="cell"><span class="block font-medium">{{ m.label }}</span></td>
              <td :class="cell">
                <span>{{ m.conceptLabel ?? 'Không dùng' }}</span>
                <span class="mt-1 flex flex-wrap gap-1.5">
                  <UiBadge v-if="m.key" tone="current">Để nhận ra từng dòng</UiBadge>
                  <UiBadge v-if="m.master" tone="good">Lấy làm chuẩn khi ghi khác nhau</UiBadge>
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
        <p class="wrap-anywhere">{{ (proposal.subject as GopSubject).department }} ghi nhà cung cấp là “{{ (proposal.subject as GopSubject).name }}” ({{ (proposal.subject as GopSubject).id }}). Chọn đúng nhà cung cấp rồi quyết định “Đúng là nhà cung cấp này”, hoặc quyết định “Không phải”.</p>
        <fieldset class="flex flex-col gap-2">
          <legend class="sr-only">Nhà cung cấp được chọn</legend>
          <label v-for="c in proposal.candidates" :key="c.key" class="flex cursor-pointer gap-3 rounded-button border p-3"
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
          <template v-if="proposal.master">Chọn “{{ agree?.press }}” để theo giá trị của {{ proposal.master.department }}, hoặc “Phòng tôi đúng” kèm lý do.</template>
          <template v-else>Chọn giá trị đúng bên dưới rồi “Sửa theo giá trị đúng”; {{ t('phongBan') }} nào ghi khác sẽ nhận một yêu cầu và tự sửa trong dữ liệu của mình.</template>
        </p>
        <p v-if="agree" id="ai-sua" class="wrap-anywhere">{{ agree.before }}</p>
        <p v-if="fix" class="font-medium">Cần sửa: <span class="whitespace-nowrap">{{ fix.from }}</span> <span class="whitespace-nowrap">→ {{ fix.to }}</span> ({{ fix.department }})</p>
        <div class="overflow-x-auto">
          <table class="w-full text-small">
            <thead><tr class="border-b border-ash"><th scope="col" :class="head">{{ T('phongBan') }}</th><th scope="col" :class="head">Mã</th><th scope="col" :class="head">{{ proposal.conceptLabel }}</th></tr></thead>
            <tbody>
              <tr v-for="m in proposal.members" :key="`${m.view}:${m.id}`" class="border-b border-ash">
                <td :class="cell">{{ m.department }} <UiBadge v-if="m.master" tone="good">Lấy làm chuẩn</UiBadge></td>
                <td :class="cell" class="whitespace-nowrap">{{ m.id }}</td>
                <td :class="cell">
                  <span class="block font-medium whitespace-nowrap">{{ m.value }}</span>
                  <span v-if="proposal.master && proposal.deviating?.view === m.view" class="block text-micro text-red">Khác giá trị chuẩn</span>
                  <span class="block text-micro text-fog wrap-anywhere">{{ readFrom(m) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="flex flex-col gap-1.5 text-small text-steel wrap-anywhere"><p v-for="d in doubts(proposal)" :key="d">{{ d }}</p></div>
        <fieldset v-if="!proposal.master" class="flex flex-col gap-2">
          <legend class="mb-1 text-small font-semibold">Giá trị đúng</legend>
          <label v-for="v in proposal.values" :key="v" class="flex cursor-pointer items-center gap-3 rounded-button border p-3"
            :class="pick === v ? 'border-blue bg-blue-tint' : 'border-ash'">
            <input type="radio" name="giaTriDung" :value="v" :checked="pick === v" @change="emit('update:pick', v)" />
            <span class="font-medium whitespace-nowrap">{{ v }}</span>
          </label>
        </fieldset>
      </template>

      <template v-else-if="proposal.loai === 'phieu' && ticket">
        <p class="wrap-anywhere">{{ ticket.ma }} · {{ ticket.nguon }} của {{ ticket.phongBan }}: {{ ticket.thaoTac === 'sua' ? 'sửa' : 'thêm' }} dòng {{ ticket[KEY].nhan || ticket[KEY].cot }} = {{ ticket[KEY].giaTri }}</p>
        <ul class="flex flex-col gap-1 rounded-button border border-ash bg-paper-soft px-3.5 py-2.5">
          <li v-for="(line, i) in changeLines(ticket)" :key="i" class="font-medium wrap-anywhere">{{ line }}</li>
        </ul>
        <p class="text-small text-steel wrap-anywhere">{{ why }}</p>
        <p id="ai-sua" class="wrap-anywhere">{{ asks }}</p>
      </template>
    </div>
  </UiPanel>
</template>
