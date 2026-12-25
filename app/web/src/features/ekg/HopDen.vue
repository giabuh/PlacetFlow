<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Nhật ký quyết định: the list of sealed decisions (`seq` empty), narrowed on the server, and one record (`seq` = its ledger line). The
     record says first what was decided, by whom and when, and whether it is still as it was; then what the decider saw, or that it was
     not on their screen, and the regulation. Printed, the record is the one-page "Tờ căn cứ quyết định". The list keeps its filters and
     rows while a record is open. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { HienThi, HopDenDetailResponse, HopDenListItem, HopDenListResponse, HopDenNguoiResponse, HopDenTheoGoiYResponse, ImpactBudget, ImpactFactor } from '../../../../server/ekg/types.ts'
import type { GoiYResult } from '../../../../server/tro-ly/types.ts'
import { api } from '../../core/api.ts'
import { RELOAD } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { IMPACT_LABEL, toneOf } from '../../ui/status.ts'
import { dateTime, money } from '../../core/format.ts'
import { T, t } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import { dateError } from '../../ui/date.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { groupFactors, budgetBar } from './impact.ts'
import CanCu from './CanCu.vue'
import KiemTra from './KiemTra.vue'
import { DECISIONS, decisionLabel, decisionTone, checkOk, deciderNote, followText, recordFacts, passkeyAt, deviceLines, troLyNote, hienThiText, HIEN_THI_LIST } from './hop-den.ts'
import { theoGoiY } from '../tro-ly/theo-goi-y.ts'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'

type HopDenImpact = {
  level?: string | null
  budget?: ImpactBudget | null
  factors?: ImpactFactor[]
  goiY?: GoiYResult | null
} | null
type HopDenBody = Record<string, unknown> & {
  request?: { amount?: number | null }
  yKien?: string // absent: sealed before it was kept
  ngoaiLe?: string
  quyTac?: { dat: boolean; lyDo: string[] }
  impact?: HopDenImpact
  hienThi?: HienThi
  tinhToan?: HopDenImpact
  loi?: string | null
  xacThuc?: unknown
  thietBi?: unknown
  troLy?: { kenh?: string } | null
  graph?: { version: number; syncedAt?: string | null; syncError?: boolean } | null
}
type HopDenRecord = Omit<HopDenDetailResponse, 'body'> & { body: HopDenBody }

const props = defineProps({ seq: String, busy: String, username: String })
let alive = true
onBeforeUnmount(() => { alive = false; clearTimeout(typing) })

