<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Dữ liệu của phòng tôi" (Liên thông mức 1): the files a unit's head or the person they named answers for, as
     GET /api/lien-thong/cua-toi gives them. Each card says whether reviewers use it, how old it is, the last uploads, who
     uploads; the head registers it here with the form the administrator uses, the AI proposing the columns' meaning. -->
<script setup lang="ts">
import { ref, computed, inject, onMounted, nextTick } from 'vue'
import type { LienThongCuaToiResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { RUN, ROUTE } from '../../core/run.ts'
import { date, number } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { t, T } from '../../core/terms.ts'
import { stateOf, age, changeText } from './tep.ts'
import ThaTep from './ThaTep.vue'
import DangKyNguon from './DangKyNguon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiSelect from '../../ui/UiSelect.vue'

type MineSource = LienThongCuaToiResponse['nguon'][number]

defineProps({ busy: String })
const emit = defineEmits(['loaded'])
const run = inject(RUN)!
const route = inject(ROUTE, null)

const mine = ref<LienThongCuaToiResponse | null>(null)
const error = ref('')
const upload = ref<{ nguon: MineSource | null } | null>(null) // { nguon } or { nguon: null } for a new source
const registering = ref<MineSource | null>(null)

const load = () => run('Đang tải…', async () => {
  error.value = ''
  try {
    mine.value = await api<LienThongCuaToiResponse>('/lien-thong/cua-toi')
    emit('loaded', mine.value)
  } catch (e) {
    error.value = (e as Error).message || 'Chưa tải được dữ liệu của phòng.'
  }
})

// A bulletin card opens here with ?muc=cua-toi&nguon=<slug>: scroll to that source and offer its new version.
onMounted(async () => {
  await load()
  const q = route?.value.query
  if (q?.muc !== 'cua-toi') return
  await nextTick()
  document.getElementById(q.nguon ? `nguon-${q.nguon}` : 'du-lieu-phong')?.scrollIntoView({ block: 'start' })
  const n = mine.value?.nguon.find((x) => x.slug === q.nguon)
  if (n && n.dangKy !== 'chua-dang-ky') upload.value = { nguon: n }
})

const staffOf = (unit: string) => (mine.value?.nhanSu ?? []).filter((s) => s.donVi === unit).map((s) => ({ value: s.ma, label: s.ten }))
const ownerOptions = (n: MineSource) => [{ value: '', label: 'Chỉ trưởng phòng', disabled: true }, ...staffOf(n.donVi)]
const setOwner = (n: MineSource, username: string) => run('Đang lưu…', async () => {
  try {
    await api(`/lien-thong/tep/${encodeURIComponent(n.slug)}/phu-trach`, { method: 'PUT', body: { username } })
  } catch (e) {
    toast({ title: (e as Error).message, tone: 'bad' })
    return
  }
  toast({ title: `Đã giao ${staffOf(n.donVi).find((s) => s.value === username)?.label ?? username} phụ trách ${n.ten}` })
  await load()
})

const template = (n: MineSource) => run('Đang tải tệp mẫu…', async () => {
  const blob = await api<Blob>(`/lien-thong/tep/${encodeURIComponent(n.slug)}/mau`, { raw: true })
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${n.ten}.csv` })
  a.click()
  URL.revokeObjectURL(a.href)
})

// The registration form of the administrator, given only this source, the units this person heads and the meanings.
const registry = computed(() => registering.value! && {
  sources: [], links: [], concepts: mine.value!.concepts,
  candidates: [{ view: registering.value!.view, nhan: registering.value!.ten, phong_ban: registering.value!.phongBan, ca_nhan: false, columns: registering.value!.columns }],
  units: mine.value!.donVi.map((u) => ({ ...u, coTruong: true })),
})
const done = async () => { upload.value = null; registering.value = null; await load() }
const heads = computed(() => (mine.value?.donVi ?? []).length > 0)
</script>

<template>
  <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  <UiPanel v-else-if="mine && (mine.nguon.length || heads)" id="du-lieu-phong" title="Dữ liệu của phòng tôi"
    :description="`Dữ liệu ${t('phongBan')} bạn đưa vào. ${T('donVi')} vẫn là chủ dữ liệu; ${t('nguoiDuyet')} chỉ đọc khi đã đăng ký.`">
    <template v-if="heads" #actions>
      <UiButton variant="primary" :disabled="!!busy || !!upload" @click="upload = { nguon: null }">Tải tệp lên</UiButton>
    </template>
    <div class="flex flex-col gap-4">
      <ThaTep v-if="upload" :nguon="upload.nguon" :don-vi="mine.donVi" :busy="busy" @xong="done" @huy="upload = null" />
      <DangKyNguon v-if="registering" only-form :registry="registry" :start="{ view: registering.view, don_vi: registering.donVi }" :busy="busy"
        @changed="done" @huy="registering = null" />

      <p v-if="!mine.nguon.length" class="text-body text-steel">
        Chưa có dữ liệu nào. Bấm "Tải tệp lên" và thả tệp CSV xuất từ Excel; PlacetFlow vẫn chạy đủ khi chưa có nguồn nào.
      </p>
      <ul class="grid gap-3 lg:grid-cols-2">
        <li v-for="n in mine.nguon" :id="`nguon-${n.slug}`" :key="n.slug" class="flex scroll-mt-4 flex-col gap-3 rounded-card border border-card-border bg-canvas p-4 shadow-subtle">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="min-w-0">
              <p class="font-semibold text-ink wrap-anywhere">{{ n.ten }}</p>
              <p class="text-small text-steel">{{ n.phongBan }} · {{ number(n.soDong ?? 0, 0) }} dòng</p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <UiBadge tone="current">Tải tệp</UiBadge>
              <UiBadge :tone="stateOf(n.dangKy).tone">{{ stateOf(n.dangKy).label }}</UiBadge>
            </div>
          </div>

          <p class="text-small" :class="age(n.docLuc).stale ? 'font-semibold text-red' : 'text-steel'">
            Tính đến ngày {{ date(n.docLuc) }}<template v-if="age(n.docLuc).stale">, đã {{ age(n.docLuc).days }} ngày chưa cập nhật</template>
          </p>

          <ol v-if="n.banGanDay.length" class="flex items-start overflow-x-auto pb-1" aria-label="Các lần tải gần nhất">
            <li v-for="(b, i) in [...n.banGanDay].reverse()" :key="b.so" class="flex min-w-24 flex-1 flex-col items-center gap-1 text-center">
              <span class="flex w-full items-center" aria-hidden="true">
                <span class="h-0.5 flex-1" :class="i ? 'bg-smoke' : 'bg-transparent'" />
                <span class="size-3 rounded-pill border-2" :class="i === n.banGanDay.length - 1 ? 'border-blue bg-blue' : 'border-smoke bg-canvas'" />
                <span class="h-0.5 flex-1" :class="i < n.banGanDay.length - 1 ? 'bg-smoke' : 'bg-transparent'" />
              </span>
              <span class="text-micro font-semibold">Bản {{ b.so }} · {{ date(b.tai_luc) }}</span>
              <span class="text-micro text-steel">{{ b.tai_boi }}</span>
              <span class="text-micro text-fog">{{ changeText(b) }}</span>
            </li>
          </ol>

          <div class="flex flex-wrap items-center gap-2 text-small">
            <span class="text-steel">Người tải bản mới:</span>
            <UiSelect v-if="n.laTruong" class="min-w-48" :model-value="n.phuTrach ?? ''" :options="ownerOptions(n)" :disabled="!!busy"
              :aria-label="`Người phụ trách ${n.ten}`" @update:model-value="(v) => setOwner(n, v)" />
            <span v-else class="font-medium">bạn</span>
          </div>

          <div class="flex flex-wrap gap-2 border-t border-ash pt-3">
            <UiButton v-if="n.laTruong && n.dangKy === 'chua-dang-ky'" variant="primary" :disabled="!!busy || !!registering" @click="registering = n">Đăng ký</UiButton>
            <UiButton :variant="n.dangKy === 'chua-dang-ky' && n.laTruong ? 'secondary' : 'primary'" :disabled="!!busy || !!upload" @click="upload = { nguon: n }">Tải bản mới</UiButton>
            <UiButton variant="link" :disabled="!!busy" @click="template(n)">Tải tệp mẫu</UiButton>
          </div>
        </li>
      </ul>
    </div>
  </UiPanel>
</template>
