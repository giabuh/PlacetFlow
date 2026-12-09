<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Phiếu thay đổi dữ liệu" (Liên thông, luồng ghi), as GET /api/lien-thong/phieu gives it: one flat list of the tickets of every
     source the viewer answers for, newest change first, each with a mini 4-step indicator and who acts next. The settings
     disclosure holds, per source, the owner head's "áp ngay" switch and the system administrator's receive address and secret,
     which is sent once and never shown back. ?phieu=<id> opens one. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, nextTick, type PropType } from 'vue'
import type { LienThongPhieuResponse, PhieuSourceGroup, PhieuView } from '../../../../server/ekg/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { RUN, ROUTE } from '../../core/run.ts'
import { date, dateTime } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import { showTarget } from '../../core/target.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { STATE, stateOf, changeLines, rowOf, actorOf, ticketSteps, nextActor, isOpen, type StepState } from './phieu.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiInfo from '../../ui/UiInfo.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({ busy: String, quanTri: Boolean, callApi: { type: Function as PropType<CallApi>, default: api } })
const emit = defineEmits(['loaded'])
const run = inject(RUN, null)
const route = inject(ROUTE, null)
const working = (label: string, fn: () => Promise<void>) => (run ? run(label, fn) : fn())
const enc = encodeURIComponent

const nguon = ref<PhieuSourceGroup[] | null>(null)
const error = ref('')
const opened = ref<number | null>(null)
const editing = ref<string | null>(null)
const filter = ref<'tat-ca' | 'mo' | 'dong'>('tat-ca')
const settingsOpen = ref(false)
const FILTERS = [{ key: 'tat-ca', label: 'Tất cả' }, { key: 'mo', label: 'Đang mở' }, { key: 'dong', label: 'Đã đóng' }] as const
const chip = 'cursor-pointer rounded-pill border px-3 py-1 text-small'
const STEP_CLASS: Record<StepState, string> = {
  done: 'border-green bg-green text-canvas', current: 'border-blue bg-blue text-canvas', bad: 'border-red bg-red text-canvas',
  stopped: 'border-steel bg-steel text-canvas', todo: 'border-ash bg-canvas text-fog',
}
const stepMark = (s: { n: number; state: StepState }) => (s.state === 'done' ? '✓' : s.state === 'bad' || s.state === 'stopped' ? '✗' : String(s.n))
const EMPTY = { diaChi: '', khoaBiMat: '' }
const form = ref({ ...EMPTY })

// Every ticket with its source, newest state change first.
const tickets = computed(() => (nguon.value ?? []).flatMap((s) => s.phieu.map((p) => ({ ...p, nguonNhan: s.nhan })))
  .sort((a, b) => (b.doiLuc ?? b.taoLuc).localeCompare(a.doiLuc ?? a.taoLuc)))
const shown = computed(() => tickets.value.filter((p) => filter.value === 'tat-ca' || isOpen(p) === (filter.value === 'mo')))
const mark = (p: PhieuView) => (p.thaoTac === 'sua' ? 'Sửa' : 'Thêm') + ' dòng ' + rowOf(p)
const shortReason = (p: PhieuView) => p.lyDo?.tieuDe || (p.lyDo?.loai === 'ho-so' ? p.hoSo : '') || 'Dữ liệu lệch'

const load = () => working('Đang tải…', async () => {
  error.value = ''
  try {
    nguon.value = (await props.callApi<LienThongPhieuResponse>('/lien-thong/phieu')).nguon
    emit('loaded', nguon.value)
  } catch (e) {
    error.value = (e as Error).message || 'Chưa tải được phiếu thay đổi dữ liệu.'
  }
})

// A bulletin card or a conflict on the map links here with ?phieu=<id>.
const wanted = computed(() => Number(route?.value.query.phieu) || null)
async function land() {
  if (!wanted.value || !nguon.value) return
  opened.value = wanted.value
  filter.value = 'tat-ca'
  await nextTick()
  showTarget(`phieu-${wanted.value}`)
}
onMounted(async () => { await load(); await land() })
watch(wanted, land)

const save = (label: string, path: string, body: unknown, done: string) => working(label, async () => {
  try {
    await props.callApi(path, { method: 'PUT', body })
  } catch (e) {
    toast({ title: (e as Error).message, tone: 'bad' })
    return
  }
  toast({ title: done })
  await load()
})
const setApNgay = (s: PhieuSourceGroup, on: boolean) => save('Đang lưu…', `/lien-thong/nguon/${enc(s.view)}/ap-ngay`, { apNgay: on },
  on ? `Phiếu từ ${t('hoSo')} đã duyệt của ${s.nhan} sẽ được áp ngay` : `Mỗi phiếu của ${s.nhan} sẽ chờ xác nhận`)
