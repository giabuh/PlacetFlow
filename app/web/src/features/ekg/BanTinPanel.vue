<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Cần bạn xử lý" at the top of the overview: one ranked list, most pressing first. The host's own rows (the reader's waiting work)
     stand above the items of the bulletin. The first row is open and holds the one blue button of the page; the others show their
     sentence and one plain button, and open on a press. Items about one supplier are one row. Nothing is sent or marked before the
     reader confirms in a dialog; what was done is said on the row itself, and what was checked today stands at the foot with a way
     back. An empty list and one that could not be read never look alike. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, type PropType } from 'vue'
import type { BanTinGiaoTamListResponse, BanTinGiaoTamResponse, BanTinNhacResponse, BanTinNhacXemResponse, BanTinResponse, NarrateResult } from '../../../../server/ekg/types.ts'
import type { BulletinLink, TheBanTin, TheBanTinNut } from '../../../../server/tro-ly/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { dateTime, shortDateTime } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { textarea } from '../../ui/classes.ts'
import { holding, leftOut, nameOf, receiversFor } from './giao-tam.ts'
import { nhacFeedback, peopleText, reminderWhere, type NhacFeedback } from './nhac.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import DauAi from '../../ui/DauAi.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
// A row of the host: one sentence, what it means, one button. `sauGap`: it lets the urgent items of the bulletin go first.
export type OwnRow = { id: string; ketLuan: string; chiTiet: string; nhan: string; gap?: boolean; sauGap?: boolean }
type Item = Pick<TheBanTin, 'key' | 'ketLuan' | 'chiTiet' | 'nut'>
type Row = { key: string; gap: boolean; items: Item[] }
type BanTinDialog = { card: Item; loading: boolean } & (
  | ({ kind: 'nhac' } & BanTinNhacXemResponse)
  | { kind: 'da-kiem-tra'; lyDo: string }
  // hang: the cases still to come when they are handed over one by one; da: what was said of those already done
  | ({ kind: 'giao-tam'; chon: string[]; hang: string[]; da: string[]; nguoi: string; lyDo: string } & BanTinGiaoTamListResponse))

const props = defineProps({
  banTin: { type: Object as PropType<BanTinResponse | null>, default: null },
  own: { type: Array as PropType<OwnRow[]>, default: () => [] },
  // The host lists the reader's waiting work itself: late reviews that wait for the reader alone are not told twice.
  ownWork: Boolean,
  loading: Boolean,
  failed: { type: String, default: '' },
  reload: { type: Function as PropType<() => Promise<unknown>>, default: async () => {} },
  callApi: { type: Function as PropType<CallApi>, default: api },
  canAsk: { type: Boolean, default: true }, // without the assistant "Hỏi trợ lý" would lead nowhere
})
const emit = defineEmits<{ own: [id: string]; taken: []; open: [link: BulletinLink]; hoi: [cau: string | undefined] }>()
const navigate = inject(NAVIGATE, null)

const SHOWN = 5
const clock = (at: string | null | undefined) => dateTime(at).slice(-5)
const OTHERS = ['nhac', 'giao-tam']

const told = computed(() => ((props.banTin?.the ?? []) as TheBanTin[]).filter((c) => !(props.ownWork && c.nut.some((n) => n.ma === 'xu-ly') && !c.nut.some((n) => OTHERS.includes(n.ma)))))
const rows = computed((): Row[] => {
  const mine = (o: OwnRow): Row => ({ key: o.id, gap: !!o.gap, items: [{ key: o.id, ketLuan: o.ketLuan, chiTiet: o.chiTiet, nut: [{ ma: 'own', nhan: o.nhan }] }] })
  const out: Row[] = []
  const bySupplier = new Map<string, Row>()
  for (const c of told.value) {
    const together = c.nhom && bySupplier.get(c.nhom)
    if (together) { together.items.push(c); continue }
    const row: Row = { key: c.key, gap: c.muc === 'chan', items: [c] }
    if (c.nhom) bySupplier.set(c.nhom, row)
    out.push(row)
  }
  const urgent = out.filter((r) => r.gap).length
  out.splice(urgent, 0, ...props.own.filter((o) => o.sauGap).map(mine))
  return [...props.own.filter((o) => !o.sauGap).map(mine), ...out]
})
const all = ref(false)
const shown = computed(() => (all.value ? rows.value : rows.value.slice(0, SHOWN)))
const count = computed(() => rows.value.length)

