<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Dữ liệu của phòng: what waits for this person first, then the files and sources of their unit, then what others are putting right. Values
     that differ and change tickets are one list (viec.ts). ?phieu= and ?xung-dot= land on one of its rows; ?muc=xac-nhan on the first part. -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, reactive, ref, watch } from 'vue'
import type { LienThongCuaToiResponse, LienThongPhieuResponse, PhieuSourceGroup } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import { dateTime, number } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE } from '../../core/run.ts'
import { showTarget } from '../../core/target.ts'
import { t } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import type { BanDoMapData } from './ban-do.ts'
import SuaLech from './SuaLech.vue'
import { age, changeText, readAgo } from './tep.ts'
import { actorOf, differing, foundLine, HISTORY, tail, viecOf, type OpenItem, type Proposal, type Viec } from './viec.ts'

type Mine = LienThongCuaToiResponse['nguon'][number]
const props = withDefaults(defineProps<{ quanTri?: boolean; banDo?: boolean; taoSo?: boolean }>(), { banDo: true })
const emit = defineEmits<{ uploads: [can: boolean] }>()
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE, null)

const mine = ref<LienThongCuaToiResponse | null>(null)
const map = ref<BanDoMapData | null>(null)
const groups = ref<PhieuSourceGroup[] | null>(null)
const failed = ref<string[]>([])
const loading = ref(false)
const proposals = reactive<Record<string, Proposal | null>>({})
let turn = 0
async function load() {
  const at = ++turn
  loading.value = true
  // Each part stands on its own: one that fails says so and leaves the others.
  const why: string[] = []
  const read = <T,>(path: string, name: string) => api<T>(path).catch((e: Error) => { why.push(`Chưa tải được ${name}: ${e.message}`); return null })
  const [m, b, p] = await Promise.all([read<LienThongCuaToiResponse>('/lien-thong/cua-toi', 'các tệp của phòng'),
    props.banDo ? read<BanDoMapData>('/lien-thong/ban-do', 'những chỗ ghi khác nhau') : null, props.banDo ? read<LienThongPhieuResponse>('/lien-thong/phieu', 'các yêu cầu sửa') : null])
  if (at !== turn) return
  if (m) mine.value = m
  if (b) map.value = b
  if (p) groups.value = p.nguon
  failed.value = why
  loading.value = false
  emit('uploads', !!mine.value?.donVi.length)
  // The two values themselves are read only for what this person decides, a screenful of them.
  await Promise.all(viec.value.filter((v) => v.kind === 'xung-dot' && v.viecId && !(v.viecId in proposals)).slice(0, 10)
    .map(async (v) => { proposals[v.viecId!] = await api<Proposal>(`/tasks/${encodeURIComponent(v.viecId!)}/lien-thong`).catch(() => null) }))
}

// A head follows what touches the data of their units; what another unit has to settle there is not theirs to open.
const near = (o: OpenItem) => props.quanTri || !mine.value?.donVi.length || !!o.viecId || mine.value.donVi.some((u) => u.code === o.unit) || sources.value.some((s) => s.view === o.view)
const viec = computed(() => viecOf(((map.value?.open ?? []) as OpenItem[]).filter(near), map.value?.sources ?? [], groups.value ?? []))
const waiting = computed(() => viec.value.filter((v) => v.group === 'ban').map((v) => ({ ...v, differ: v.viecId ? differing(proposals[v.viecId]) : null })))
const ALL = 20
const filter = ref<'cho' | 'xong'>('cho')
const rest = computed(() => viec.value.filter((v) => v.group === filter.value))
const many = ref(false)
watch(filter, () => { many.value = false })
const count = (group: string) => viec.value.filter((v) => v.group === group).length