const tatDich = (s: PhieuSourceGroup) => save('Đang lưu…', `/admin/lien-thong/nguon/${enc(s.view)}/dich`, { diaChi: '', khoaBiMat: '' }, `Đã tắt mức 3 của ${s.nhan}`)
const editDich = (s: PhieuSourceGroup) => { editing.value = s.view; form.value = { ...EMPTY } }
const closeDich = () => { editing.value = null; form.value = { ...EMPTY } }
function saveDich(s: PhieuSourceGroup) {
  const body = { ...form.value }
  closeDich()
  return save('Đang lưu…', `/admin/lien-thong/nguon/${enc(s.view)}/dich`, body, body.diaChi ? `Đã đặt địa chỉ nhận cho ${s.nhan}` : `Đã tắt mức 3 của ${s.nhan}`)
}
const reason = (p: PhieuView) => (p.lyDo?.loai === 'ho-so'
  ? `Từ ${t('hoSo')} đã duyệt: ${p.lyDo.tieuDe || p.hoSo}${p.lyDo.nguoiDuyet ? ` · duyệt bởi ${p.lyDo.nguoiDuyet}` : ''}`
  : `${p.lyDo?.tieuDe || 'Dữ liệu lệch'}${p.lyDo?.goc ? ` · phòng gốc ${p.lyDo.goc.phongBan}` : ''}`)
</script>

