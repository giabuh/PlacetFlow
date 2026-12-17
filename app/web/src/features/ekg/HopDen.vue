<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hộp đen quyết định (spec 3, C5): the list of sealed decisions (`seq` empty) and one record (`seq` = its ledger line).
     The record shows what the decider saw (level, budget, factors, graph version) and the check against the ledger. -->
<script setup lang="ts">
import { ref, inject, watch, onBeforeUnmount } from 'vue'
import type { HopDenDetailResponse, HopDenListItem, HopDenListResponse, HopDenTheoGoiYResponse, ImpactBudget, ImpactFactor } from '../../../../server/ekg/types.ts'
import type { GoiYResult } from '../../../../server/tro-ly/types.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD, NAVIGATE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { IMPACT_LABEL, toneOf } from '../../ui/status.ts'
import { dateTime, money } from '../../core/format.ts'
import { T, t } from '../../core/terms.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { groupFactors, budgetBar } from './impact.ts'
import CanCu from './CanCu.vue'
import { decisionLabel, checkLines, checkOk, anchor, deciderNote, passkeyAt, deviceLines, troLyNote } from './hop-den.ts'
import { theoGoiY } from '../tro-ly/theo-goi-y.ts'
import GoiYTroLy from '../tro-ly/GoiYTroLy.vue'

type HopDenBody = Record<string, unknown> & {
  impact?: {
    level?: string | null
    budget?: ImpactBudget | null
    factors?: ImpactFactor[]
    goiY?: GoiYResult | null
  } | null
  loi?: string | null
  xacThuc?: unknown
  thietBi?: unknown
  troLy?: { kenh?: string } | null
  graph?: { version: number; syncedAt?: string | null; syncError?: boolean } | null
}
type HopDenRecord = Omit<HopDenDetailResponse, 'body'> & { body: HopDenBody }

const props = defineProps({ seq: String, busy: String, username: String })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!

const items = ref<HopDenListItem[]>([])
const next = ref<number | null>(null)
const listed = ref(false)
const record = ref<HopDenRecord | null>(null)
const listError = ref('')
// How often the reviewers followed the assistant, over the records this person may read; nothing shown when it fails.
const followed = ref<HopDenTheoGoiYResponse | null>(null)
let alive = true
onBeforeUnmount(() => { alive = false })

const columns = [
  { key: 'title', label: 'Nội dung', primary: true },
  { key: 'process', label: T('quyTrinh') },
  { key: 'decision', label: 'Quyết định' },
  { key: 'by', label: 'Người quyết định' },
  { key: 'at', label: 'Lúc' },
  { key: 'level', label: 'Tác động' },
]
const search: (row: HopDenListItem) => unknown[] = (r) => [r.title, r.process, decisionLabel(r.decision), r.by?.name, r.by?.username].filter(Boolean).join(' ') as unknown as unknown[]
const levelTone = (level: string | null | undefined) => (level ? toneOf('impact', level) : 'neutral')
const levelText = (level: string | null | undefined) => (level ? IMPACT_LABEL[level] : 'Chưa đủ dữ liệu')

// A failure for a page the route has already left is dropped, so its error never shows on another page.
function load(more = false) {
  const seq = props.seq
  if (!more) { if (seq) record.value = null; else listed.value = false }
  listError.value = ''
  run('Đang tải…', async () => {
    try {
      if (seq) {
        const found = await api<HopDenRecord>(`/hop-den/${encodeURIComponent(seq)}`)
        if (props.seq === seq) record.value = found
      } else {
        const page = await api<HopDenListResponse>(`/hop-den${more && next.value ? `?cursor=${encodeURIComponent(next.value)}` : ''}`)
        if (props.seq) return
        if (!more) api<HopDenTheoGoiYResponse>('/hop-den/theo-goi-y').then((r) => { followed.value = r }, () => { followed.value = null })
        items.value = more ? [...items.value, ...page.items] : page.items
        next.value = page.next
        listed.value = true
      }
    } catch (e) {
      if (!alive || props.seq !== seq) return
      // The list shows its failure inline, once; a record's failure goes to the shared banner.
      if (seq) throw e
      listError.value = (e as Error).message || 'Chưa tải được danh sách.'
    }
  })
}
const recordDesc = (r: HopDenRecord) => {
  const decided = r.decidedAt || r.at
  const base = `${r.process} · ${decisionLabel(r.decision)} bởi ${r.by?.name || r.by?.username} lúc ${dateTime(decided)}`
  const lag = r.decidedAt && r.at ? Math.abs(Date.parse(r.at) - Date.parse(r.decidedAt)) : 0
  return lag >= 60_000 ? `${base} · niêm phong lúc ${dateTime(r.at)}` : base
}
watch(() => props.seq, () => load(), { immediate: true })
watch(inject(RELOAD)!, () => load())
</script>

