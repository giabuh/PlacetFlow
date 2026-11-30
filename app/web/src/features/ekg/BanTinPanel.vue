<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Hôm nay anh/chị cần biết" on the overview (spec AI làm giúp, K2): up to 5 cards, each a level tag with its number, a
     short verdict, the detail in two lines and the buttons the reader presses. Nothing is sent before the reader confirms in a dialog; "Giao tạm" and
     "Đã kiểm tra" need a reason. The assistant's summary opens from the heading; a quiet line when nothing needs attention. -->
<script setup lang="ts">
import { computed, inject, ref, watch, type PropType } from 'vue'
import type { BanTinGiaoTamListResponse, BanTinGiaoTamResponse, BanTinNhacResponse, BanTinResponse, NarrateResult } from '../../../../server/ekg/types.ts'
import type { BulletinLink, TheBanTin, TheBanTinNut } from '../../../../server/tro-ly/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { dateTime } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { card, textarea } from '../../ui/classes.ts'
import { pathText } from './impact.ts'
import { nhacFeedback, type NhacFeedback } from './nhac.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import DauAi from '../../ui/DauAi.vue'
import { vReveal } from '../../ui/reveal.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type BanTinProp = Omit<BanTinResponse, 'the' | 'summary'> & { the?: unknown[]; summary?: NarrateResult | unknown }
type GiaoTamDialog = {
  kind: 'giao-tam'
  card: TheBanTin
  loading: boolean
  viec: BanTinGiaoTamListResponse['viec']
  goiY: BanTinGiaoTamListResponse['goiY']
  chon: string[]
  nguoi: string
  lyDo: string
}
type BanTinDialog =
  | { kind: 'nhac'; card: TheBanTin }
  | { kind: 'da-kiem-tra'; card: TheBanTin; lyDo: string; loading?: boolean }
  | GiaoTamDialog

// canAsk: the reader may ask the assistant; without it a card's "Hỏi trợ lý" would lead nowhere, so it is left out.
// hideEmpty: when the host shows its own header chip for an empty day, suppress the quiet box unless syncError or a check note needs the row.
const props = defineProps({ banTin: Object as PropType<BanTinProp | null>, callApi: { type: Function as PropType<CallApi>, default: api }, canAsk: { type: Boolean, default: true }, hideEmpty: Boolean })
const emit = defineEmits(['open', 'hoi', 'empty'])
const navigate = inject(NAVIGATE, null)

const MAX_CARDS = 5
const TAG: Record<string, string> = { chan: 'bg-red-tint text-red-deep', 'luu-y': 'bg-amber-tint text-charcoal', ok: 'bg-green-tint text-green' }
const BUTTON: Array<'primary' | 'secondary'> = ['primary', 'secondary']
const MUC: Record<string, string> = { chan: 'Cần xử lý', 'luu-y': 'Lưu ý', ok: 'Ổn' }
const NUMBER: Record<string, string> = { chan: 'text-red-deep', 'luu-y': 'text-amber', ok: 'text-green' }
const STRIPE: Record<string, string> = { chan: 'border-l-red', 'luu-y': 'border-l-amber', ok: 'border-l-green' }
const FEEDBACK_TONE: Record<string, string> = {
  ok: 'border-green/30 bg-green-tint text-green',
  wait: 'border-amber/35 bg-amber-tint text-charcoal',
  neutral: 'border-ash bg-paper-soft text-steel',
}
const clock = (at: string | null | undefined) => {
  const s = dateTime(at)
  return s === '—' ? '—' : s.slice(-5)
}

// A card marked as checked leaves at once; the next load leaves it out too.
const gone = ref(new Set<string>())
const expanded = ref(false)
const detail = ref<string | null>(null)
const showSummary = ref(false)
const note = ref('')
const cardFeedback = ref<Record<string, NhacFeedback>>({})
watch(() => props.banTin, () => {
  expanded.value = false
  detail.value = null
})

const cards = computed(() => ((props.banTin?.the ?? []) as TheBanTin[]).filter((c) => !gone.value.has(c.key)))
const shown = computed(() => (expanded.value ? cards.value : cards.value.slice(0, MAX_CARDS)))
// As many columns as cards up to three, and four as two by two, so a row is never left with one card or a gap.
const columns = computed(() => ({ 1: '', 2: 'md:grid-cols-2', 4: 'md:grid-cols-2' })[shown.value.length as 1 | 2 | 4] ?? 'md:grid-cols-2 lg:grid-cols-3')
const buttonsOf = (c: TheBanTin) => (props.canAsk ? c.nut : c.nut.filter((n) => n.ma !== 'hoi'))
const extraCount = computed(() => Math.max(0, cards.value.length - MAX_CARDS))
const syncedClock = computed(() => clock(props.banTin?.syncedAt))
const quiet = computed(() => Boolean(props.banTin?.syncedAt && !props.banTin.syncError && !cards.value.length))
watch(quiet, (v) => emit('empty', v), { immediate: true })

