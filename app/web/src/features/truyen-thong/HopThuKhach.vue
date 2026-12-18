<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Staff inbox: one holder per Messenger customer. Only the holder can type; others see read-only and may request a transfer.
     Shows the customer's nurture schedule and call/Zalo tasks next to the conversation. -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { card, input } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  phutTruoc,
  trangThaiHoiThoaiBadge,
  type HopThuChiTiet,
  type HopThuItem,
  type HopThuResponse,
  type NhanVienTuVanCfg,
} from './truyen-thong.ts'

type Loc = 'cua-toi' | 'cho' | 'tu-dong' | 'khac' | 'tat-ca'

const props = defineProps({
  consultants: { type: Array as PropType<NhanVienTuVanCfg[]>, default: () => [] },
  focusSender: { type: String, default: '' },
  busy: String,
})
const emit = defineEmits<{ changed: [] }>()

const data = ref<HopThuResponse | null>(null)
const loc = ref<Loc>('cua-toi')
const selectedId = ref('')
const detail = ref<HopThuChiTiet | null>(null)
const draft = ref('')
const sending = ref(false)
const suggesting = ref(false)
const acting = ref('')
const err = ref('')
const transferTo = ref('')
let timer: ReturnType<typeof setInterval> | null = null

const toi = computed(() => data.value?.toi ?? '')
const items = computed(() => data.value?.items ?? [])
const dangHoatDong = (i: HopThuItem) => i.trangThai === 'cho-nguoi' || i.trangThai === 'nhan-vien'

const groups = computed(() => {
  const all = items.value
  return {
    'cua-toi': all.filter((i) => i.nguoiGiu === toi.value && dangHoatDong(i)),
    cho: all.filter((i) => i.trangThai === 'cho-nguoi' && !i.nguoiGiu),
    'tu-dong': all.filter((i) => i.trangThai === 'tu-dong'),
    khac: all.filter((i) => i.nguoiGiu && i.nguoiGiu !== toi.value && dangHoatDong(i)),
    'tat-ca': all,
  } satisfies Record<Loc, HopThuItem[]>
})
const shown = computed(() => groups.value[loc.value])
const FILTERS: Array<{ id: Loc; label: string }> = [
  { id: 'cua-toi', label: 'Của tôi' },
  { id: 'cho', label: 'Đang chờ' },
  { id: 'tu-dong', label: 'Tự động' },
  { id: 'khac', label: 'Người khác giữ' },
  { id: 'tat-ca', label: 'Tất cả' },
]

const ht = computed(() => detail.value?.hoiThoai ?? null)
const quyen = computed(() => detail.value?.quyen ?? { duocGui: false, lyDo: '' })
const toiGiu = computed(() => Boolean(ht.value && ht.value.nguoi_giu === toi.value))
const nguoiKhacGiu = computed(() => Boolean(ht.value?.nguoi_giu && ht.value.nguoi_giu !== toi.value))
const coTheNhan = computed(() => Boolean(ht.value && ht.value.trang_thai !== 'da-chot' && (!ht.value.nguoi_giu || (ht.value.trang_thai === 'cho-nguoi' && ht.value.nguoi_giu === toi.value))))
const viec = computed(() => (detail.value?.lich ?? []).filter((s) => s.trang_thai === 'viec'))
const lichHienThi = computed(() => (detail.value?.lich ?? []).filter((s) => s.trang_thai !== 'viec'))
const lichDangChay = computed(() => lichHienThi.value.some((s) => s.trang_thai === 'cho'))
const lichTamDung = computed(() => lichHienThi.value.some((s) => s.trang_thai === 'tam-dung'))
const transferOptions = computed(() => props.consultants.map((c) => c.username).filter((u) => u && u !== ht.value?.nguoi_giu))

const LOAI_LABEL: Record<string, string> = { messenger: 'Messenger', 'uu-dai': 'Tin ưu đãi', 'goi-dien': 'Gọi điện / Zalo' }
const BUOC_TONE: Record<string, 'good' | 'current' | 'wait' | 'neutral' | 'bad'> = {
  'da-gui': 'good', cho: 'current', 'tam-dung': 'wait', 'bo-qua': 'neutral', loi: 'bad', viec: 'wait',
}
const BUOC_LABEL: Record<string, string> = {
  'da-gui': 'Đã gửi', cho: 'Sắp gửi', 'tam-dung': 'Tạm dừng', 'bo-qua': 'Bỏ qua', loi: 'Lỗi', viec: 'Việc cần làm',
}

