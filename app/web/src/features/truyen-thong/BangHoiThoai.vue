<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Grouped customer conversations table with compact mode when the right detail panel opens. -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import { initials } from '../../layout/nav.ts'
import { card, input } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  choBaoLau,
  type HoiThoaiListRow,
  type HoiThoaiNhom,
  type TuVanOption,
} from './truyen-thong.ts'

type GroupKey = 'choNguoi' | 'dangTuVan' | 'chamSoc' | 'tuDong'
type ScopeFilter = 'all' | 'mine'

const props = defineProps({
  nhom: {
    type: Object as PropType<HoiThoaiNhom>,
    default: () => ({ choNguoi: [], dangTuVan: [], chamSoc: [], tuDong: [] }),
  },
  laQuanLy: { type: Boolean, default: false },
  toi: { type: String, default: '' },
  consultants: { type: Array as PropType<TuVanOption[]>, default: () => [] },
  selectedSenderId: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  scope: { type: String as PropType<ScopeFilter | undefined>, default: undefined },
  query: { type: String as PropType<string | undefined>, default: undefined },
  hideToolbar: { type: Boolean, default: false },
  claimingSenderId: { type: String, default: '' },
  reassigningSenderId: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits<{
  select: [row: HoiThoaiListRow]
  claim: [row: HoiThoaiListRow]
  'open-task': [taskId: string]
  reassign: [payload: { senderId: string; toUser: string }]
  'update:scope': [scope: ScopeFilter]
  'update:query': [query: string]
}>()

const localScope = ref<ScopeFilter>('all')
const localQuery = ref('')

const effectiveScope = computed<ScopeFilter>({
  get: () => props.scope ?? localScope.value,
  set: (v) => {
    localScope.value = v
    emit('update:scope', v)
  },
})

const effectiveQuery = computed<string>({
  get: () => props.query ?? localQuery.value,
  set: (v) => {
    localQuery.value = v
    emit('update:query', v)
  },
})

const consultantMap = computed(() => {
  const m = new Map<string, string>()
  for (const c of props.consultants) m.set(c.username, c.label)
  return m
})

function holderLabel(username: string, groupKey: GroupKey): string {
  const u = username.trim()
  if (u) return consultantMap.value.get(u) || u
  if (groupKey === 'choNguoi') return 'Chưa ai nhận'
  return 'Tự động'
}

function matchesQuery(row: HoiThoaiListRow, needle: string): boolean {
  if (!needle) return true
  const hay = [row.hoTen, row.sanPham, row.chiNhanh, row.lyDo, row.tinCuoi, row.sdt, row.nguoiGiu]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return hay.includes(needle)
}

function filterList(list: HoiThoaiListRow[], groupKey: GroupKey): HoiThoaiListRow[] {
  const needle = effectiveQuery.value.trim().toLowerCase()
  return list.filter((row) => {
    if (effectiveScope.value === 'mine') {
      const isTeam = groupKey === 'choNguoi' || groupKey === 'dangTuVan' || (Boolean(props.toi) && row.nguoiGiu === props.toi)
      if (!isTeam) return false
    }
    return matchesQuery(row, needle)
  })
}

const GROUPS: ReadonlyArray<{ key: GroupKey; label: string }> = [
  { key: 'choNguoi', label: 'Chờ người' },
  { key: 'dangTuVan', label: 'Đang tư vấn' },
  { key: 'chamSoc', label: 'Chăm sóc tự động' },
  { key: 'tuDong', label: 'Trả lời tự động' },
]

const visibleGroups = computed(() =>
  GROUPS
    .map((g) => ({ ...g, rows: filterList(props.nhom[g.key] ?? [], g.key) }))
    .filter((g) => g.rows.length > 0),
)

const totalVisible = computed(() => visibleGroups.value.reduce((s, g) => s + g.rows.length, 0))

function interestText(row: HoiThoaiListRow): string {
  const parts = [row.sanPham, row.chiNhanh && row.chiNhanh !== 'Chưa rõ' ? row.chiNhanh : ''].filter(Boolean)
  return parts.join(' · ') || '—'
}

function statusPill(row: HoiThoaiListRow, groupKey: GroupKey): { label: string; tone: 'bad' | 'wait' | 'current' | 'neutral' } {
  if (groupKey === 'choNguoi') {
    const wait = choBaoLau(row.choTu)
    const waitedMs = row.choTu ? Date.now() - Date.parse(row.choTu) : 0
    const urgent = waitedMs > 3 * 60_000 || /quy chế|chặn|vượt/i.test(row.lyDo || '')
    return {
      label: wait && wait !== 'vừa xong' ? `Chờ ${wait}` : 'Chờ nhận',
      tone: urgent ? 'bad' : 'wait',
    }
  }
  if (groupKey === 'dangTuVan') {
    return { label: 'Đang tư vấn', tone: 'current' }
  }
  if (groupKey === 'chamSoc') {
    return { label: 'Chăm sóc', tone: 'neutral' }
  }
  return { label: 'Tự động', tone: 'neutral' }
}

function onAssignChange(row: HoiThoaiListRow, ev: Event) {
  const sel = ev.target as HTMLSelectElement | null
  const toUser = String(sel?.value ?? '').trim()
  if (sel) sel.value = row.nguoiGiu
  if (!toUser || toUser === row.nguoiGiu) return
  emit('reassign', { senderId: row.senderId, toUser })
}

function stopOnly(ev: Event) {
  ev?.stopPropagation?.()
}

function onOpenTaskClick(taskId: string, ev: Event) {
  ev?.stopPropagation?.()
  emit('open-task', taskId)
}

function onClaimClick(row: HoiThoaiListRow, ev: Event) {
  ev?.stopPropagation?.()
  emit('claim', row)
}

function onRowKeydown(row: HoiThoaiListRow, ev: KeyboardEvent) {
  if (ev.target !== ev.currentTarget) return
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault()
    emit('select', row)
  }
}
</script>

<template>
  <div class="flex flex-col gap-3" :class="compact ? 'lg:min-h-0 lg:flex-1' : ''">
    <!-- Filter chips & search -->
    <div v-if="!hideToolbar" class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc hội thoại">
        <button id="bht-filter-all" type="button" :aria-pressed="effectiveScope === 'all'"
          class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
          :class="effectiveScope === 'all' ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
          @click="effectiveScope = 'all'">
          Tất cả
        </button>
        <button id="bht-filter-mine" type="button" :aria-pressed="effectiveScope === 'mine'"
          class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
          :class="effectiveScope === 'mine' ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
          @click="effectiveScope = 'mine'">
          Của nhóm tôi
        </button>
      </div>

      <label class="relative flex min-w-0 items-center" :class="compact ? 'w-full sm:w-48' : 'w-full sm:w-64'">
        <TruyenThongIcon name="search" size="xs" class="pointer-events-none absolute left-2.5 text-fog" />
        <input id="bht-search" v-model="effectiveQuery" type="search" :class="input" class="h-8 pl-8 text-small"
          placeholder="Tìm khách, sản phẩm…" aria-label="Tìm khách hoặc sản phẩm" />
      </label>
    </div>

    <UiAlert v-if="error" tone="error" class="shrink-0">{{ error }}</UiAlert>

    <div :class="[card, compact ? 'flex min-h-0 flex-1 flex-col overflow-hidden lg:h-full lg:max-h-side' : 'overflow-hidden']">
      <p v-if="loading && !totalVisible" class="py-10 text-center text-small text-fog">
        Đang tải danh sách hội thoại…
      </p>
      <p v-else-if="!totalVisible" class="py-10 text-center text-small text-fog">
        {{ effectiveQuery.trim() ? 'Không tìm thấy khách hàng phù hợp.' : 'Chưa có cuộc hội thoại nào.' }}
      </p>

      <div v-else :class="compact ? 'min-h-0 flex-1 overflow-y-auto' : 'overflow-x-auto'">
        <table class="w-full border-collapse text-left text-small">
          <thead :class="compact ? 'sticky top-0 z-10 bg-paper' : ''">
            <tr class="border-b border-ash bg-paper text-micro font-semibold tracking-wide text-steel uppercase">
              <th scope="col" class="px-3 py-2.5 whitespace-nowrap">Khách</th>
              <th v-if="!compact" id="bht-th-quan-tam" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Quan tâm</th>
              <th v-if="!compact" id="bht-th-ly-do" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Lý do / tin cuối</th>
              <th scope="col" class="px-3 py-2.5 whitespace-nowrap" :class="compact ? 'text-right' : ''">Trạng thái</th>
              <th v-if="!compact" id="bht-th-nguoi-giu" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Người giữ</th>
              <th v-if="!compact" id="bht-th-hanh-dong" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">
                <span class="sr-only">Hành động</span>
              </th>
            </tr>
          </thead>

          <tbody>
            <template v-for="group in visibleGroups" :key="group.key">
              <tr class="border-b border-ash bg-paper-soft">
                <th scope="colgroup" :colspan="compact ? 2 : 6" class="px-3 py-1.5 text-left text-micro font-bold text-steel">
                  {{ group.label }} · {{ group.rows.length }}
                </th>
              </tr>

              <tr v-for="row in group.rows" :key="row.senderId"
                :id="`bht-row-${row.senderId}`"
                :data-sender-id="row.senderId"
                :aria-current="selectedSenderId === row.senderId ? 'true' : undefined"
                tabindex="0"
                class="cursor-pointer border-b border-ash transition last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
                :class="selectedSenderId === row.senderId ? 'bg-blue-tint' : 'bg-canvas hover:bg-row-hover'"
                @click="emit('select', row)"
                @keydown="onRowKeydown(row, $event)">
                <!-- Khách -->
                <td class="px-3 py-2.5 align-middle" :class="selectedSenderId === row.senderId ? 'border-l-4 border-l-blue' : ''">
                  <div class="flex items-center gap-2.5">
                    <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep" aria-hidden="true">
                      {{ initials(row.hoTen) }}
                    </span>
                    <div class="min-w-0">
                      <p class="truncate font-semibold text-charcoal">{{ row.hoTen }}</p>
                      <p v-if="compact && row.sanPham" class="truncate text-micro text-fog">{{ row.sanPham }}</p>
                    </div>
                  </div>
                </td>

                <!-- Quan tâm (wide) -->
                <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle text-charcoal">
                  <span class="block max-w-48 truncate" :title="interestText(row)">{{ interestText(row) }}</span>
                </td>

                <!-- Lý do / tin cuối (wide) -->
                <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle text-steel">
                  <span class="block max-w-64 truncate" :title="row.lyDo || row.tinCuoi">
                    {{ row.lyDo || row.tinCuoi || '—' }}
                  </span>
                </td>

                <!-- Trạng thái -->
                <td class="px-3 py-2.5 align-middle whitespace-nowrap" :class="compact ? 'text-right' : ''">
                  <div class="flex items-center" :class="compact ? 'justify-end' : ''">
                    <UiBadge :tone="statusPill(row, group.key).tone">
                      {{ statusPill(row, group.key).label }}
                    </UiBadge>
                  </div>
                </td>

                <!-- Người giữ (wide) -->
                <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle whitespace-nowrap">
                  <select v-if="laQuanLy && (group.key === 'choNguoi' || group.key === 'dangTuVan')"
                    :id="`bht-assign-${row.senderId}`"
                    :value="row.nguoiGiu"
                    :disabled="reassigningSenderId === row.senderId"
                    :aria-label="`Giao khách ${row.hoTen}`"
                    class="h-8 rounded-input border border-smoke bg-canvas px-2 text-micro text-charcoal focus:border-brand-500 focus:shadow-focus disabled:opacity-50"
                    @click="stopOnly"
                    @change="onAssignChange(row, $event)">
                    <option value="">Chưa ai nhận</option>
                    <option v-for="c in consultants" :key="c.username" :value="c.username">{{ c.label }}</option>
                  </select>
                  <span v-else class="text-micro text-steel">{{ holderLabel(row.nguoiGiu, group.key) }}</span>
                </td>

                <!-- Hành động (wide) -->
                <td v-if="!compact" data-col="wide" class="px-3 py-2.5 text-right align-middle whitespace-nowrap">
                  <UiButton v-if="row.taskId && row.nguoiGiu && row.nguoiGiu === toi"
                    :id="`bht-open-${row.senderId}`" size="sm"
                    @click="onOpenTaskClick(row.taskId, $event)">
                    Mở việc
                  </UiButton>
                  <UiButton v-else-if="!row.nguoiGiu"
                    :id="`bht-claim-${row.senderId}`" size="sm"
                    :variant="group.key === 'choNguoi' ? 'primary' : 'secondary'"
                    :disabled="claimingSenderId === row.senderId"
                    @click="onClaimClick(row, $event)">
                    {{ claimingSenderId === row.senderId ? 'Đang nhận…' : 'Nhận khách' }}
                  </UiButton>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