function openLink(link: BulletinLink | undefined) {
  if (!link?.route) return
  emit('open', link)
  navigate?.(link.route, {}, link.query ?? {})
}

// The dialog of the button pressed: { kind, card, ... }. Only its confirm calls the server.
const dialog = ref<BanTinDialog | null>(null)
const working = ref(false)
const dialogError = ref('')
const TITLE: Record<BanTinDialog['kind'], string> = { nhac: `Nhắc ${t('nguoiDuyet')}?`, 'giao-tam': `Giao tạm ${t('hoSo')}`, 'da-kiem-tra': 'Đánh dấu đã kiểm tra' }
const CONFIRM: Record<BanTinDialog['kind'], string> = { nhac: 'Gửi nhắc', 'giao-tam': 'Giao tạm', 'da-kiem-tra': 'Đánh dấu' }
const DESCRIBE: Record<BanTinDialog['kind'], string> = {
  nhac: `Xếp hàng tin nhắn riêng trên Mattermost cho những ${t('nguoiDuyet')} bước này (trừ bạn). Mỗi người chỉ được nhắc tối đa một lần mỗi ngày.`,
  'giao-tam': `Người được chọn sẽ thấy các ${t('hoSo')} này trong ${T('hopViec')} và quyết định thay. Trợ lý chỉ gợi ý người, anh/chị chọn.`,
  'da-kiem-tra': 'Mục này sẽ rời bản tin. Lý do được ghi lại.',
}

async function openHandOver(c: TheBanTin) {
  dialog.value = { kind: 'giao-tam', card: c, loading: true, viec: [], goiY: [], chon: [], nguoi: '', lyDo: '' }
  try {
    const r = await props.callApi<BanTinGiaoTamListResponse>(`/ban-tin/giao-tam?key=${encodeURIComponent(c.key)}`)
    if (dialog.value?.card.key === c.key) Object.assign(dialog.value, { loading: false, viec: r.viec, goiY: r.goiY, chon: r.viec.map((v) => v.id) })
  } catch (e) {
    if (dialog.value?.card.key === c.key) {
      (dialog.value as GiaoTamDialog).loading = false
      dialogError.value = (e as Error).message
    }
  }
}

function press(c: TheBanTin, n: TheBanTinNut) {
  note.value = ''
  dialogError.value = ''
  if (n.ma === 'xem') openLink(n.link)
  else if (n.ma === 'hoi') emit('hoi', n.cau)
  else if (n.ma === 'nhac') dialog.value = { kind: 'nhac', card: c }
  else if (n.ma === 'da-kiem-tra') dialog.value = { kind: 'da-kiem-tra', card: c, lyDo: '' }
  else if (n.ma === 'giao-tam') openHandOver(c)
}

const pick = (id: string, on: boolean) => { (dialog.value as GiaoTamDialog).chon = on ? [...new Set([...(dialog.value as GiaoTamDialog).chon, id])] : (dialog.value as GiaoTamDialog).chon.filter((x) => x !== id) }
const reasonOk = (s: string | null | undefined) => String(s ?? '').trim().length >= 3
const canConfirm = computed(() => {
  const d = dialog.value
  if (!d) return false
  if (d.kind === 'nhac') return true
  if (d.kind === 'da-kiem-tra') return reasonOk(d.lyDo)
  return !d.loading && !!d.nguoi && d.chon.length > 0 && reasonOk(d.lyDo)
})

async function confirm() {
  const d = dialog.value!
  if (!canConfirm.value || working.value) return
  working.value = true
  dialogError.value = ''
  try {
    if (d.kind === 'nhac') {
      const r = await props.callApi<BanTinNhacResponse>('/ban-tin/nhac', { method: 'POST', body: { key: d.card.key } })
      cardFeedback.value = { ...cardFeedback.value, [d.card.key]: nhacFeedback(r) }
    } else if (d.kind === 'giao-tam') {
      const r = await props.callApi<BanTinGiaoTamResponse>('/ban-tin/giao-tam', { method: 'POST', body: { key: d.card.key, viec: d.chon, username: d.nguoi, lyDo: d.lyDo.trim() } })
      note.value = `Đã giao ${r.daGiao} ${t('hoSo')} cho ${d.goiY.find((p) => p.username === d.nguoi)?.ten ?? d.nguoi}.`
    } else {
      await props.callApi('/ban-tin/da-kiem-tra', { method: 'POST', body: { key: d.card.key, lyDo: d.lyDo.trim() } })
      gone.value = new Set([...gone.value, d.card.key])
      note.value = 'Đã ghi nhận, mục này rời bản tin.'
    }
    dialog.value = null
  } catch (e) {
    dialogError.value = (e as Error).message
  } finally {
    working.value = false
  }
}
const close = () => {
  if (working.value) return
  dialog.value = null
  dialogError.value = ''
}
</script>