function nguoiGui(name: string, chieu: string): { label: string; icon: string } {
  if (chieu === 'vao') return { label: 'Khách', icon: 'user' }
  if (/Nhân viên/.test(name)) return { label: name, icon: 'user' }
  if (/Chăm sóc tự động/.test(name)) return { label: 'Chăm sóc tự động', icon: 'gift' }
  return { label: 'Trả lời tự động', icon: 'auto' }
}

async function load() {
  try {
    data.value = await api<HopThuResponse>('/truyen-thong/hop-thu')
    if (!selectedId.value) {
      const first = groups.value['cua-toi'][0] ?? groups.value.cho[0]
      if (first) await select(first.senderId)
    }
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa tải được hộp thư.'
  }
}

async function loadDetail(id: string) {
  if (!id) return
  try {
    const d = await api<HopThuChiTiet>(`/truyen-thong/hop-thu/${encodeURIComponent(id)}`)
    if (selectedId.value === id) detail.value = d
  } catch (e) {
    if (selectedId.value === id) err.value = (e as Error)?.message || 'Chưa tải được cuộc trò chuyện.'
  }
}

async function select(id: string) {
  if (selectedId.value !== id) {
    draft.value = ''
    transferTo.value = ''
  }
  selectedId.value = id
  err.value = ''
  await loadDetail(id)
}

async function act(key: string, path: string, body: Record<string, unknown> = {}, okMsg = '') {
  if (!selectedId.value || acting.value) return
  acting.value = key
  err.value = ''
  try {
    await api(`/truyen-thong/hop-thu/${encodeURIComponent(selectedId.value)}${path}`, { method: 'POST', body })
    if (okMsg) toast({ title: okMsg })
    await Promise.all([load(), loadDetail(selectedId.value)])
    emit('changed')
  } catch (e) {
    err.value = (e as Error)?.message || 'Thao tác chưa thành công.'
    await Promise.all([load(), loadDetail(selectedId.value)])
  } finally {
    acting.value = ''
  }
}

async function send() {
  const text = draft.value.trim()
  if (!text || sending.value || !selectedId.value) return
  sending.value = true
  err.value = ''
  try {
    await api(`/truyen-thong/hop-thu/${encodeURIComponent(selectedId.value)}/gui`, { method: 'POST', body: { noiDung: text } })
    draft.value = ''
    await Promise.all([loadDetail(selectedId.value), load()])
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa gửi được tin nhắn.'
  } finally {
    sending.value = false
  }
}

async function suggest() {
  if (!selectedId.value || suggesting.value) return
  suggesting.value = true
  try {
    const res = await api<{ goiY: string }>(`/truyen-thong/hop-thu/${encodeURIComponent(selectedId.value)}/goi-y`, { method: 'POST', body: {} })
    draft.value = res.goiY
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa lấy được câu trả lời gợi ý.'
  } finally {
    suggesting.value = false
  }
}

async function toggleTruc() {
  const next = !data.value?.sanSang
  try {
    const res = await api<{ sanSang: boolean; daChiaLai: number }>('/truyen-thong/truc', { method: 'PUT', body: { sanSang: next } })
    toast({ title: res.sanSang ? 'Bạn đã sẵn sàng nhận khách' : (res.daChiaLai ? `Đã tạm nghỉ, chia lại ${res.daChiaLai} khách cho đồng đội` : 'Đã tạm nghỉ nhận khách') })
    await load()
    emit('changed')
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa đổi được trạng thái.'
  }
}

watch(() => props.focusSender, (id) => { if (id) { loc.value = 'tat-ca'; void select(id) } }, { immediate: true })

