<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Lead Funnel, Consultant Workload Distribution, 1-click Follow-up & Remarketing Campaign Insights -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { card, input } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  giaiDoanBadge,
  type GiaiDoanKhach,
  type KhachFunnelResponse,
  type KhachTuKenhRow,
  type NhanVienTuVanCfg,
} from './truyen-thong.ts'

const props = defineProps({
  funnel: { type: Object as PropType<KhachFunnelResponse | null>, default: null },
  consultants: { type: Array as PropType<NhanVienTuVanCfg[]>, default: () => [] },
  busy: String,
})
const emit = defineEmits<{
  refresh: []
  'launch-campaign': [sanPham: string]
  track: [pid: string]
}>()

const stageFilter = ref<'all' | GiaiDoanKhach>('all')
const followBusyId = ref('')
const patchBusyId = ref('')
const panelError = ref('')
const lastFollowMsg = ref<{ name: string; text: string; sent: boolean; info: string } | null>(null)

const filteredLeads = computed(() => {
  const items = props.funnel?.items ?? []
  if (stageFilter.value === 'all') return items
  return items.filter((r) => (r.giai_doan || (r.sdt ? 'da-mo-ho-so' : 'da-bao-gia')) === stageFilter.value)
})

const consultantNames = computed(() => {
  const set = new Set<string>()
  for (const c of props.consultants) if (c.username) set.add(c.username)
  for (const t of props.funnel?.taiNhanVien ?? []) if (t.username) set.add(t.username)
  return [...set]
})

async function sendFollowUp(row: KhachTuKenhRow) {
  if (followBusyId.value) return
  followBusyId.value = row.id
  panelError.value = ''
  try {
    const res = await api<{ tinNhan: string; daGuiMessenger: boolean; thongBao: string }>(
      `/truyen-thong/khach/${encodeURIComponent(row.id)}/bam-duoi`,
      { method: 'POST', body: {} },
    )
    lastFollowMsg.value = {
      name: row.ho_ten || 'Khách hàng',
      text: res.tinNhan,
      sent: res.daGuiMessenger,
      info: res.thongBao,
    }
    toast({ title: res.daGuiMessenger ? 'Đã gửi tin bám đuôi qua Messenger' : 'Đã soạn & ghi nhận tin bám đuôi' })
    emit('refresh')
  } catch (e) {
    panelError.value = (e as Error)?.message || 'Chưa gửi được tin bám đuôi lúc này.'
  } finally {
    followBusyId.value = ''
  }
}

async function updateLead(row: KhachTuKenhRow, patch: { giaiDoan?: GiaiDoanKhach; nguoiPhuTrach?: string }) {
  if (patchBusyId.value) return
  patchBusyId.value = row.id
  panelError.value = ''
  try {
    await api(`/truyen-thong/khach/${encodeURIComponent(row.id)}`, {
      method: 'PATCH',
      body: patch,
    })
    toast({ title: patch.giaiDoan === 'da-chot' ? 'Đã đánh dấu chốt thành công' : 'Đã cập nhật thông tin chăm sóc' })
    emit('refresh')
  } catch (e) {
    panelError.value = (e as Error)?.message || 'Chưa cập nhật được trạng thái khách hàng.'
  } finally {
    patchBusyId.value = ''
  }
}
</script>