<template>
  <div v-if="banTin?.syncedAt && !cards.length && (!hideEmpty || banTin.syncError || note)" class="flex flex-col gap-2">
    <UiAlert v-if="banTin.syncError" tone="wait">Đồ thị chưa đồng bộ được, bản tin có thể đã cũ.</UiAlert>
    <p v-if="note" role="status" class="text-small text-green">{{ note }}</p>
    <p v-if="!hideEmpty || banTin.syncError" class="flex flex-wrap items-center justify-between gap-2 rounded-card border border-ash bg-canvas px-4.5 py-3 text-small text-fog">
      <span>Hôm nay chưa có điều gì cần chú ý.</span>
      <span class="text-micro" :class="banTin.syncError ? 'text-amber' : 'text-fog'">Cập nhật lúc {{ syncedClock }}</span>
    </p>
  </div>
  <section v-else-if="banTin?.syncedAt && cards.length" aria-labelledby="ban-tin-tieu-de" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <h3 id="ban-tin-tieu-de" class="font-display text-title font-bold">Hôm nay anh/chị cần biết {{ cards.length }} việc</h3>
      <span class="flex flex-wrap items-center gap-3">
        <button v-if="banTin.summary" type="button" class="cursor-pointer text-small font-medium text-violet hover:underline" :aria-expanded="showSummary"
          aria-controls="ban-tin-tom-tat" @click="showSummary = !showSummary">✦ {{ showSummary ? 'Ẩn tóm tắt của trợ lý' : 'Tóm tắt của trợ lý' }}</button>
        <span class="text-micro" :class="banTin.syncError ? 'text-amber' : 'text-fog'">Cập nhật lúc {{ syncedClock }}</span>
      </span>
    </div>
    <div v-if="banTin.summary && showSummary" id="ban-tin-tom-tat" class="flex flex-col gap-1 rounded-card border border-ash bg-paper-soft px-4 py-3">
      <DauAi v-if="(banTin.summary as NarrateResult).by === 'ai'" nhan="AI tóm tắt" />
      <p class="wrap-anywhere">{{ (banTin.summary as NarrateResult).text }}</p>
      <small class="text-micro text-fog">
        {{ (banTin.summary as NarrateResult).by === 'ai' ? 'AI viết từ các mục trên; mọi con số đã được đối chiếu.' : 'Câu mẫu từ mục cao nhất.' }}
      </small>
    </div>
    <UiAlert v-if="banTin.syncError" tone="wait">Đồ thị chưa đồng bộ được, bản tin có thể đã cũ.</UiAlert>
    <p v-if="note" role="status" class="text-small font-semibold text-green">{{ note }}</p>

    <ul class="grid gap-3" :class="columns">
      <li v-for="(c, i) in shown" :id="`the-${c.key}`" :key="c.key" v-reveal :style="{ animationDelay: `${(i % 3) * 90}ms` }"
        :class="[card, 'rise-in flex min-w-0 flex-col gap-2 border-l-3 p-4', STRIPE[c.muc] ?? 'border-l-smoke']">
        <div class="flex items-start justify-between gap-3">
          <span class="shrink-0 rounded-pill px-2.5 py-0.5 text-micro font-semibold" :class="TAG[c.muc] ?? 'bg-paper text-steel'">{{ MUC[c.muc] ?? 'Cần biết' }}</span>
          <span v-if="c.so != null || c.nhanSo" class="min-w-0 text-right text-micro text-fog wrap-anywhere">
            <strong v-if="c.so != null" class="font-semibold tabular-nums" :class="NUMBER[c.muc] ?? 'text-steel'">{{ c.so }}</strong> {{ c.nhanSo }}
          </span>
        </div>
        <p class="text-title font-semibold wrap-anywhere">{{ c.ketLuan }}</p>
        <p class="text-small text-steel wrap-anywhere" :class="detail === c.key ? '' : 'line-clamp-2'">{{ c.chiTiet }}</p>
        <p v-if="detail === c.key && c.canCu?.length" class="text-micro text-steel wrap-anywhere">Căn cứ: {{ pathText(c.canCu) }}</p>
        <button type="button" class="cursor-pointer self-start text-micro text-fog hover:underline" :aria-expanded="detail === c.key"
          @click="detail = detail === c.key ? null : c.key">{{ detail === c.key ? '▾ Thu gọn' : '▸ Chi tiết' }}</button>
        <!-- The first button leads; a third reads as a link, so three buttons still fit one row of a card. -->
        <div class="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-ash pt-3">
          <UiButton v-for="(n, i) in buttonsOf(c)" :id="`the-${c.key}-${n.ma}`" :key="n.ma" size="sm" :variant="BUTTON[i] ?? 'link'" @click="press(c, n)">{{ n.nhan }}</UiButton>
        </div>
        <div v-if="cardFeedback[c.key]" :id="`the-${c.key}-phan-hoi`" role="status"
          class="flex flex-col gap-0.5 rounded-input border px-3 py-2 text-micro"
          :class="FEEDBACK_TONE[cardFeedback[c.key].tone] ?? FEEDBACK_TONE.neutral">
          <p class="font-semibold wrap-anywhere">
            <span v-if="cardFeedback[c.key].tone === 'ok'" aria-hidden="true">✓ </span>{{ cardFeedback[c.key].text }}
          </p>
          <p v-if="cardFeedback[c.key].detail" class="opacity-85 wrap-anywhere">{{ cardFeedback[c.key].detail }}</p>
        </div>
      </li>
    </ul>
    <div v-if="extraCount > 0">
      <UiButton size="sm" :aria-expanded="expanded" @click="expanded = !expanded">{{ expanded ? 'Thu gọn' : `Xem thêm ${extraCount} việc` }}</UiButton>
    </div>

    <UiDialog :open="!!dialog" :title="dialog ? TITLE[dialog.kind] : 'Bản tin'" :description="dialog ? DESCRIBE[dialog.kind] : undefined"
      :confirm-label="dialog ? CONFIRM[dialog.kind] : 'Xác nhận'" :confirm-disabled="!canConfirm" :busy="working" @close="close" @confirm="confirm">
      <template v-if="dialog">
        <p class="font-semibold wrap-anywhere">{{ dialog.card.ketLuan }}</p>
        <template v-if="dialog.kind === 'giao-tam'">
          <p v-if="dialog.loading" role="status" class="text-fog">Trợ lý đang tìm người phù hợp…</p>
          <template v-else-if="dialog.viec.length">
            <fieldset class="flex flex-col gap-1.5">
              <legend class="mb-1 text-small font-semibold">{{ T('hoSo') }}</legend>
              <label v-for="v in dialog.viec" :key="v.id" class="flex items-start gap-2 text-small">
                <input :id="`giao-tam-viec-${v.id}`" type="checkbox" :checked="dialog.chon.includes(v.id)" class="mt-0.5" @change="pick(v.id, ($event.target as HTMLInputElement).checked)" />
                <span class="wrap-anywhere">{{ v.tieuDe }} · chờ {{ v.soNgay }} ngày</span>
              </label>
            </fieldset>
            <fieldset class="flex flex-col gap-1.5">
              <legend class="mb-1 text-small font-semibold">Giao cho (trợ lý gợi ý)</legend>
              <p v-if="!dialog.goiY.length" class="text-small text-fog">Không có ai phù hợp để gợi ý.</p>
              <label v-for="p in dialog.goiY" :key="p.username" class="flex items-start gap-2 text-small">
                <input :id="`giao-tam-nguoi-${p.username}`" type="radio" name="giao-tam-nguoi" :checked="dialog.nguoi === p.username" class="mt-0.5" @change="dialog.nguoi = p.username" />
                <span class="wrap-anywhere"><span class="font-semibold">{{ p.ten }}</span> · {{ p.ly }}</span>
              </label>
            </fieldset>
          </template>
        </template>
        <UiField v-if="dialog.kind !== 'nhac' && !dialog.loading" id="ban-tin-ly-do" label="Lý do" required>
          <textarea id="ban-tin-ly-do" :value="dialog.lyDo" :class="textarea" rows="2" maxlength="500"
            :placeholder="dialog.kind === 'giao-tam' ? 'Ví dụ: Chị Lan nghỉ phép đến thứ Sáu' : 'Ví dụ: Đã gọi xác minh, là người thân đã khai báo'" @input="dialog.lyDo = ($event.target as HTMLTextAreaElement).value"></textarea>
        </UiField>
        <UiAlert v-if="dialogError" tone="error">{{ dialogError }}</UiAlert>
      </template>
    </UiDialog>
  </section>
</template>