onMounted(() => {
  void load()
  timer = setInterval(() => {
    void load()
    if (selectedId.value) void loadDetail(selectedId.value)
  }, 15_000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
defineExpose({ reload: load })
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-cols-12">
    <!-- Left: thread list -->
    <section class="flex flex-col overflow-hidden lg:col-span-4" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash px-3 py-2.5">
        <div class="flex items-center gap-2">
          <TruyenThongIcon name="inbox" size="sm" class="text-blue" />
          <span class="text-small font-semibold text-charcoal">Hộp thư khách</span>
          <span v-if="data" class="text-micro tabular-nums text-fog">Đang giữ {{ data.dangGiuCuaToi }}/{{ data.gioiHan }}</span>
        </div>
        <button id="tt-truc-toggle" type="button" role="switch" :aria-checked="Boolean(data?.sanSang)"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-micro font-semibold transition"
          :class="data?.sanSang ? 'border-green-tint bg-green-tint text-green' : 'border-ash bg-paper-soft text-steel'"
          @click="toggleTruc">
          <span class="size-2 rounded-pill" :class="data?.sanSang ? 'bg-green' : 'bg-smoke'" aria-hidden="true" />
          <span>{{ data?.sanSang ? 'Sẵn sàng nhận khách' : 'Tạm nghỉ' }}</span>
        </button>
      </div>
      <div class="flex flex-wrap gap-1.5 border-b border-ash px-3 py-2">
        <button v-for="f in FILTERS" :key="f.id" type="button"
          class="inline-flex cursor-pointer items-center gap-1 rounded-pill border px-2.5 py-0.5 text-micro font-semibold transition"
          :class="loc === f.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
          @click="loc = f.id">
          <span>{{ f.label }}</span>
          <span class="tabular-nums opacity-75">{{ groups[f.id].length }}</span>
        </button>
      </div>
      <ul class="flex max-h-80 flex-col divide-y divide-ash overflow-y-auto">
        <li v-if="!shown.length" class="px-4 py-8 text-center text-small text-fog">
          {{ loc === 'cua-toi' ? 'Bạn chưa giữ khách nào. Xem mục “Đang chờ” để nhận khách.' : 'Không có khách trong mục này.' }}
        </li>
        <li v-for="it in shown" :key="it.senderId">
          <button type="button" class="flex w-full cursor-pointer gap-2.5 px-3 py-2.5 text-left transition"
            :class="[selectedId === it.senderId ? 'bg-blue-tint' : 'hover:bg-paper-soft', it.nguoiGiu && it.nguoiGiu !== toi && it.trangThai !== 'da-chot' ? 'opacity-70' : '']"
            @click="select(it.senderId)">
            <span class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-paper text-micro font-bold text-steel">
              {{ (it.hoTen || '?').trim().split(/\s+/).slice(-1)[0].slice(0, 2).toUpperCase() }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate text-small font-semibold text-charcoal">{{ it.hoTen }}</span>
                <span class="shrink-0 text-micro tabular-nums" :class="it.choQuaLau ? 'font-bold text-red' : 'text-fog'">
                  {{ it.trangThai === 'cho-nguoi' ? `Chờ ${phutTruoc(it.giaoLuc)}` : phutTruoc(it.tinCuoiLuc) }}
                </span>
              </span>
              <span class="mt-0.5 block truncate text-micro text-steel">{{ it.chieuCuoi === 'ra' ? 'Trang: ' : '' }}{{ it.tinCuoi || it.lyDoCho || '—' }}</span>
              <span class="mt-1 flex flex-wrap items-center gap-1">
                <UiBadge :tone="trangThaiHoiThoaiBadge(it, toi).tone">{{ trangThaiHoiThoaiBadge(it, toi).label }}</UiBadge>
                <span v-if="it.nhanTuAppFb" class="inline-flex items-center gap-1 text-micro text-violet">
                  <TruyenThongIcon name="phone" size="xs" />App Facebook
                </span>
                <span v-if="it.viecCanLam" class="inline-flex items-center gap-1 text-micro font-semibold text-amber">
                  <TruyenThongIcon name="call" size="xs" />{{ it.viecCanLam }} việc
                </span>
                <span v-else-if="it.lichTiepTheo" class="inline-flex items-center gap-1 text-micro text-violet">
                  <TruyenThongIcon name="gift" size="xs" />{{ it.lichTiepTheo.tieuDe }}
                </span>
              </span>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <!-- Middle: conversation -->
    <section class="flex flex-col overflow-hidden lg:col-span-5" :class="card">
      <template v-if="ht">
        <header class="flex flex-wrap items-center justify-between gap-2 border-b border-ash px-4 py-2.5">
          <div class="min-w-0">
            <p class="truncate text-body font-semibold text-charcoal">{{ ht.ho_ten || 'Khách Messenger' }}</p>
            <p class="truncate text-micro text-fog">{{ [ht.san_pham, ht.chi_nhanh].filter(Boolean).join(' · ') || 'Chưa rõ nhu cầu' }}</p>
          </div>
          <UiBadge :tone="trangThaiHoiThoaiBadge({ trangThai: ht.trang_thai, nguoiGiu: ht.nguoi_giu }, toi).tone">
            {{ trangThaiHoiThoaiBadge({ trangThai: ht.trang_thai, nguoiGiu: ht.nguoi_giu }, toi).label }}
          </UiBadge>
        </header>

        <div class="flex min-h-72 max-h-80 flex-col gap-2.5 overflow-y-auto bg-paper-soft p-4">
          <p v-if="!detail?.messages.length" class="my-auto text-center text-small text-fog">Chưa có tin nhắn.</p>
          <div v-for="m in detail?.messages ?? []" :key="m.id" class="flex flex-col gap-0.5"
            :class="m.chieu === 'vao' ? 'items-start' : 'items-end'">
            <div class="max-w-sm rounded-card px-3 py-2 text-small"
              :class="m.chieu === 'vao' ? 'border border-ash bg-canvas text-charcoal'
                : /Nhân viên/.test(m.sender_name) ? 'bg-amber-tint text-charcoal border border-amber-tint'
                  : /Chăm sóc tự động/.test(m.sender_name) ? 'border border-ash bg-canvas text-steel' : 'bg-blue text-canvas'">
              <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
            </div>
            <span class="inline-flex items-center gap-1 text-micro text-fog">
              <TruyenThongIcon :name="nguoiGui(m.sender_name, m.chieu).icon" size="xs" />
              <span>{{ nguoiGui(m.sender_name, m.chieu).label }} · {{ dateTime(m.tao_luc) }}</span>
              <span v-if="m.chieu === 'vao' && !m.da_xu_ly" class="font-semibold text-amber">· chờ người trả lời</span>
            </span>
          </div>
        </div>

        <!-- Holder controls -->
        <div class="flex flex-col gap-2 border-t border-ash bg-canvas p-3">
          <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>

          <div v-if="ht.xin_nhan_boi && toiGiu" class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-amber-tint bg-amber-tint px-3 py-2 text-small">
            <span><strong>{{ ht.xin_nhan_boi }}</strong> xin nhận lại khách này.</span>
            <span class="flex gap-1.5">
              <UiButton size="sm" variant="primary" :disabled="!!acting" @click="act('xin-ok', '/xin-nhan/tra-loi', { dongY: true }, 'Đã chuyển khách')">Đồng ý</UiButton>
              <UiButton size="sm" :disabled="!!acting" @click="act('xin-no', '/xin-nhan/tra-loi', { dongY: false })">Từ chối</UiButton>
            </span>
          </div>

          <template v-if="quyen.duocGui && ht.trang_thai !== 'da-chot'">
            <div class="flex gap-2">
              <textarea id="tt-hop-thu-input" v-model="draft" rows="2" maxlength="1000" :class="input" class="min-w-0 flex-1"
                placeholder="Nhập tin nhắn gửi khách…" @keydown.enter.exact.prevent="send" />
              <div class="flex flex-col gap-1.5">
                <UiButton variant="primary" :disabled="!draft.trim() || sending" @click="send">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon :name="sending ? 'loader' : 'send'" size="xs" :class="sending ? 'animate-spin' : ''" />Gửi</span>
                </UiButton>
                <UiButton size="sm" :disabled="suggesting" title="Soạn nháp theo đoạn chat và bảng giá" @click="suggest">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon :name="suggesting ? 'loader' : 'note'" size="xs" :class="suggesting ? 'animate-spin' : ''" />Gợi ý</span>
                </UiButton>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-micro text-fog">Tự trả về trả lời tự động nếu bạn im {{ data?.phutTuTraVe ?? 30 }} phút</span>
              <span class="flex flex-wrap items-center gap-1.5">
                <select v-model="transferTo" :class="input" class="text-micro" aria-label="Chuyển khách cho">
                  <option value="">Chuyển cho…</option>
                  <option v-for="u in transferOptions" :key="u" :value="u">{{ u }}</option>
                </select>
                <UiButton size="sm" :disabled="!transferTo || !!acting" @click="act('chuyen', '/chuyen', { toUser: transferTo }, `Đã chuyển khách cho ${transferTo}`)">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon name="repeat" size="xs" />Chuyển</span>
                </UiButton>
                <UiButton size="sm" :disabled="!!acting" @click="act('tra-ve', '/tra-ve', {}, 'Đã trả khách về trả lời tự động')">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon name="undo" size="xs" />Trả về tự động</span>
                </UiButton>
                <UiButton size="sm" :disabled="!!acting" @click="act('chot', '/chot', {}, 'Đã đánh dấu chốt khách')">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon name="check" size="xs" />Đã chốt</span>
                </UiButton>
              </span>
            </div>
          </template>

          <div v-else-if="ht.trang_thai !== 'da-chot'" class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-ash bg-paper-soft px-3 py-2.5">
            <span class="inline-flex items-center gap-1.5 text-small text-steel">
              <TruyenThongIcon :name="nguoiKhacGiu ? 'lock' : 'hand'" size="sm" />
              <span>{{ quyen.lyDo }}</span>
            </span>
            <span class="flex gap-1.5">
              <UiButton v-if="coTheNhan" id="tt-nhan-khach" size="sm" variant="primary" :disabled="!!acting"
                @click="act('nhan', '/nhan', {}, 'Bạn đã nhận khách này')">
                <span class="inline-flex items-center gap-1"><TruyenThongIcon name="hand" size="xs" />Nhận khách</span>
              </UiButton>
              <UiButton v-if="nguoiKhacGiu && ht.xin_nhan_boi !== toi" size="sm" :disabled="!!acting"
                @click="act('xin', '/xin-nhan', {}, `Đã xin nhận lại từ ${ht.nguoi_giu}`)">
                Xin nhận lại
              </UiButton>
              <span v-else-if="ht.xin_nhan_boi === toi" class="text-micro text-fog">Đã xin nhận lại, chờ {{ ht.nguoi_giu }} trả lời</span>
              <UiButton v-if="nguoiKhacGiu && detail?.laQuanLy" size="sm" :disabled="!!acting" @click="act('tra-ve', '/tra-ve', {}, 'Đã trả khách về trả lời tự động')">
                Trả về tự động
              </UiButton>
            </span>
          </div>
          <p v-else class="text-center text-small text-green">Khách đã chốt.</p>
        </div>
      </template>
      <div v-else class="flex min-h-72 flex-col items-center justify-center gap-2 px-6 py-10 text-center text-fog">
        <TruyenThongIcon name="messages-square" size="lg" class="text-silver" />
        <p class="text-small">Chọn một khách bên trái để xem cuộc trò chuyện.</p>
      </div>
    </section>

    <!-- Right: customer + nurture schedule -->
    <aside class="flex flex-col gap-3 lg:col-span-3">
      <section v-if="ht" class="flex flex-col gap-2 p-3.5" :class="card">
        <p class="text-micro font-semibold tracking-wide text-steel uppercase">Khách hàng</p>
        <dl class="grid grid-cols-3 gap-x-2 gap-y-1 text-small">
          <dt class="text-fog">SĐT</dt><dd class="col-span-2 font-medium tabular-nums">{{ detail?.khach?.sdt || 'Chưa có' }}</dd>
          <dt class="text-fog">Người giữ</dt><dd class="col-span-2 font-medium">{{ ht.nguoi_giu || 'Trả lời tự động' }}</dd>
          <dt class="text-fog">Phụ trách</dt><dd class="col-span-2 font-medium">{{ detail?.khach?.nguoi_phu_trach || '—' }}</dd>
          <dt class="text-fog">Nhận ưu đãi</dt><dd class="col-span-2 font-medium">{{ ht.tu_choi_cham_soc ? 'Đã từ chối' : ht.dong_y_uu_dai ? 'Đã đồng ý' : 'Chưa' }}</dd>
        </dl>
        <p v-if="ht.ly_do_cho" class="rounded-button bg-paper-soft px-2.5 py-1.5 text-micro text-steel">{{ ht.ly_do_cho }}</p>
      </section>

      <section v-if="viec.length" class="flex flex-col gap-2 p-3.5" :class="card">
        <p class="inline-flex items-center gap-1.5 text-micro font-semibold tracking-wide text-amber uppercase">
          <TruyenThongIcon name="call" size="xs" />Việc cần làm
        </p>
        <div v-for="v in viec" :key="v.id" class="flex flex-col gap-1.5 rounded-button border border-amber-tint bg-amber-tint p-2.5 text-micro">
          <p class="text-charcoal">{{ v.noi_dung }}</p>
          <p class="text-steel">{{ v.ket_qua }}</p>
          <UiButton size="sm" :disabled="!!acting" @click="act('viec', `/viec/${v.id}/xong`, { ketQua: 'Đã liên hệ' }, 'Đã ghi nhận đã liên hệ')">Đã liên hệ</UiButton>
        </div>
      </section>

      <section v-if="ht" class="flex flex-col gap-2 p-3.5" :class="card">
        <div class="flex items-center justify-between gap-2">
          <p class="inline-flex items-center gap-1.5 text-micro font-semibold tracking-wide text-steel uppercase">
            <TruyenThongIcon name="gift" size="xs" class="text-violet" />Lịch chăm sóc
          </p>
          <UiBadge v-if="lichDangChay" tone="current">Đang chạy</UiBadge>
          <UiBadge v-else-if="lichTamDung" tone="wait">Tạm dừng</UiBadge>
        </div>
        <p v-if="!lichHienThi.length" class="text-micro text-fog">Chưa có lịch. Lịch tự tạo khi khách hỏi giá mà chưa chốt.</p>
        <ol v-else class="flex flex-col gap-1.5">
          <li v-for="s in lichHienThi" :key="s.id" class="flex items-start justify-between gap-2 border-l-2 pl-2.5 text-micro"
            :class="s.trang_thai === 'cho' ? 'border-blue' : s.trang_thai === 'da-gui' ? 'border-green' : 'border-ash'">
            <span class="min-w-0">
              <span class="block font-semibold text-charcoal">{{ s.tieu_de }}</span>
              <span class="block text-fog">{{ LOAI_LABEL[s.loai] }} · {{ dateTime(s.gui_luc) }}</span>
              <span v-if="s.ket_qua" class="block text-steel">{{ s.ket_qua }}</span>
            </span>
            <UiBadge :tone="BUOC_TONE[s.trang_thai] ?? 'neutral'">{{ BUOC_LABEL[s.trang_thai] ?? s.trang_thai }}</UiBadge>
          </li>
        </ol>
        <div class="flex flex-wrap gap-1.5 pt-1">
          <UiButton v-if="lichDangChay" size="sm" :disabled="!!acting" @click="act('cs', '/cham-soc', { hanhDong: 'tam-dung' }, 'Đã tạm dừng lịch chăm sóc')">
            <span class="inline-flex items-center gap-1"><TruyenThongIcon name="pause" size="xs" />Tạm dừng</span>
          </UiButton>
          <UiButton v-if="lichTamDung" size="sm" :disabled="!!acting" @click="act('cs', '/cham-soc', { hanhDong: 'tiep-tuc' }, 'Đã chạy lại lịch chăm sóc')">Tiếp tục</UiButton>
          <UiButton v-if="!lichDangChay && !lichTamDung && ht.trang_thai !== 'da-chot'" size="sm" :disabled="!!acting"
            @click="act('cs', '/cham-soc', { hanhDong: 'tao' }, 'Đã tạo lịch chăm sóc')">
            <span class="inline-flex items-center gap-1"><TruyenThongIcon name="plus" size="xs" />Tạo lịch</span>
          </UiButton>
          <UiButton v-if="lichDangChay || lichTamDung" size="sm" variant="link" :disabled="!!acting" @click="act('cs', '/cham-soc', { hanhDong: 'dung' }, 'Đã dừng lịch chăm sóc')">Dừng hẳn</UiButton>
        </div>
        <p class="text-micro text-fog">Quá 24 giờ, Facebook chỉ cho gửi tin ưu đãi khi khách đã bấm “Nhận ưu đãi”; nếu không, hệ thống chuyển thành việc gọi điện / Zalo.</p>
      </section>
    </aside>
  </div>
</template>