// The sources of the units this person answers for; who answers for none (leaders, the administrator) sees every one.
const sources = computed(() => {
  const files = new Map((mine.value?.nguon ?? []).map((n) => [n.view, n]))
  const kept = (map.value?.sources ?? []).filter((s) => props.quanTri || !mine.value?.donVi.length || files.has(s.view) || groups.value?.find((g) => g.view === s.view)?.laChu)
  const rows = kept.map((s) => ({ view: s.view, name: s.label, unit: s.department, rows: s.records, file: files.get(s.view), group: groups.value?.find((g) => g.view === s.view), tep: !!s.tep }))
  const shown = new Set(rows.map((r) => r.view))
  return [...[...files.values()].filter((n) => !shown.has(n.view)).map((n) => ({ view: n.view, name: n.ten, unit: n.phongBan, rows: n.soDong ?? 0, file: n as Mine | undefined, group: undefined as PhieuSourceGroup | undefined, tep: true })), ...rows]
})
type Source = (typeof sources.value)[number]
const single = computed(() => new Set(sources.value.map((s) => s.unit)).size <= 1)
const way = (s: Source) => (s.tep ? 'tệp tải lên' : s.group?.muc === 'ghi' ? 'đọc và sửa thẳng trong phần mềm của phòng' : 'đọc từ phần mềm của phòng')
const metaOf = (s: Source) => [!single.value && s.unit, `${number(s.rows, 0)} dòng`, s.file?.docLuc ? `cập nhật ${readAgo(s.file.docLuc)}` : way(s)].filter(Boolean).join(' · ')