// What was done on an item in this visit: the line it says, and the buttons that no longer apply.
const done = ref<Record<string, NhacFeedback & { gone: string[]; changed?: true }>>({})
const buttonsOf = (c: Item) => c.nut.filter((n) => (n.ma !== 'hoi' || props.canAsk) && !done.value[c.key]?.gone.includes(n.ma))
// The item of a row whose first button stands on the closed row.
const lead = (r: Row) => r.items.find((c) => buttonsOf(c).length)
const first = computed(() => rows.value.find((r) => lead(r) && !r.items.some((c) => done.value[c.key]))?.key)
// undefined: nothing pressed yet, the first row stands open.
const pressed = ref<string | null>()
const openKey = computed(() => (pressed.value === undefined ? first.value ?? rows.value[0]?.key : pressed.value))
const toggle = (key: string) => { pressed.value = openKey.value === key ? null : key }
const isMain = (r: Row, c: Item, n: TheBanTinNut) => r.key === first.value && c === lead(r) && n === buttonsOf(c)[0]

const summary = computed(() => { const s = props.banTin?.summary as NarrateResult | null; return s?.by === 'ai' ? s.text : '' })
const showSummary = ref(false)

const dialog = ref<BanTinDialog | null>(null)
const working = ref(false)
const dialogError = ref('')
const TEXT = {
  nhac: { title: `Nhắc ${t('nguoiDuyet')}`, confirm: 'Gửi lời nhắc', describe: 'Mỗi người chỉ được nhắc một lần mỗi ngày.' },
  'giao-tam': { title: 'Giao người khác', confirm: 'Giao', describe: `Người bạn chọn sẽ thấy các ${t('hoSo')} này trong ${T('hopViec')} và quyết định thay. ${T('nguoiDuyet')} hiện tại vẫn quyết định được.` },
  'da-kiem-tra': { title: 'Đã kiểm tra', confirm: 'Lưu', describe: 'Mục này rời danh sách của Ban Giám đốc. Bạn hoàn tác được trong hôm nay.' },
}

// Reads what a dialog needs before it can ask; an answer for a dialog closed meanwhile is dropped.
async function fill<R extends object>(d: BanTinDialog, path: string, use: (r: R) => object) {
  dialog.value = d
  try {
    const r = await props.callApi<R>(`${path}?key=${encodeURIComponent(d.card.key)}`)
    if (dialog.value?.kind === d.kind && dialog.value.card.key === d.card.key) Object.assign(dialog.value, use(r), { loading: false })
  } catch (e) {
    if (dialog.value?.kind === d.kind && dialog.value.card.key === d.card.key) { dialog.value.loading = false; dialogError.value = (e as Error).message }
  }
}

function press(r: Row, c: Item, n: TheBanTinNut) {
  pressed.value = r.key
  dialogError.value = ''
  if (n.ma === 'own') emit('own', c.key)
  else if (n.link) { emit('open', n.link); navigate?.(n.link.route, {}, n.link.query ?? {}) }
  else if (n.ma === 'hoi') emit('hoi', n.cau)
  else if (n.ma === 'nhac') fill<BanTinNhacXemResponse>({ kind: 'nhac', card: c, loading: true, nguoiNhan: [], daNhac: [], kenh: null }, '/ban-tin/nhac', (x) => x)
  else if (n.ma === 'giao-tam') fill<BanTinGiaoTamListResponse>({ kind: 'giao-tam', card: c, loading: true, viec: [], goiY: [], vang: [], chon: [], hang: [], da: [], nguoi: '', lyDo: '' }, '/ban-tin/giao-tam', (x) => ({ ...x, chon: x.viec.map((v) => v.id) }))
  else if (n.ma === 'da-kiem-tra') dialog.value = { kind: 'da-kiem-tra', card: c, loading: false, lyDo: '' }
}