<template>
  <section id="tt-lead-funnel" class="flex flex-col gap-4 p-4" :class="card">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
          <TruyenThongIcon name="user-plus" size="sm" />
        </span>
        <div>
          <h2 class="text-title font-semibold text-charcoal">Phễu khách hàng · Bám đuôi &amp; Phân phối tư vấn</h2>
          <p class="text-micro text-fog">Theo dõi từ lúc hỏi giá đến khi chốt, chia tải đều cho tư vấn viên</p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <button v-for="f in ([
          { id: 'all', label: 'Tất cả' },
          { id: 'da-bao-gia', label: 'Đã báo giá' },
          { id: 'cho-sdt', label: 'Đang xin SĐT' },
          { id: 'da-mo-ho-so', label: 'Đã giao tư vấn' },
          { id: 'da-chot', label: 'Đã chốt' },
        ] as const)" :key="f.id" type="button"
          class="cursor-pointer rounded-pill border px-2.5 py-1 text-micro font-semibold transition"
          :class="stageFilter === f.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
          @click="stageFilter = f.id">
          {{ f.label }}
        </button>
      </div>
    </div>

    <!-- Remarketing Insights + Consultant Workload Strip -->
    <div v-if="funnel && (funnel.nhomQuanTam.length || funnel.taiNhanVien.length)" class="grid gap-3 md:grid-cols-2">
      <div class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3">
        <p class="text-small font-semibold text-charcoal">Chủ đề khách quan tâm nhiều nhất (tạo chiến dịch bám đuôi)</p>
        <div v-if="funnel.nhomQuanTam.length" class="flex flex-col gap-1.5">
          <div v-for="g in funnel.nhomQuanTam.slice(0, 3)" :key="g.sanPham"
            class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-ash bg-canvas px-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="truncate text-small font-medium text-charcoal">{{ g.sanPham }}</p>
              <p class="text-micro tabular-nums text-fog">{{ g.soQuanTam }} quan tâm · {{ g.soCoSdt }} có SĐT · {{ g.soDaChot }} đã chốt</p>
            </div>
            <UiButton size="sm" @click="emit('launch-campaign', g.sanPham)">
              <span class="inline-flex items-center gap-1">
                <TruyenThongIcon name="sparkles" size="xs" />
                <span>Tạo chiến dịch</span>
              </span>
            </UiButton>
          </div>
        </div>
        <p v-else class="text-micro text-fog">Chưa có dữ liệu nhóm quan tâm.</p>
      </div>

      <div class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3">
        <p class="text-small font-semibold text-charcoal">Phân bổ tải tư vấn viên hiện tại</p>
        <div v-if="funnel.taiNhanVien.length" class="flex flex-col gap-1.5">
          <div v-for="nv in funnel.taiNhanVien" :key="nv.username"
            class="flex items-center justify-between gap-2 rounded-button border border-ash bg-canvas px-3 py-2 text-small">
            <span class="font-medium text-charcoal">{{ nv.username }}</span>
            <span class="flex items-center gap-2 text-micro tabular-nums">
              <UiBadge tone="current">{{ nv.dangMo }} đang chăm sóc</UiBadge>
              <UiBadge v-if="nv.daChot" tone="good">{{ nv.daChot }} đã chốt</UiBadge>
            </span>
          </div>
        </div>
        <p v-else class="text-micro text-fog">Chưa có phân công tư vấn viên — cấu hình danh sách ở tab Quản trị AI &amp; Skill.</p>
      </div>
    </div>

    <UiAlert v-if="panelError" tone="error">{{ panelError }}</UiAlert>

    <div v-if="lastFollowMsg" class="rounded-card border border-blue bg-blue-tint p-3 text-small">
      <div class="flex items-center justify-between gap-2">
        <p class="font-semibold text-blue-deep">Tin bám đuôi gửi tới {{ lastFollowMsg.name }}</p>
        <UiBadge :tone="lastFollowMsg.sent ? 'good' : 'wait'">{{ lastFollowMsg.sent ? 'Đã gửi Messenger' : 'Đã lưu nhật ký' }}</UiBadge>
      </div>
      <p class="mt-1 whitespace-pre-line text-charcoal">{{ lastFollowMsg.text }}</p>
      <p class="mt-1 text-micro text-steel">{{ lastFollowMsg.info }}</p>
    </div>

    <p v-if="!filteredLeads.length" class="py-6 text-center text-small text-fog">
      Chưa có khách hàng nào trong giai đoạn này.
    </p>

    <ul v-else class="flex flex-col divide-y divide-ash">
      <li v-for="row in filteredLeads" :key="row.id"
        class="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <p class="text-body font-semibold text-charcoal">{{ row.ho_ten || 'Khách quan tâm' }}</p>
            <span v-if="row.sdt" class="rounded-pill bg-blue-tint px-2 py-0.5 text-micro font-semibold tabular-nums text-blue-deep">{{ row.sdt }}</span>
            <UiBadge :tone="giaiDoanBadge(row.giai_doan || (row.sdt ? 'da-mo-ho-so' : 'da-bao-gia')).tone">
              {{ giaiDoanBadge(row.giai_doan || (row.sdt ? 'da-mo-ho-so' : 'da-bao-gia')).label }}
            </UiBadge>
            <span v-if="row.so_lan_bam_duoi" class="text-micro text-fog">· Đã bám đuôi {{ row.so_lan_bam_duoi }} lần</span>
          </div>
          <p class="mt-0.5 text-small text-steel">
            <strong class="font-medium text-charcoal">{{ row.san_pham || 'Chưa rõ nhu cầu' }}</strong>
            <span v-if="row.chi_nhanh"> · {{ row.chi_nhanh }}</span>
            <span class="text-fog"> · {{ dateTime(row.lan_tuong_tac_cuoi || row.tao_luc) }}</span>
          </p>
          <p v-if="row.ghi_chu_nho || row.nhu_cau" class="mt-0.5 truncate text-micro text-fog">
            {{ row.ghi_chu_nho || row.nhu_cau }}
          </p>
        </div>

        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <select v-if="consultantNames.length" :aria-label="`Tư vấn viên phụ trách ${row.ho_ten}`"
            :value="row.nguoi_phu_trach || ''" :class="input" class="text-micro"
            :disabled="patchBusyId === row.id || !!busy"
            @change="updateLead(row, { nguoiPhuTrach: ($event.target as HTMLSelectElement).value })">
            <option value="">Chưa giao</option>
            <option v-for="u in consultantNames" :key="u" :value="u">{{ u }}</option>
          </select>
          <span v-else-if="row.nguoi_phu_trach" class="text-micro font-medium text-steel">PT: {{ row.nguoi_phu_trach }}</span>

          <UiButton size="sm" :disabled="followBusyId === row.id || !!busy" @click="sendFollowUp(row)">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon :name="followBusyId === row.id ? 'loader' : 'send'" size="xs"
                :class="followBusyId === row.id ? 'animate-spin' : ''" />
              <span>{{ followBusyId === row.id ? 'Đang gửi…' : 'Bám đuôi' }}</span>
            </span>
          </UiButton>
          <UiButton v-if="row.giai_doan !== 'da-chot'" size="sm" variant="primary"
            :disabled="patchBusyId === row.id || !!busy"
            @click="updateLead(row, { giaiDoan: 'da-chot' })">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon name="check" size="xs" />
              <span>Đã chốt</span>
            </span>
          </UiButton>
          <UiButton v-if="row.process_instance_id" size="sm" variant="link" @click="emit('track', row.process_instance_id)">
            Tiến độ
          </UiButton>
        </div>
      </li>
    </ul>
  </section>
</template>