const sheet = ref<{ what: 'nguoi' | 'lich-su'; file: Mine } | null>(null)
const seen = (s: Source) => (s.file?.xemDuoc ? routeOf('xemDuLieu', { slug: s.file.slug }) : s.group?.xemDuoc ? routeOf('xemDuLieu', { slug: s.view }, { tu: 'phan-mem' }) : undefined)
// Said once above the list, for the rows that carry a lock (D65).
const shut = computed(() => {
  const no = sources.value.filter((s) => !seen(s))
  return [no.some((s) => !s.group?.laChu) && `Dòng có hình khóa: chỉ trưởng ${t('donVi')} giữ dữ liệu đó mở được.`,
    no.some((s) => s.group?.laChu) && 'Dữ liệu có thông tin cá nhân chỉ xem được trong phần mềm của phòng.'].filter(Boolean).join(' ')
})
const menuOf = (s: Source) => [
  ...s.file?.laTruong ? [{ id: 'nguoi', label: 'Người tải bản mới' }] : [],
  ...s.file ? [{ id: 'mau', label: 'Lấy tệp mẫu' }, { id: 'lich-su', label: 'Các lần đã tải' }] : [],
  ...s.group?.laChu ? [{ id: 'ap-ngay', label: s.group.apNgay ? `Hỏi tôi trước khi nhận thay đổi từ ${t('hoSo')} đã duyệt` : `Nhận thay đổi từ ${t('hoSo')} đã duyệt, không hỏi tôi` }] : [],
]
const sending = ref(false)
async function act(fn: () => Promise<unknown>, done?: string) {
  if (sending.value) return
  sending.value = true
  try { await fn(); if (done) toast({ title: done }) } catch (e) { toast({ title: (e as Error).message, tone: 'bad' }) } finally { sending.value = false }
}
function choose(s: Source, what: string) {
  if (what === 'nguoi' || what === 'lich-su') { person.value = s.file!.phuTrach ?? ''; sheet.value = { what, file: s.file! }; return }
  if (what === 'mau') return act(async () => {
    const url = URL.createObjectURL(await api<Blob>(`/lien-thong/tep/${encodeURIComponent(s.file!.slug)}/mau`, { raw: true }))
    Object.assign(document.createElement('a'), { href: url, download: `${s.name}.csv` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  })
  const on = !s.group!.apNgay
  return act(async () => { await api(`/lien-thong/nguon/${encodeURIComponent(s.view)}/ap-ngay`, { method: 'PUT', body: { apNgay: on } }); await load() },
    on ? `${s.name}: nhận thay đổi từ ${t('hoSo')} đã duyệt mà không hỏi bạn` : `${s.name}: bạn sẽ được hỏi trước mỗi thay đổi`)
}
const person = ref('')
const staff = computed(() => [{ value: '', label: 'Chọn một người', disabled: true }, ...(mine.value?.nhanSu ?? []).filter((x) => x.donVi === sheet.value?.file.donVi).map((x) => ({ value: x.ma, label: x.ten }))])
const savePerson = () => act(async () => {
  await api(`/lien-thong/tep/${encodeURIComponent(sheet.value!.file.slug)}/phu-trach`, { method: 'PUT', body: { username: person.value } })
  sheet.value = null
  await load()
}, `Đã giao cho ${staff.value.find((x) => x.value === person.value)?.label ?? person.value}`)

const fixing = ref<{ id: string; what: NonNullable<ReturnType<typeof differing>>; follow: boolean } | null>(null)
const task = (v: Viec) => routeOf('task', { id: v.viecId! })

const wanted = computed(() => { const q = route?.value.query ?? {}; return q.phieu ? `phieu-${q.phieu}` : q['xung-dot'] ? `xung-dot-${q['xung-dot']}` : q.muc === 'xac-nhan' ? 'can-xu-ly' : '' })
async function land() {
  if (!wanted.value) return
  const row = viec.value.find((v) => v.id === wanted.value || `xung-dot-${v.item}` === wanted.value)
  if (row && row.group !== 'ban') { filter.value = row.group; await nextTick(); many.value = true }
  await nextTick()
  showTarget(row?.id ?? wanted.value)
}
// The row is gone, and the button that had the focus with it.
const list = ref<HTMLElement | null>(null)
// The list of work and its number, on every page, let go of it too.
const refresh = inject(REFRESH, null)
const done = async () => { fixing.value = null; await Promise.all([load(), refresh?.()]); await nextTick(); list.value?.focus?.({ preventScroll: true }) }
onMounted(async () => { await load(); await land() })
watch(wanted, land)
const reload = inject(RELOAD, undefined)
if (reload) watch(reload, load)
</script>

<template>
  <div ref="list" tabindex="-1" class="flex flex-col gap-5 focus:outline-none">
    <UiAlert v-for="why in failed" :key="why" tone="error">{{ why }}<template #action><UiButton size="sm" :disabled="loading" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-if="loading && !mine && !map" role="status" class="text-steel">Đang tải…</p>

    <UiPanel v-if="waiting.length" id="can-xu-ly" flush :title="`Cần bạn xử lý (${waiting.length})`">
      <ul class="divide-y divide-ash">
        <UiRow v-for="v in waiting" :id="v.id" :key="v.id" :title="v.differ?.title ?? v.title" :meta="v.meta" class="scroll-mt-below-topbar">
          <template #status><UiBadge :tone="v.state.tone">{{ v.state.label }}</UiBadge></template>
          <p v-if="v.differ" class="mt-1 wrap-anywhere">Phòng bạn ghi <b class="font-semibold">{{ v.differ.ours }}</b>, {{ v.differ.other }} ghi <b class="font-semibold">{{ v.differ.theirs }}</b>.</p>
          <p v-for="l in v.lines" :key="l" class="mt-1 font-medium wrap-anywhere">{{ l }}</p>
          <p v-if="v.note" class="mt-1 text-small text-steel wrap-anywhere">{{ v.note }}</p>
          <template #action>
            <template v-if="v.differ">
              <UiButton @click="fixing = { id: v.viecId!, what: v.differ, follow: false }">Phòng tôi đúng</UiButton>
              <UiButton @click="fixing = { id: v.viecId!, what: v.differ, follow: true }">Sửa theo {{ tail(v.differ.theirs) }}</UiButton>
            </template>
            <UiButton v-else-if="v.upload" :href="routeOf('napTep', {}, { nguon: v.upload })">Tải bản mới</UiButton>
            <UiButton v-else :href="task(v)" :aria-label="`Xử lý: ${v.title}`">Xử lý</UiButton>
          </template>
        </UiRow>
      </ul>
    </UiPanel>

    <UiPanel v-if="mine || map" id="nguon-du-lieu" flush title="Tệp và nguồn dữ liệu" :description="shut || undefined">
      <UiEmpty v-if="!sources.length" icon="table" title="Chưa có dữ liệu nào" :text="mine?.donVi.length ? 'Tải tệp Excel của phòng lên. Trước khi lưu, trang nói rõ tệp được dùng vào việc gì và ai xem được.' : `Trưởng ${t('donVi')} tải tệp lên thì dữ liệu hiện ở đây.`" />
      <ul v-else class="divide-y divide-ash">
        <UiRow v-for="s in sources" :id="s.file ? `nguon-${s.file.slug}` : undefined" :key="s.view" :title="s.name" :meta="metaOf(s)" :href="seen(s)" :locked="!seen(s)">
          <template v-if="s.file && (s.file.dangKy !== 'hoat-dong' || age(s.file.docLuc).stale)" #status>
            <UiBadge v-if="s.file.dangKy === 'chua-dang-ky'" tone="wait">Chưa dùng được</UiBadge>
            <UiBadge v-else-if="s.file.dangKy !== 'hoat-dong'" tone="current">Chờ trưởng phòng xác nhận</UiBadge>
            <UiBadge v-else tone="wait">Đã cũ</UiBadge>
          </template>
          <template v-if="seen(s) || s.file || menuOf(s).length" #action>
            <UiButton v-if="seen(s) && s.file?.dangKy !== 'chua-dang-ky'" :href="seen(s)" :aria-label="`Xem dữ liệu ${s.name}`">Xem</UiButton>
            <UiButton v-if="s.file?.dangKy === 'chua-dang-ky' && s.file.laTruong" :href="routeOf('napTep', {}, { nguon: s.file.slug })" :aria-label="`Làm nốt ${s.name}`">Làm nốt</UiButton>
            <UiButton v-else-if="s.file && s.file.dangKy !== 'chua-dang-ky'" :href="routeOf('napTep', {}, { nguon: s.file.slug })" :aria-label="`Tải bản mới của ${s.name}`">Tải bản mới</UiButton>
            <UiMenu v-if="menuOf(s).length" :label="`Thao tác khác với ${s.name}`" :items="menuOf(s)" :disabled="sending" @pick="(id) => choose(s, id)" />
          </template>
        </UiRow>
      </ul>
    </UiPanel>

    <!-- A file is only a list to look at; what is corrected row by row, or reminds, is a register. -->
    <UiPanel v-if="mine" id="can-nhac" tone="sunken" title="Cần nhắc ngày kiểm tra, sửa từng dòng hay theo dõi số lượng?">
      <p class="wrap-anywhere">Dùng Sổ dữ liệu: mỗi dòng một thứ, đến ngày thì sổ nhắc. {{ taoSo ? 'Bạn dán bảng Excel vào là có sổ.' : `Trưởng ${t('donVi')} của bạn, hoặc Quản trị ${t('quyTrinh')}, tạo sổ rồi chia sẻ cho bạn.` }}</p>
      <div v-if="taoSo" class="mt-3 flex flex-wrap gap-2"><UiButton id="tao-so" :href="routeOf('registerNew')">Tạo sổ có nhắc</UiButton><UiButton variant="quiet" :href="routeOf('registers')">Mở Sổ dữ liệu</UiButton></div>
    </UiPanel>

    <UiPanel v-if="count('cho') + count('xong')" id="yeu-cau-sua" flush title="Các yêu cầu sửa dữ liệu">
      <div class="px-4.5 py-3"><UiFilterTabs id="loc-yeu-cau" v-model="filter" label="Lọc yêu cầu" :items="[{ id: 'cho', label: 'Đang chờ', count: count('cho') }, { id: 'xong', label: 'Đã xong', count: count('xong') }]" /></div>
      <p v-if="!rest.length" class="border-t border-ash px-4.5 py-6 text-fog">{{ filter === 'cho' ? 'Không có yêu cầu nào đang chờ.' : 'Chưa có yêu cầu nào xong.' }}</p>
      <ul v-else class="divide-y divide-ash border-t border-ash">
        <UiRow v-for="v in many ? rest : rest.slice(0, ALL)" :id="v.id" :key="v.id" :title="v.title" :meta="v.meta" class="scroll-mt-below-topbar">
          <template #status><UiBadge :tone="v.state.tone">{{ v.state.label }}</UiBadge></template>
          <p v-for="l in v.lines" :key="l" class="mt-1 font-medium wrap-anywhere">{{ l }}</p>
          <p v-if="v.note" class="mt-1 text-small text-steel wrap-anywhere">{{ v.note }}</p>
          <UiDisclosure v-if="v.ticket" :summary="`Diễn biến ${v.ticket.ma}`" class="text-small">
            <p v-if="foundLine(v.ticket)">{{ foundLine(v.ticket) }}</p>
            <ol class="flex flex-col gap-1 border-l-2 border-ash pl-3">
              <li v-for="(h, i) in v.ticket.nhatKy" :key="i" class="wrap-anywhere">{{ HISTORY[h.trangThai] ?? h.trangThai }} · {{ actorOf(h.boi) }} · {{ dateTime(h.luc) }}<template v-if="h.ghiChu"> · {{ h.ghiChu }}</template></li>
            </ol>
          </UiDisclosure>
        </UiRow>
      </ul>
      <div v-if="!many && rest.length > ALL" class="border-t border-ash px-4.5 py-3"><UiButton variant="quiet" @click="many = true">Xem thêm {{ rest.length - ALL }} yêu cầu</UiButton></div>
    </UiPanel>

    <SuaLech v-if="fixing" :id="fixing.id" :key="fixing.id" :what="fixing.what" :follow="fixing.follow" @close="fixing = null" @done="done" />

    <UiSheet :open="sheet?.what === 'nguoi'" title="Người tải bản mới" :description="sheet?.file.ten" :busy="sending" @close="sheet = null" @submit="person && savePerson()">
      <UiField id="nguoi-tai" label="Giao cho" hint="Người này tải được bản mới của tệp này, và xem lại bản mình đã tải. Bạn vẫn tải và xem được như trước.">
        <UiSelect id="nguoi-tai" v-model="person" :options="staff" />
      </UiField>
      <p v-if="staff.length === 1" class="text-small text-fog">Chưa có ai trong danh sách nhân sự của phòng.</p>
      <template #footer><UiButton :disabled="sending" @click="sheet = null">Đóng</UiButton><UiButton type="submit" variant="primary" :loading="sending" :disabled="!person">Giao</UiButton></template>
    </UiSheet>
    <UiSheet :open="sheet?.what === 'lich-su'" title="Các lần đã tải" :description="sheet?.file.ten" @close="sheet = null">
      <p v-if="!sheet?.file.banGanDay.length" class="text-fog">Chưa có lần tải nào được ghi lại.</p>
      <ol v-else class="divide-y divide-ash">
        <li v-for="b in sheet.file.banGanDay" :key="b.so" class="py-3 first:pt-0"><p class="font-semibold">{{ dateTime(b.tai_luc) }}</p><p class="text-small text-fog wrap-anywhere">{{ b.tai_boi }} · {{ changeText(b) }}</p></li>
      </ol>
      <template #footer><UiButton @click="sheet = null">Đóng</UiButton></template>
    </UiSheet>
  </div>
</template>