const reasonOk = (s: string) => s.trim().length >= 3
const canConfirm = computed(() => {
  const d = dialog.value
  if (!d || d.loading) return false
  if (d.kind === 'nhac') return d.nguoiNhan.length > 0
  return reasonOk(d.lyDo) && (d.kind === 'da-kiem-tra' || (!!d.nguoi && d.chon.length > 0))
})
const handedOver = computed(() => dialog.value?.kind === 'giao-tam' && dialog.value.viec.some((v) => v.daGiao && (dialog.value as { chon: string[] }).chon.includes(v.id)))
// Only who may take every ticked case is offered (D68). When no one person can, the cases go one after the other.
type HandOver = BanTinDialog & { kind: 'giao-tam' }
const offered = computed(() => (dialog.value?.kind === 'giao-tam' ? receiversFor(dialog.value, dialog.value.chon) : []))
function choose(d: HandOver, chon: string[], hang: string[] = []) {
  Object.assign(d, { chon, hang })
  if (!offered.value.some((g) => g.people.some((p) => p.username === d.nguoi))) d.nguoi = ''
}
const pick = (d: HandOver, id: string, on: boolean) => choose(d, on ? [...d.chon, id] : d.chon.filter((x) => x !== id))
const titleOf = (d: HandOver, id: string) => `“${d.viec.find((v) => v.id === id)!.tieuDe}”`

const showChecked = ref(false)
async function confirm() {
  const d = dialog.value!
  if (!canConfirm.value || working.value) return
  working.value = true
  dialogError.value = ''
  const post = <R,>(path: string, body: object) => props.callApi<R>(path, { method: 'POST', body: { key: d.card.key, ...body } })
  try {
    if (d.kind === 'nhac') done.value[d.card.key] = { ...nhacFeedback(await post<BanTinNhacResponse>('/ban-tin/nhac', {})), gone: ['nhac'] }
    else if (d.kind === 'giao-tam') {
      const { daGiao } = await post<BanTinGiaoTamResponse>('/ban-tin/giao-tam', { viec: d.chon, username: d.nguoi, lyDo: d.lyDo.trim() })
      const to = d.goiY.find((p) => p.username === d.nguoi)!, at = clock(new Date().toISOString())
      const what = d.hang.length || d.da.length ? titleOf(d, d.chon[0]!) : `${daGiao} ${t('hoSo')}`
      d.da.push(to.toi ? `Bạn đã nhận ${what} lúc ${at}. Mở ${T('hopViec')} để quyết định.` : `Bạn đã giao ${what} cho ${to.ten} lúc ${at}.`)
      done.value[d.card.key] = { trangThai: 'da-giao', tone: 'ok', detail: '', text: d.da.join(' '), gone: daGiao === d.viec.length || d.da.length === d.viec.length ? ['nhac', ...(to.toi ? [] : ['xu-ly'])] : [], changed: true }
      if (to.toi) emit('taken')
      if (d.hang.length) {
        choose(d, d.hang.slice(0, 1), d.hang.slice(1))
        await nextTick()
        document.getElementById('giao-tam-da')?.focus()
        return
      }
    } else {
      await post('/ban-tin/da-kiem-tra', { lyDo: d.lyDo.trim() })
      showChecked.value = true
      await props.reload()
    }
    dialog.value = null
    // The row is gone with the button that opened the dialog: the reader goes on at the way back.
    if (d.kind === 'da-kiem-tra') { await nextTick(); document.getElementById(`hoan-tac-${d.card.key}`)?.focus() }
  } catch (e) {
    dialogError.value = (e as Error).message
  } finally {
    working.value = false
  }
}
function close() {
  dialog.value = null
  dialogError.value = ''
}

const undoing = ref('')
const undoError = ref('')
async function undo(key: string) {
  undoing.value = key
  undoError.value = ''
  try {
    await props.callApi('/ban-tin/da-kiem-tra/hoan-tac', { method: 'POST', body: { key } })
    await props.reload()
    // The item is back in the list, maybe inside the row of its supplier or behind "Xem thêm".
    const row = rows.value.find((r) => r.items.some((c) => c.key === key))
    if (row && !shown.value.includes(row)) all.value = true
    await nextTick()
    if (row) document.getElementById(`the-${row.key}-mo`)?.focus()
  } catch (e) {
    undoError.value = (e as Error).message
  } finally {
    undoing.value = ''
  }
}
const TONE: Record<NhacFeedback['tone'], string> = { ok: 'text-green', wait: 'text-amber', neutral: 'text-steel' }
</script>