<template>
  <div class="flex flex-col gap-4 print:gap-2">
    <UiPanel v-if="!seq" flush title="Hộp đen quyết định">
      <UiAlert v-if="listError" tone="error" class="m-4.5">{{ listError }}</UiAlert>
      <p v-if="followed?.coGoiY" class="border-b border-ash px-4.5 py-3 text-body">
        {{ T('nguoiDuyet') }} theo gợi ý của trợ lý <span class="font-semibold tabular-nums">{{ followed.theo }}/{{ followed.coGoiY }}</span> lần
      </p>
      <UiTable :columns="columns" :rows="items" row-key="seq" :search="search" search-label="Tìm theo nội dung, người quyết định…" :empty="listError ? 'Không tải được danh sách.' : listed ? 'Chưa có quyết định nào được niêm phong.' : 'Đang tải…'">
        <template #cell-title="{ row }"><a class="font-medium text-blue-deep underline wrap-anywhere" :href="routeOf('hopDenChiTiet', { seq: row.seq })">{{ row.title || row.process }}</a></template>
        <template #cell-decision="{ row }">{{ decisionLabel(row.decision) }}</template>
        <template #cell-by="{ row }">{{ row.by?.name || row.by?.username }}</template>
        <template #cell-at="{ row }">{{ dateTime(row.at) }}</template>
        <template #cell-level="{ row }"><UiBadge :tone="levelTone(row.level)">{{ levelText(row.level) }}</UiBadge></template>
      </UiTable>
      <div v-if="next" class="flex justify-center border-t border-ash px-4.5 py-3"><UiButton :disabled="!!busy" @click="load(true)">Xem thêm</UiButton></div>
    </UiPanel>

    <template v-else-if="record">
      <UiPanel :title="record.title || record.process" :description="recordDesc(record)">
        <template v-if="record.body?.impact" #actions><UiBadge :tone="levelTone(record.body.impact.level)">{{ levelText(record.body.impact.level) }}</UiBadge></template>
        <UiAlert v-if="record.body?.loi" tone="wait">{{ record.body.loi }}</UiAlert>
        <p v-if="troLyNote(record.body)" class="mb-3 text-small font-semibold text-violet">{{ troLyNote(record.body) }}</p>
        <div v-if="record.body?.impact?.goiY" class="mb-4 flex flex-col gap-2">
          <GoiYTroLy :goi-y="record.body.impact.goiY" />
          <p v-if="theoGoiY(record.body.impact.goiY.muc, record.decision) !== null" class="text-small font-semibold"
            :class="theoGoiY(record.body.impact.goiY.muc, record.decision) ? 'text-green' : 'text-amber'">
            {{ theoGoiY(record.body.impact.goiY.muc, record.decision) ? `${T('nguoiDuyet')} theo gợi ý` : `${T('nguoiDuyet')} không theo gợi ý` }}
          </p>
        </div>
        <div v-if="record.body?.impact" class="flex flex-col gap-4 print:gap-1.5 print:text-micro">
          <div v-if="record.body.impact.budget" class="relative flex h-3 overflow-hidden rounded-full bg-paper" role="img" aria-label="Ngân sách lúc quyết định">
            <span class="bg-steel" :style="{ width: `${budgetBar(record.body.impact.budget).approved}%` }"></span>
            <span class="bg-silver" :style="{ width: `${budgetBar(record.body.impact.budget).pending}%` }"></span>
            <span :class="budgetBar(record.body.impact.budget).over ? 'bg-red' : 'bg-blue'" :style="{ width: `${budgetBar(record.body.impact.budget).amount}%` }"></span>
            <span v-if="budgetBar(record.body.impact.budget).over" class="absolute inset-y-0 w-0.5 bg-charcoal" :style="{ left: `${budgetBar(record.body.impact.budget).limitAt}%` }"></span>
          </div>
          <p v-if="record.body.impact.budget" class="text-body">
            Ngân sách lúc đó: đã duyệt {{ money(record.body.impact.budget.approved) }} · đang chờ {{ money(record.body.impact.budget.pending) }}
            · khoản này {{ money(record.body.impact.budget.amount) }} / hạn mức {{ money(record.body.impact.budget.limit) }}
          </p>
          <p v-if="record.body.impact.factors?.length && deciderNote(record.by, username)" class="text-small text-fog">{{ deciderNote(record.by, username) }}</p>
          <section v-for="g in groupFactors(record.body.impact.factors ?? [])" :key="g.dimension" :aria-labelledby="`h-hd-${g.dimension}`">
            <h4 :id="`h-hd-${g.dimension}`" class="text-small font-medium">{{ g.title }}</h4>
            <ul class="mt-1.5 flex flex-col gap-2 print:mt-0.5 print:gap-1">
              <li v-for="(f, k) in g.factors" :key="`${f.code}-${k}`" class="flex items-start gap-2 rounded-button border border-ash px-3 py-2 print:px-2 print:py-0.5">
                <UiBadge class="w-36! shrink-0 print:w-28! justify-center whitespace-nowrap" :tone="levelTone(f.level)">{{ levelText(f.level) }}</UiBadge>
                <span class="wrap-anywhere">{{ f.text }}</span>
              </li>
            </ul>
          </section>
        </div>
        <p v-if="passkeyAt(record.body?.xacThuc)" class="mt-4 text-body font-medium text-green">Đã xác nhận bằng passkey lúc {{ dateTime(passkeyAt(record.body.xacThuc)) }}</p>
        <div v-if="record.body?.truyenThong" class="mt-3 grid gap-2 rounded-button border border-ash bg-paper-soft p-3 text-small sm:grid-cols-2">
          <p><span class="text-fog">Phương án duyệt:</span> <strong class="text-charcoal">Phương án {{ (record.body.truyenThong as Record<string, unknown>).phuongAnChon || 'A' }}</strong></p>
          <p><span class="text-fog">Chế độ đăng:</span> <strong class="text-charcoal">{{ (record.body.truyenThong as Record<string, unknown>).cheDo === 'facebook' ? 'Facebook thật' : 'Sandbox' }}</strong></p>
          <p v-if="(record.body.truyenThong as Record<string, unknown>).noiDungSha256" class="sm:col-span-2">
            <span class="text-fog">SHA-256 nội dung:</span> <span class="font-mono text-micro break-all text-charcoal">{{ (record.body.truyenThong as Record<string, unknown>).noiDungSha256 }}</span>
          </p>
          <p v-if="(record.body.truyenThong as Record<string, unknown>).posterSha256" class="sm:col-span-2">
            <span class="text-fog">SHA-256 poster:</span> <span class="font-mono text-micro break-all text-charcoal">{{ (record.body.truyenThong as Record<string, unknown>).posterSha256 }}</span>
          </p>
        </div>
        <ul v-if="deviceLines(record.body?.thietBi).length" class="mt-3 flex flex-col gap-1.5 text-body">
          <li v-for="l in deviceLines(record.body.thietBi)" :key="l.id"><span class="font-mono text-small text-fog">{{ l.id }}</span> · {{ l.text }}</li>
        </ul>
        <p v-if="record.body?.graph" class="mt-4 text-small text-fog print:mt-1.5">
          Đồ thị phiên bản {{ record.body.graph.version }}<template v-if="record.body.graph.syncedAt">, đồng bộ lúc {{ dateTime(record.body.graph.syncedAt) }}</template>.
          <span v-if="record.body.graph.syncError" class="text-amber"> Lần đồng bộ gần nhất bị lỗi.</span>
        </p>
      </UiPanel>

      <CanCu :record="record" />

      <UiPanel title="Kiểm tra với sổ ghi">
        <UiAlert v-if="!checkOk(record.check)" tone="error">{{ T('hoSo') }} này không khớp sổ ghi</UiAlert>
        <ul class="mt-3 flex flex-col gap-2 print:mt-1.5 print:gap-1">
          <li v-for="l in checkLines(record.check)" :key="l.text" class="flex items-center gap-2">
            <UiBadge :tone="l.ok ? 'good' : 'bad'">{{ l.ok ? 'Đạt' : 'Không đạt' }}</UiBadge><span>{{ l.text }}</span>
          </li>
        </ul>
        <p class="mt-3 text-small text-fog print:mt-1.5">Mã ghi nhớ: <span class="font-mono break-all">{{ anchor(record.check) }}</span></p>
        <template #footer><UiButton class="print:hidden" :disabled="!!busy" @click="navigate('hopDen')">Quay lại</UiButton></template>
      </UiPanel>
    </template>

    <UiPanel v-else><p class="text-fog">{{ busy ? 'Đang tải…' : `Không mở được ${t('hoSo')} quyết định này.` }}</p>
      <template #footer><UiButton :disabled="!!busy" @click="navigate('hopDen')">Quay lại</UiButton></template>
    </UiPanel>
  </div>
</template>
