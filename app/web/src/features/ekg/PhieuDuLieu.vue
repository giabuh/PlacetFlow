<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Phiếu thay đổi dữ liệu" (Liên thông, luồng ghi), as GET /api/lien-thong/phieu gives it: per source the viewer answers for,
     how it takes changes and its tickets with their history. The owner's head switches "áp ngay"; the system administrator sets
     where a mức 3 source takes changes and the secret it checks, which is sent once and never shown back. ?phieu=<id> opens one. -->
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
import { STATE, LEVEL, stateOf, changeLines, rowOf, actorOf } from './phieu.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'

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
const EMPTY = { diaChi: '', khoaBiMat: '' }
const form = ref({ ...EMPTY })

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
  <UiPanel v-else-if="nguon" id="phieu-du-lieu" title="Phiếu thay đổi dữ liệu"
    :description="`Thay đổi từ ${t('hoSo')} đã duyệt hoặc từ chỗ dữ liệu lệch, gửi ${t('phongBan')} chủ nguồn. PlacetFlow không tự ghi; phiếu tự đóng khi lần đọc sau thấy giá trị mới.`">
    <p v-if="!nguon.length" class="text-body text-steel">Chưa có nguồn nào đang hoạt động.</p>
    <ul v-else class="flex flex-col gap-3">
      <li v-for="s in nguon" :id="`phieu-nguon-${s.view}`" :key="s.view" class="flex scroll-mt-4 flex-col gap-3 rounded-card border border-card-border bg-canvas p-4 shadow-subtle">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="font-semibold text-ink wrap-anywhere">{{ s.nhan }}</p>
            <p class="text-small text-steel">{{ s.phongBan }} · {{ s.phieu.length }} phiếu</p>
          </div>
          <UiBadge :tone="s.muc === 'ghi' ? 'good' : 'current'">{{ LEVEL[s.muc] ?? s.muc }}</UiBadge>
        </div>

        <label v-if="s.laChu" class="flex items-start gap-2 text-small">
          <input :id="`ap-ngay-${s.view}`" type="checkbox" role="switch" class="mt-0.5" :checked="s.apNgay" :disabled="!!busy" @change="setApNgay(s, ($event.target as HTMLInputElement).checked)" />
          <span>Phiếu từ {{ t('hoSo') }} đã duyệt được áp ngay, không chờ xác nhận từng phiếu (phiếu từ dữ liệu lệch luôn chờ xác nhận)</span>
        </label>
        <p v-else class="text-small text-steel">{{ s.apNgay ? `Phiếu từ ${t('hoSo')} đã duyệt được áp ngay.` : 'Mỗi phiếu chờ trưởng phòng chủ nguồn xác nhận.' }}</p>

        <template v-if="quanTri && s.muc !== 'tep'">
          <div class="flex flex-wrap items-center gap-2 text-small">
            <span class="text-steel">Địa chỉ nhận thay đổi: <span class="font-semibold text-charcoal">{{ s.coDiaChi ? 'Đã đặt' : 'Chưa đặt' }}</span><span v-if="!s.coDiaChi" class="text-fog"> (chưa nhận phiếu tự động, mức 3 chưa bật)</span></span>
            <UiButton v-if="editing !== s.view" :id="`dich-${s.view}`" size="sm" :disabled="!!busy" @click="editDich(s)">{{ s.coDiaChi ? 'Đổi địa chỉ nhận' : 'Đặt địa chỉ nhận' }}</UiButton>
          </div>
          <form v-if="editing === s.view" class="grid gap-3 rounded-card border border-ash bg-paper-soft p-3 md:grid-cols-2" @submit.prevent="saveDich(s)">
            <UiField :id="`dia-chi-${s.view}`" :label="`Địa chỉ nhận của phần mềm ${t('phongBan')}`"
              hint="IT của phòng cung cấp. PlacetFlow gửi phiếu thay đổi đã duyệt tới đây, có chữ ký bằng khóa bí mật; phần mềm của phòng tự kiểm và tự ghi. Để trống để tắt mức 3 của nguồn này.">
              <input :id="`dia-chi-${s.view}`" :class="input" type="url" maxlength="2000" autocomplete="off" placeholder="https://muahang.congty.vn/api/thay-doi" :value="form.diaChi" @input="form.diaChi = ($event.target as HTMLInputElement).value.trim()" />
            </UiField>
            <UiField :id="`bi-mat-${s.view}`" label="Khóa bí mật" hint="16–200 ký tự; dùng để ký mỗi lần gửi, không hiện lại sau khi lưu">
              <input :id="`bi-mat-${s.view}`" :class="input" type="password" maxlength="200" autocomplete="new-password" :value="form.khoaBiMat" @input="form.khoaBiMat = ($event.target as HTMLInputElement).value" />
            </UiField>
            <div class="flex flex-wrap gap-2 md:col-span-2">
              <UiButton type="submit" variant="primary" :disabled="!!busy">Lưu</UiButton>
              <UiButton variant="link" @click="closeDich">Hủy</UiButton>
            </div>
          </form>
        </template>

        <p v-if="!s.phieu.length" class="text-small text-fog">Chưa có phiếu nào.</p>
        <ul v-else class="flex flex-col divide-y divide-ash border-t border-ash">
          <li v-for="p in s.phieu" :id="`phieu-${p.id}`" :key="p.id" class="scroll-mt-4 py-2.5">
            <button :id="`phieu-mo-${p.id}`" type="button" class="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-left"
              :aria-expanded="opened === p.id" :aria-controls="`phieu-chi-tiet-${p.id}`" @click="opened = opened === p.id ? null : p.id">
              <span class="font-semibold text-ink">{{ p.ma }}</span>
              <span class="min-w-0 flex-1 text-small wrap-anywhere">{{ p.thaoTac === 'sua' ? 'Sửa' : 'Thêm' }} dòng {{ rowOf(p) }}</span>
              <UiBadge :tone="stateOf(p).tone">{{ stateOf(p).label }}</UiBadge>
              <span class="text-micro text-fog">{{ date(p.taoLuc) }}</span>
            </button>
            <div v-if="opened === p.id" :id="`phieu-chi-tiet-${p.id}`" class="mt-2 flex flex-col gap-2 text-small">
              <ul class="flex flex-col gap-0.5">
                <li v-for="(line, i) in changeLines(p)" :key="i" class="font-medium wrap-anywhere">{{ line }}</li>
              </ul>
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
      </li>
    </ul>
  </UiPanel>
</template>