<template>
  <UiPanel id="can-xu-ly" flush :title="count ? `Cần bạn xử lý · ${count} mục` : 'Cần bạn xử lý'">
    <template v-if="summary || banTin?.syncedAt" #actions>
      <UiButton v-if="summary" icon="sparkles" variant="quiet" size="sm" :aria-expanded="showSummary" aria-controls="ban-tin-tom-tat" @click="showSummary = !showSummary">{{ showSummary ? 'Ẩn tóm tắt' : 'Tóm tắt của trợ lý' }}</UiButton>
      <span v-if="banTin?.syncedAt" class="text-micro text-fog">Dữ liệu lúc {{ clock(banTin.syncedAt) }}</span>
    </template>

    <div v-if="summary && showSummary" id="ban-tin-tom-tat" class="flex flex-col gap-1 border-b border-ash bg-paper-soft px-4.5 py-3">
      <DauAi nhan="AI tóm tắt" />
      <p>{{ summary }}</p>
      <small class="text-micro text-fog">Mọi con số đã được đối chiếu với danh sách bên dưới.</small>
    </div>
    <UiAlert v-if="failed" id="can-xu-ly-loi" tone="error" class="m-4.5">
      <p>Chưa đọc được hết việc cần xử lý: {{ failed }}</p>
      <template #action><UiButton size="sm" @click="reload">Thử lại</UiButton></template>
    </UiAlert>
    <UiAlert v-if="banTin?.syncError" tone="wait" class="m-4.5">Dữ liệu tổ chức chưa cập nhật được, danh sách này có thể đã cũ.</UiAlert>

    <ul v-if="rows.length" class="divide-y divide-ash">
      <li v-for="r in shown" :id="`the-${r.key}`" :key="r.key">
        <div class="flex items-center gap-3 px-4.5 py-2">
          <button :id="`the-${r.key}-mo`" type="button" class="group flex min-h-10 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-button py-2 text-left" :aria-expanded="openKey === r.key" :aria-controls="`the-${r.key}-chi-tiet`" @click="toggle(r.key)">
            <UiIcon name="chevron-right" class="mt-0.75 text-fog transition-transform" :class="openKey === r.key && 'rotate-90'" />
            <span class="mt-2 size-2 shrink-0 rounded-pill" :class="r.gap ? 'bg-red' : 'bg-amber'" :title="r.gap ? 'Cần xử lý sớm' : 'Cần lưu ý'"></span>
            <span class="min-w-0 flex-1 font-semibold text-charcoal wrap-anywhere group-hover:text-blue">
              <span class="sr-only">{{ r.gap ? 'Cần xử lý sớm: ' : 'Cần lưu ý: ' }}</span>{{ r.items[0]!.ketLuan }}<template v-for="c in r.items.slice(1)" :key="c.key"><span :id="`the-${c.key}`" class="mt-0.5 block text-small font-normal text-steel">{{ c.ketLuan }}</span></template>
            </span>
          </button>
          <template v-if="openKey !== r.key">
            <span v-if="r.items.some((c) => done[c.key])" class="flex shrink-0 items-center gap-1 text-small text-green"><UiIcon name="check" />Đã làm</span>
            <UiButton v-else-if="lead(r)" size="sm" class="max-sm:hidden" :variant="r.key === first ? 'primary' : 'secondary'"
              @click="press(r, lead(r)!, buttonsOf(lead(r)!)[0]!)">{{ buttonsOf(lead(r)!)[0]!.nhan }}<span class="sr-only">: {{ r.items[0]!.ketLuan }}</span></UiButton>
          </template>
        </div>
        <div v-if="openKey === r.key" :id="`the-${r.key}-chi-tiet`" class="flex flex-col gap-4 pr-4.5 pb-4 pl-17">
          <div v-for="c in r.items" :key="c.key" class="flex flex-col gap-3">
            <p class="max-w-prose text-steel wrap-anywhere">{{ c.chiTiet }}</p>
            <div v-if="done[c.key]" :id="`the-${c.key}-phan-hoi`" role="status" class="text-small font-semibold wrap-anywhere" :class="TONE[done[c.key]!.tone]">
              <p><UiIcon v-if="done[c.key]!.tone === 'ok'" name="check" class="mr-1 inline size-4" />{{ done[c.key]!.text }}</p>
              <p v-if="done[c.key]!.detail" class="font-normal text-steel">{{ done[c.key]!.detail }}</p>
            </div>
            <div v-if="buttonsOf(c).length" class="flex flex-wrap gap-2">
              <UiButton v-for="n in buttonsOf(c)" :id="`the-${c.key}-${n.ma}`" :key="n.ma" size="sm" :variant="isMain(r, c, n) ? 'primary' : 'secondary'" @click="press(r, c, n)">{{ n.ma === 'giao-tam' && done[c.key]?.changed ? 'Đổi người' : n.nhan }}</UiButton>
            </div>
          </div>
        </div>
      </li>
      <li v-if="count > SHOWN" class="px-4.5 py-2"><UiButton id="can-xu-ly-them" variant="quiet" :aria-expanded="all" @click="all = !all">{{ all ? 'Thu gọn' : `Xem thêm ${count - SHOWN} mục` }}</UiButton></li>
    </ul>
    <div v-else-if="loading" role="status" aria-label="Đang tải việc cần xử lý" class="flex flex-col gap-3 p-4.5"><div v-for="n in 3" :key="n" class="h-6 rounded-input bg-paper"></div></div>
    <p v-else-if="!failed" id="can-xu-ly-het" class="flex items-center gap-2 px-4.5 py-4 text-steel"><UiIcon name="circle-check" class="text-green" />Hôm nay không có việc nào cần bạn.</p>

    <div v-if="banTin?.daXuLy?.length" class="border-t border-ash px-4.5 py-1">
      <UiDisclosure v-model:open="showChecked" :summary="`Đã xử lý hôm nay (${banTin.daXuLy.length})`">
        <UiAlert v-if="undoError" tone="error" class="mb-2">{{ undoError }}</UiAlert>
        <ul class="flex flex-col gap-2 pl-6">
          <li v-for="c in banTin.daXuLy" :key="c.key" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div class="min-w-0 flex-1 basis-60">
              <p class="wrap-anywhere">{{ c.ketLuan }}</p>
              <p class="text-small text-fog wrap-anywhere">{{ c.nguoi }} đã kiểm tra lúc {{ clock(c.luc) }}: {{ c.lyDo }}</p>
            </div>
            <UiButton v-if="c.cuaToi" :id="`hoan-tac-${c.key}`" size="sm" :loading="undoing === c.key" @click="undo(c.key)">Hoàn tác<span class="sr-only">: {{ c.ketLuan }}</span></UiButton>
          </li>
        </ul>
      </UiDisclosure>
    </div>

    <UiDialog :open="!!dialog" :title="dialog ? TEXT[dialog.kind].title : 'Cần bạn xử lý'" :description="dialog ? TEXT[dialog.kind].describe : undefined"
      :confirm-label="dialog ? TEXT[dialog.kind].confirm : undefined" :confirm-disabled="!canConfirm" :busy="working" @close="close" @confirm="confirm">
      <template v-if="dialog">
        <p class="font-semibold wrap-anywhere">{{ dialog.card.ketLuan }}</p>
        <p v-if="dialog.loading" role="status" class="text-fog">Đang tải…</p>
        <template v-else-if="dialog.kind === 'nhac' && !dialogError">
          <p v-if="dialog.nguoiNhan.length" id="nhac-ai" class="wrap-anywhere"><strong>{{ peopleText(dialog.nguoiNhan) }}</strong> {{ reminderWhere(dialog.kenh) }}</p>
          <p v-else-if="!dialog.daNhac.length">Không còn ai khác để nhắc.</p>
          <p v-if="dialog.daNhac.length" class="text-steel wrap-anywhere">Hôm nay {{ peopleText(dialog.daNhac) }} đã được nhắc rồi.</p>
        </template>
        <template v-else-if="dialog.kind === 'giao-tam' && dialog.viec.length">
          <p v-if="dialog.da.length" id="giao-tam-da" role="status" tabindex="-1" class="text-small font-semibold text-green wrap-anywhere focus:outline-none">{{ dialog.da.at(-1) }}</p>
          <div v-if="dialog.da.length || dialog.hang.length" id="giao-tam-dang" class="text-small wrap-anywhere">
            <p class="text-steel">Giao từng {{ t('hoSo') }}, {{ dialog.hang.length ? `còn ${dialog.hang.length} ${t('hoSo')} sau ${t('hoSo')} này` : `đây là ${t('hoSo')} cuối` }}:</p>
            <template v-for="v in dialog.viec.filter((x) => x.id === (dialog as HandOver).chon[0])" :key="v.id"><p class="font-semibold">{{ v.tieuDe }}</p><p v-if="holding(v)" class="text-steel">{{ holding(v) }}</p></template>
          </div>
          <fieldset v-else class="flex flex-col gap-1.5">
            <legend class="mb-1 text-small font-semibold">{{ T('hoSo') }}</legend>
            <label v-for="v in dialog.viec" :key="v.id" class="flex items-start gap-2 text-small">
              <input :id="`giao-tam-viec-${v.id}`" type="checkbox" :checked="dialog.chon.includes(v.id)" class="mt-0.5" @change="pick(dialog, v.id, ($event.target as HTMLInputElement).checked)" />
              <span class="min-w-0 wrap-anywhere">{{ v.tieuDe }} · chờ {{ v.soNgay }} ngày<span v-if="holding(v)" class="block text-steel">{{ holding(v) }}</span><span v-if="v.daGiao" class="block text-charcoal">Đã giao cho <b class="font-semibold">{{ v.daGiao.ten }}</b><template v-if="v.daGiao.luc"> lúc {{ shortDateTime(v.daGiao.luc) }}</template></span></span>
            </label>
          </fieldset>
          <fieldset class="flex flex-col gap-1.5">
            <legend class="mb-1 text-small font-semibold">{{ handedOver ? 'Đổi người, giao cho' : 'Giao cho' }}</legend>
            <p v-if="handedOver" class="text-small text-steel">Người đang được giao sẽ không còn thấy {{ t('hoSo') }} bạn chuyển đi.</p>
            <p v-if="!dialog.chon.length" class="text-small text-steel">Chọn {{ t('hoSo') }} trước.</p>
            <template v-else>
              <div v-if="!offered.length" id="giao-tam-khong-ai" class="flex flex-col items-start gap-2 text-small">
                <p>{{ dialog.chon.length > 1 ? `Không có một người nào nhận được cả ${dialog.chon.length} ${t('hoSo')} đã chọn.` : `Không có ai nhận được ${t('hoSo')} này.` }}</p>
                <UiButton v-if="dialog.chon.length > 1" id="giao-tam-tung-ho-so" size="sm" @click="choose(dialog, dialog.chon.slice(0, 1), dialog.chon.slice(1))">Giao từng {{ t('hoSo') }}</UiButton>
              </div>
              <template v-for="g in offered" :key="g.nhan">
                <p class="mt-1 text-micro font-semibold text-steel">{{ g.nhan }}</p>
                <label v-for="p in g.people" :key="p.username" class="flex items-start gap-2 text-small">
                  <input :id="`giao-tam-nguoi-${p.username}`" type="radio" name="giao-tam-nguoi" :checked="dialog.nguoi === p.username" class="mt-0.5" @change="dialog.nguoi = p.username" />
                  <span class="min-w-0 wrap-anywhere"><span class="font-semibold">{{ nameOf(p) }}</span> · {{ p.ly }}</span>
                </label>
              </template>
              <UiDisclosure v-if="leftOut(dialog, dialog.chon)" id="giao-tam-vang" summary="Vì sao không thấy một người?" class="mt-1 text-small"><p class="text-steel wrap-anywhere">{{ leftOut(dialog, dialog.chon) }}</p></UiDisclosure>
            </template>
          </fieldset>
        </template>
        <UiField v-if="dialog.kind !== 'nhac' && !dialog.loading" id="ban-tin-ly-do" label="Lý do" hint="Ít nhất 3 ký tự. Lý do được lưu lại." required>
          <textarea id="ban-tin-ly-do" :value="dialog.lyDo" :class="textarea" rows="2" maxlength="500"
            :placeholder="dialog.kind === 'giao-tam' ? 'Ví dụ: Trưởng phòng nghỉ phép đến thứ Sáu' : 'Ví dụ: Đã gọi xác minh, là người thân đã khai báo'" @input="dialog.lyDo = ($event.target as HTMLTextAreaElement).value"></textarea>
        </UiField>
        <UiAlert v-if="dialogError" tone="error">{{ dialogError }}</UiAlert>
      </template>
    </UiDialog>
  </UiPanel>
</template>