// The list. A press or a word asks the server again; only the latest answer counts.
const items = ref<HopDenListItem[]>([])
const next = ref<number | null>(null)
const listed = ref(false)
const loading = ref(false)
const listError = ref('')
const NONE = { q: '', 'quyet-dinh': '', nguoi: '', tu: '', den: '' }
const filters = reactive({ ...NONE })
const more = ref(false) // the other filters are open on a phone
const narrowed = computed(() => Object.entries(filters).filter(([k, v]) => k !== 'q' && v.trim()).length)
const filtered = computed(() => Object.values(filters).some((v) => v.trim()))
// How often the reviewers followed the suggestion, over the records this person may read; nothing shown when it fails.
const followed = ref<HopDenTheoGoiYResponse | null>(null)
// A share of a handful says nothing about how people decide.
const followShown = computed(() => (followed.value?.coGoiY ?? 0) >= 10)
const people = ref<HopDenNguoiResponse['nguoi']>([])
// A box that holds no date says so itself; the list is asked without it.
const day = (key: 'tu' | 'den') => (dateError(filters[key]) ? '' : filters[key])
let asked = 0
async function list(more = false) {
  const mine = ++asked
  loading.value = true
  listError.value = ''
  const query = new URLSearchParams(Object.entries({ ...filters, tu: day('tu'), den: day('den'), ...(more && next.value ? { cursor: String(next.value) } : {}) }).filter(([, v]) => v.trim()))
  try {
    const page = await api<HopDenListResponse>(`/hop-den${query.size ? `?${query}` : ''}`)
    if (mine !== asked) return
    items.value = more ? [...items.value, ...page.items] : page.items
    next.value = page.next
    listed.value = true
  } catch (e) {
    if (mine === asked) listError.value = (e as Error).message || 'Lỗi không rõ'
  } finally {
    if (mine === asked) loading.value = false
  }
}
let failedMore = false
const askMore = (more: boolean) => { failedMore = more; return list(more) }
function openList() {
  askMore(false)
  api<HopDenTheoGoiYResponse>('/hop-den/theo-goi-y').then((r) => { followed.value = r }, () => { followed.value = null })
  api<HopDenNguoiResponse>('/hop-den/nguoi').then((r) => { people.value = r.nguoi }, () => {})
}
let typing: ReturnType<typeof setTimeout> | undefined
function onType(text: string) {
  filters.q = text
  clearTimeout(typing)
  typing = setTimeout(() => askMore(false), 300)
}
function set(key: keyof typeof NONE, value: string) {
  filters[key] = value
  clearTimeout(typing)
  askMore(false)
}
function clear() {
  Object.assign(filters, NONE)
  clearTimeout(typing)
  askMore(false)
}
const DECISION_OPTIONS = [{ value: '', label: 'Mọi quyết định' }, ...DECISIONS.map((d) => ({ value: d, label: decisionLabel(d) }))]
const peopleOptions = computed(() => [{ value: '', label: 'Mọi người' }, ...people.value.map((p) => ({ value: p.username, label: p.name }))])
const columns = [
  { key: 'title', label: 'Nội dung', primary: true },
  { key: 'decision', label: 'Quyết định' },
  { key: 'by', label: 'Người quyết định' },
  { key: 'at', label: 'Lúc' },
  { key: 'level', label: 'Mức ảnh hưởng' },
]
const levelTone = (level: string | null | undefined) => (level ? toneOf('impact', level) : 'neutral')
const levelText = (level: string | null | undefined) => (level ? IMPACT_LABEL[level] : 'Chưa đủ dữ liệu')

// One record.
const record = ref<HopDenRecord | null>(null)
const recordError = ref('')
async function read(seq: string) {
  record.value = null
  recordError.value = ''
  try {
    const found = await api<HopDenRecord>(`/hop-den/${encodeURIComponent(seq)}`)
    if (alive && props.seq === seq) record.value = found
  } catch (e) {
    if (alive && props.seq === seq) recordError.value = (e as Error).message || 'Lỗi không rõ'
  }
}
// What the decider saw, else what the server worked out and the record says nobody is known to have seen.
const figures = computed(() => record.value?.body?.impact ?? record.value?.body?.tinhToan ?? null)
const budget = computed(() => {
  const b = figures.value?.budget
  if (!b) return null
  const bar = budgetBar(b)
  const left = b.limit - b.approved - b.amount
  return { bar, left, parts: [{ name: 'Đã duyệt trước đó', value: b.approved, width: bar.approved, fill: 'bg-steel' }, { name: 'Khoản này', value: b.amount, width: bar.amount, fill: bar.over ? 'bg-red' : 'bg-blue' },
    { name: 'Khoản khác đang chờ', value: b.pending, width: bar.pending, fill: 'bg-silver' }] , limit: b.limit }
})
// Each fact once: the bar tells the share of the budget, and a point listed above is no chip of the suggestion again.
const usage = computed(() => (budget.value ? figures.value?.factors?.find((f) => f.code === 'budget.usage') ?? null : null))
const points = computed(() => (figures.value?.factors ?? []).filter((f) => f !== usage.value))
// What was decided about, and in whose words.
const facts = computed(() => record.value ? recordFacts(record.value.body, record.value.decision) : [])
const suggestion = computed(() => record.value?.body?.impact?.goiY ?? null)
const reasons = computed(() => suggestion.value && { ...suggestion.value, chips: suggestion.value.chips.filter((c) => !figures.value?.factors?.some((f) => f.code === c.ma)) })
const follows = computed(() => (suggestion.value ? theoGoiY(suggestion.value.muc, record.value!.decision) : null))
const devices = computed(() => deviceLines(record.value?.body?.thietBi))
const nothingSeen = computed(() => { const b = record.value?.body; return !figures.value && !suggestion.value && !b?.loi && !(b && hienThiText(b)) && !passkeyAt(b?.xacThuc) && !devices.value.length })
const DECISION_COLOR: Record<string, string> = { good: 'text-green', bad: 'text-red-deep', wait: 'text-amber' }
const print = () => window.print()