<template>
  <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  <UiPanel v-else-if="nguon" id="phieu-du-lieu" title="Phiếu thay đổi dữ liệu" :description="`Yêu cầu sửa dữ liệu, gửi cho ${t('phongBan')} chủ nguồn.`">
    <p v-if="!nguon.length" class="text-body text-steel">Chưa có nguồn nào đang hoạt động.</p>
    <div v-else class="flex flex-col gap-4">
      <ol class="flex flex-wrap gap-x-4 gap-y-1 text-small text-steel" aria-label="Các bước của một phiếu">
        <li>① Có phiếu</li><li>② Trưởng phòng xác nhận</li><li>③ Phòng sửa dữ liệu</li><li>④ Tự đóng phiếu</li>
      </ol>

      <div class="flex flex-wrap gap-2" role="group" aria-label="Lọc phiếu">
        <button v-for="f in FILTERS" :key="f.key" type="button" :aria-pressed="filter === f.key" :class="[chip, filter === f.key ? 'border-blue bg-blue text-canvas' : 'border-ash bg-canvas text-charcoal hover:bg-paper']" @click="filter = f.key">{{ f.label }}</button>
      </div>

      <p v-if="!shown.length" class="text-small text-fog">Chưa có phiếu nào.</p>
      <ul v-else class="flex flex-col divide-y divide-ash border-t border-ash">
        <li v-for="p in shown" :id="`phieu-${p.id}`" :key="p.id" class="scroll-mt-4 py-2.5">
          <button :id="`phieu-mo-${p.id}`" type="button" class="flex w-full cursor-pointer flex-col gap-2 text-left md:flex-row md:items-start md:justify-between"
            :aria-expanded="opened === p.id" :aria-controls="`phieu-chi-tiet-${p.id}`" @click="opened = opened === p.id ? null : p.id">
            <span class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="flex flex-wrap items-center gap-2">
                <span class="min-w-0 font-semibold text-ink wrap-anywhere">{{ mark(p) }}</span>
                <UiBadge :tone="stateOf(p).tone">{{ stateOf(p).label }}</UiBadge>
              </span>
              <span class="text-small font-medium wrap-anywhere">{{ changeLines(p).join('; ') }}</span>
              <span class="text-micro text-fog wrap-anywhere">{{ p.ma }} · {{ p.nguonNhan }} · {{ p.phongBan }} · {{ shortReason(p) }}</span>
            </span>
            <span class="flex shrink-0 flex-col gap-1 md:items-end">
              <span class="flex items-center gap-1" role="img" :aria-label="ticketSteps(p).map((s) => s.title).join('; ')">
                <span v-for="s in ticketSteps(p)" :key="s.n" :title="s.title" class="grid size-6 place-items-center rounded-pill border text-micro font-semibold" :class="STEP_CLASS[s.state]" aria-hidden="true">{{ stepMark(s) }}</span>
              </span>
              <span class="text-micro text-steel wrap-anywhere md:text-right">{{ nextActor(p) }}</span>
            </span>
          </button>
          <div v-if="opened === p.id" :id="`phieu-chi-tiet-${p.id}`" class="mt-2 flex flex-col gap-2 text-small">
            <p class="text-steel wrap-anywhere">{{ reason(p) }}</p>
            <p v-if="p.khopBan" class="text-green">Đã thấy trong dữ liệu của {{ p.phongBan }} ({{ p.khopBan }})<template v-if="p.khopLuc && !p.khopBan.startsWith('đọc lúc')"> lúc {{ dateTime(p.khopLuc) }}</template></p>
            <p v-if="p.loiNhan" class="text-red-deep wrap-anywhere">Phần mềm của {{ p.phongBan }} trả lời: {{ p.loiNhan }}</p>
            <p v-if="p.guiLoi" class="text-red-deep wrap-anywhere">Lỗi gửi gần nhất: {{ p.guiLoi }}</p>
            <ol class="flex flex-col gap-1 border-l-2 border-ash pl-3" aria-label="Lịch sử phiếu">
              <li v-for="(h, i) in p.nhatKy" :key="i" class="wrap-anywhere">
                <span class="font-medium">{{ STATE[h.trangThai]?.label ?? h.trangThai }}</span> · {{ actorOf(h.boi) }} · <span class="text-fog">{{ dateTime(h.luc) }}</span>
                <template v-if="h.ghiChu"> · {{ h.ghiChu }}</template>
              </li>
            </ol>
          </div>
        </li>
      </ul>

      <div class="flex flex-col gap-3 border-t border-ash pt-3">
        <button id="phieu-cai-dat" type="button" class="flex w-fit cursor-pointer items-center gap-2 text-body font-medium text-blue hover:underline"
          :aria-expanded="settingsOpen" aria-controls="phieu-cai-dat-noi-dung" @click="settingsOpen = !settingsOpen">Cài đặt · {{ nguon.length }} nguồn</button>
        <div v-if="settingsOpen" id="phieu-cai-dat-noi-dung" class="flex flex-col">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ash pb-2 text-micro font-semibold text-fog md:grid md:grid-cols-4">
            <span class="hidden md:inline">Nguồn</span>
            <span class="flex items-center gap-1">Bỏ qua xác nhận <UiInfo id="info-bo-qua" :lines="[`Phiếu từ ${t('hoSo')} đã duyệt không cần trưởng phòng xác nhận.`]" down /></span>
            <span class="flex items-center gap-1">Gửi tự động <UiInfo id="info-gui-tu-dong" :lines="['Gửi thẳng vào phần mềm của phòng (Mức 3). Cần IT cho địa chỉ và khóa.']" down /></span>
          </div>
          <ul class="flex flex-col divide-y divide-ash">
            <li v-for="s in nguon" :key="s.view" class="flex flex-col gap-2 py-2.5">
              <div class="flex flex-col gap-1.5 text-small md:grid md:grid-cols-4 md:items-center md:gap-x-4">
                <span class="min-w-0 font-semibold text-ink wrap-anywhere">{{ s.nhan }}<span class="font-normal text-steel"> · {{ s.phongBan }}</span></span>
                <span class="flex items-center gap-2"><span class="text-micro text-fog md:hidden">Bỏ qua xác nhận:</span>
                  <label v-if="s.laChu" class="flex items-center gap-2">
                    <input :id="`ap-ngay-${s.view}`" type="checkbox" role="switch" :aria-label="`Bỏ qua xác nhận: ${s.nhan}`" :checked="s.apNgay" :disabled="!!busy" @change="setApNgay(s, ($event.target as HTMLInputElement).checked)" />
                    <span>{{ s.apNgay ? 'Có' : 'Không' }}</span>
                  </label>
                  <span v-else>{{ s.apNgay ? 'Có' : 'Không' }}</span>
                </span>
                <span class="flex items-center gap-2"><span class="text-micro text-fog md:hidden">Gửi tự động:</span>{{ s.muc === 'tep' ? '—' : s.coDiaChi ? 'Có' : 'Không' }}</span>
                <span v-if="quanTri && s.muc !== 'tep' && editing !== s.view" class="flex flex-wrap items-center gap-2">
                  <UiButton :id="`dich-${s.view}`" size="sm" :disabled="!!busy" :aria-label="`${s.coDiaChi ? 'Đổi' : 'Thiết lập'} gửi tự động: ${s.nhan}`" @click="editDich(s)">{{ s.coDiaChi ? 'Đổi' : 'Thiết lập' }}</UiButton>
                  <UiButton v-if="s.coDiaChi" :id="`tat-dich-${s.view}`" size="sm" variant="link-danger" :disabled="!!busy" :aria-label="`Tắt gửi tự động: ${s.nhan}`" @click="tatDich(s)">Tắt gửi tự động</UiButton>
                </span>
                <span v-else></span>
              </div>
              <form v-if="editing === s.view" class="grid gap-3 rounded-card border border-ash bg-paper-soft p-3 md:grid-cols-2" @submit.prevent="saveDich(s)">
                <UiField :id="`dia-chi-${s.view}`" label="Địa chỉ nhận">
                  <input :id="`dia-chi-${s.view}`" :class="input" type="url" maxlength="2000" autocomplete="off" placeholder="https://muahang.congty.vn/api/thay-doi" :value="form.diaChi" @input="form.diaChi = ($event.target as HTMLInputElement).value.trim()" />
                </UiField>
                <UiField :id="`bi-mat-${s.view}`" label="Khóa bí mật" hint="16–200 ký tự; không hiện lại sau khi lưu">
                  <input :id="`bi-mat-${s.view}`" :class="input" type="password" maxlength="200" autocomplete="new-password" :value="form.khoaBiMat" @input="form.khoaBiMat = ($event.target as HTMLInputElement).value" />
                </UiField>
                <div class="flex flex-wrap gap-2 md:col-span-2">
                  <UiButton type="submit" :disabled="!!busy">Lưu</UiButton>
                  <UiButton variant="link" @click="closeDich">Hủy</UiButton>
                </div>
              </form>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </UiPanel>
</template>