const load = () => (props.seq ? read(props.seq) : openList())
watch(() => props.seq, (seq) => { if (seq || !listed.value) load() }, { immediate: true })
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4 print:gap-2">
    <UiPanel v-if="!seq" flush>
      <form role="search" class="grid items-start gap-3 border-b border-ash px-4.5 py-3.5 sm:grid-cols-2 lg:grid-cols-6" @submit.prevent="set('q', filters.q)">
        <div class="flex min-w-0 items-end gap-2 sm:col-span-2">
          <label class="flex min-w-0 flex-1 flex-col gap-1.5 text-small font-semibold">Tìm
            <input id="hop-den-tim" type="search" :class="input" class="font-normal" :placeholder="`Nội dung, ${t('quyTrinh')} hoặc người quyết định`" maxlength="100" :value="filters.q" @input="onType(($event.target as HTMLInputElement).value)" />
          </label>
          <UiButton id="hop-den-loc" class="sm:hidden" icon="filter" :aria-expanded="more" aria-controls="hop-den-dieu-kien" @click="more = !more">Lọc{{ narrowed ? ` (${narrowed})` : '' }}</UiButton>
        </div>
        <div id="hop-den-dieu-kien" class="contents" :class="!more && 'max-sm:hidden'">
          <div class="flex min-w-0 flex-col gap-1.5"><label for="hop-den-quyet-dinh" class="text-small font-semibold">Quyết định</label>
            <UiSelect id="hop-den-quyet-dinh" :model-value="filters['quyet-dinh']" :options="DECISION_OPTIONS" @update:model-value="(v: string) => set('quyet-dinh', v)" /></div>
          <div class="flex min-w-0 flex-col gap-1.5"><label for="hop-den-nguoi" class="text-small font-semibold">Người quyết định</label>
            <UiSelect id="hop-den-nguoi" :model-value="filters.nguoi" :options="peopleOptions" @update:model-value="(v: string) => set('nguoi', v)" /></div>
          <UiField id="hop-den-tu" label="Từ ngày"><UiDate id="hop-den-tu" :max="day('den') || undefined" :model-value="filters.tu" @change="set('tu', $event)" /></UiField>
          <UiField id="hop-den-den" label="Đến ngày"><UiDate id="hop-den-den" :min="day('tu') || undefined" :model-value="filters.den" @change="set('den', $event)" /></UiField>
        </div>
      </form>
      <p v-if="filtered || followShown" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-ash px-4.5 py-2 text-small text-steel">
        <span v-if="followShown">{{ T('nguoiDuyet') }} làm theo gợi ý {{ followed!.theo }} trên {{ followed!.coGoiY }} lần có gợi ý.</span>
        <UiButton v-if="filtered" id="hop-den-bo-loc" variant="quiet" size="sm" @click="clear">Bỏ lọc</UiButton>
      </p>
      <UiAlert v-if="listError" tone="error" class="m-4.5">
        <p>Chưa tải được nhật ký: {{ listError }}</p>
        <template #action><UiButton size="sm" :disabled="loading" @click="askMore(failedMore)">Thử lại</UiButton></template>
      </UiAlert>
      <div v-if="!listed && !listError" role="status" aria-label="Đang tải nhật ký" class="flex flex-col gap-3 p-4.5"><div v-for="n in 5" :key="n" class="h-6 rounded-input bg-paper"></div></div>
      <div v-else-if="listed" :aria-busy="loading" :class="loading && 'opacity-60'">
        <UiTable :columns="columns" :rows="items" row-key="seq" :page-size="items.length || 1">
          <template #empty>
            <UiEmpty v-if="next" icon="search" title="Chưa thấy trong các quyết định gần đây" text="Còn quyết định cũ hơn chưa tìm tới."><template #action><UiButton id="hop-den-tim-tiep" :loading="loading" @click="askMore(true)">Tìm tiếp</UiButton></template></UiEmpty>
            <UiEmpty v-else-if="filtered" icon="search" title="Không có quyết định nào khớp" text="Thử từ khác hoặc bỏ bớt điều kiện lọc." />
            <UiEmpty v-else icon="shield-check" title="Chưa có quyết định nào" :text="`Mỗi lần một ${t('hoSo')} được duyệt, từ chối hoặc trả về để bổ sung, quyết định đó hiện ở đây.`" />
          </template>
          <template #cell-title="{ row }"><a class="font-semibold text-charcoal wrap-anywhere hover:text-blue hover:underline" :href="routeOf('hopDenChiTiet', { seq: row.seq })">{{ row.title || row.process }}</a><span class="block text-small text-fog">{{ [row.title && row.process, row.amount && money(row.amount)].filter(Boolean).join(' · ') }}</span></template>
          <template #cell-decision="{ row }"><UiBadge :tone="decisionTone(row.decision)">{{ decisionLabel(row.decision) }}</UiBadge></template>
          <template #cell-by="{ row }">{{ row.by?.name || row.by?.username }}</template>
          <template #cell-at="{ row }">{{ dateTime(row.at) }}</template>
          <template #cell-level="{ row }"><span class="text-small text-steel">{{ (!row.level && HIEN_THI_LIST[row.hienThi ?? '']) || levelText(row.level) }}<span v-if="row.why" class="block text-micro text-fog">{{ row.why }}</span></span></template>
        </UiTable>
        <div v-if="next && items.length" class="flex justify-center border-t border-ash px-4.5 py-3"><UiButton id="hop-den-them" :loading="loading" @click="askMore(true)">Xem thêm</UiButton></div>
      </div>
    </UiPanel>

    <template v-else-if="record">
      <UiPanel :title="record.title || record.process" :description="[record.title && record.process, record.step && `Bước ${record.step}`].filter(Boolean).join(' · ')">
        <template #actions>
          <UiButton v-if="record.href" id="hop-den-ho-so" class="print:hidden" :href="record.href">Mở {{ t('hoSo') }}</UiButton>
          <UiButton id="hop-den-in" class="print:hidden" icon="printer" @click="print">In tờ căn cứ</UiButton>
        </template>
        <p id="hop-den-quyet-dinh-dong" class="font-display text-heading font-bold wrap-anywhere"><span :class="DECISION_COLOR[decisionTone(record.decision)]">{{ decisionLabel(record.decision) }}</span> · {{ record.by?.name || record.by?.username }} · {{ dateTime(record.decidedAt || record.at) }}</p>
        <dl v-if="facts.length" id="hop-den-ly-do" class="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-4 print:mt-1 print:gap-y-0.5">
          <template v-for="f in facts" :key="f.name"><dt class="text-small text-steel max-sm:-mb-1.5">{{ f.name }}</dt><dd class="min-w-0 max-w-prose font-medium sm:col-span-3 whitespace-pre-line wrap-anywhere">{{ f.text }}</dd></template>
        </dl>
        <p v-if="record.body?.yKien === undefined" class="mt-2 text-small text-steel">Bản ghi này không lưu ý kiến của {{ t('nguoiDuyet') }}.</p>
        <div id="hop-den-con-nguyen" class="mt-3 rounded-input border px-3.5 py-2.5 print:mt-1 print:py-1" :class="checkOk(record.check) ? 'border-green/30 bg-green-tint' : 'border-red/35 bg-red-tint'">
          <p class="flex items-start gap-2 font-semibold" :class="checkOk(record.check) ? 'text-green' : 'text-red-deep'">
            <UiIcon :name="checkOk(record.check) ? 'shield-check' : 'triangle-alert'" class="mt-0.5" />
            <span>{{ checkOk(record.check) ? 'Bản ghi còn nguyên, chưa ai sửa từ lúc quyết định.' : 'Bản ghi này không còn khớp với sổ, có thể đã bị sửa. Đừng dùng làm căn cứ và hãy báo quản trị hệ thống.' }}</span>
          </p>
          <UiDisclosure summary="Cách kiểm tra" class="print:hidden"><KiemTra :record="record" :graph="record.body?.graph" /></UiDisclosure>
          <KiemTra :record="record" :graph="record.body?.graph" class="hidden print:flex" />
        </div>
      </UiPanel>

      <UiPanel title="Người quyết định đã thấy gì">
        <div class="flex flex-col gap-4 print:gap-1.5 print:text-micro">
          <p v-if="nothingSeen" class="text-steel">Bản ghi này không có thêm thông tin nào về bước đó.</p>
          <UiAlert v-if="record.body?.loi" tone="wait">{{ record.body.loi }}</UiAlert>
          <p v-if="hienThiText(record.body)" id="hop-den-hien-thi" class="text-small" :class="record.body.hienThi === 'da-hien' ? 'text-steel' : 'font-semibold text-amber'">{{ hienThiText(record.body) }}</p>
          <div v-if="budget" class="flex flex-col gap-2 print:gap-1">
            <p><UiBadge v-if="usage" :tone="levelTone(usage.level)" class="mr-2">{{ levelText(usage.level) }}</UiBadge>Hạn mức năm {{ money(budget.limit) }}. <strong :class="budget.left < 0 && 'text-red-deep'">{{ budget.left < 0 ? `Khoản này làm vượt ${money(-budget.left)}.` : `Sau khoản này còn ${money(budget.left)}.` }}</strong></p>
            <div class="relative flex h-3 overflow-hidden rounded-pill bg-paper" aria-hidden="true">
              <span v-for="p in budget.parts" :key="p.name" :class="p.fill" :style="{ width: `${p.width}%` }"></span>
              <span v-if="budget.bar.limitAt < 100" class="absolute inset-y-0 w-0.5 bg-charcoal" :style="{ left: `${budget.bar.limitAt}%` }"></span>
            </div>
            <ul class="flex flex-wrap gap-x-5 gap-y-1 text-small text-steel print:text-micro">
              <li v-for="p in budget.parts" :key="p.name" class="flex items-center gap-2"><span class="size-2.5 rounded-pill" :class="p.fill" aria-hidden="true"></span>{{ p.name }}: {{ money(p.value) }}</li>
              <li v-if="budget.bar.limitAt < 100" class="flex items-center gap-2"><span class="h-3 w-0.5 bg-charcoal" aria-hidden="true"></span>Vạch hạn mức</li>
            </ul>
          </div>
          <template v-if="points.length">
            <p v-if="deciderNote(record.by, username)" class="text-small text-fog">{{ deciderNote(record.by, username) }}</p>
            <section v-for="g in groupFactors(points)" :key="g.dimension" :aria-labelledby="`h-hd-${g.dimension}`">
              <h3 :id="`h-hd-${g.dimension}`" class="text-small font-semibold">{{ g.title }}</h3>
              <ul class="mt-1.5 flex flex-col gap-1.5 print:mt-0.5 print:gap-0.5">
                <li v-for="(f, k) in g.factors" :key="`${f.code}-${k}`" class="flex flex-wrap items-start gap-x-2.5 gap-y-1"><UiBadge :tone="levelTone(f.level)">{{ levelText(f.level) }}</UiBadge><span class="min-w-0 flex-1 basis-60 wrap-anywhere">{{ f.text }}</span></li>
              </ul>
            </section>
          </template>
          <section v-if="suggestion" aria-label="Gợi ý lúc đó" class="flex flex-col gap-2 border-t border-ash pt-4 print:pt-1.5">
            <GoiYTroLy :goi-y="reasons" />
            <p v-if="follows !== null" class="text-small font-semibold" :class="follows ? 'text-green' : 'text-amber'">{{ followText(suggestion.muc, record.decision, follows) }}</p>
          </section>
          <p v-if="troLyNote(record.body)" class="text-small text-steel">{{ troLyNote(record.body) }}</p>
          <p v-if="passkeyAt(record.body?.xacThuc)" class="flex items-center gap-2 font-medium text-green"><UiIcon name="check" />Đã xác nhận bằng vân tay hoặc khuôn mặt lúc {{ dateTime(passkeyAt(record.body.xacThuc)) }}</p>
          <ul v-if="devices.length" class="flex flex-col gap-1.5">
            <li v-for="l in devices" :key="l.id" :title="l.id">{{ l.text }}</li>
          </ul>
        </div>
      </UiPanel>

      <CanCu :record="record" />
    </template>

    <UiAlert v-else-if="recordError" tone="error">
      <p>Không mở được quyết định này: {{ recordError }}</p>
      <template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template>
    </UiAlert>
    <div v-else role="status" aria-label="Đang mở quyết định" class="h-40 rounded-card border border-ash bg-canvas"></div>
  </div>
</template>
