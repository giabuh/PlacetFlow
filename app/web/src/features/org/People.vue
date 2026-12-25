<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- People, their units and who approves for each unit, on one page for quan-tri-he-thong (App.vue, and the BFF again).
     The unit, the narrowing and the page number are in the address; what was typed into the search is not. -->
<script setup lang="ts">
import { ref, computed, inject, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import type { UnitsResponse, UnitSummary, UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api, kc } from '../../core/api.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import { routeOf, type ParsedRoute } from '../../core/router.ts'
import { input } from '../../ui/classes.ts'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t, T } from '../../core/terms.ts'
import { debounce } from '../../core/debounce.ts'
import { FULL, nameOf, rolesInOrder } from './people.ts'
import HandOver, { type Handed } from './HandOver.vue'
import MoveIn from './MoveIn.vue'
import PersonSheet from './PersonSheet.vue'
import UnitDialog from './UnitDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiCount from '../../ui/UiCount.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPager from '../../ui/UiPager.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiTable from '../../ui/UiTable.vue'

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
// setup: may open the page that sets up from files.
const props = defineProps<{ roles: RoleCatalogItem[] | null; setup?: boolean; busy?: string }>()
const emit = defineEmits<{ changed: [] }>() // an approver role can be made or renamed with a unit: App.vue reads the role names again
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE, ref<ParsedRoute>({ name: 'users', params: {}, query: {} }))

const PAGE_SIZE = 20
const NO_UNIT = '_' // no code of a unit has it
const FILTERS = [{ id: 'tat-ca', label: 'Tất cả' }, { id: 'ngung', label: 'Đã khóa' }, { id: 'quan-tri', label: 'Quản trị viên' }] as const
type Filter = typeof FILTERS[number]['id']
const STATE = { 'tat-ca': '', ngung: 'locked', 'quan-tri': 'admin' }

// --- where the person stands, read from the address ---
const at = computed(() => {
  const { 'don-vi': unit = '', loc = '', 'vai-tro': role = '', trang = '' } = route.value.query
  return { unit, filter: (loc in STATE ? loc : 'tat-ca') as Filter, role, page: Math.max(1, Number.parseInt(trang) || 1) }
})
const queryOf = (o: Partial<{ unit: string; filter: Filter; role: string; page: number }>) => {
  const { unit, filter, role, page } = { ...at.value, page: 1, ...o }
  return { 'don-vi': unit, loc: filter === 'tat-ca' ? '' : filter, 'vai-tro': role, trang: page > 1 ? page : '' }
}
const go = (o: Parameters<typeof queryOf>[0]) => navigate('users', {}, queryOf(o))
const filter = computed({ get: () => at.value.filter, set: (v) => go({ filter: v }) })

// --- the people ---
const rows = ref<UserListRow[]>([])
const total = ref(0)
const loaded = ref(false)
const failed = ref('')
const q = ref('')
const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
// An answer for a search or page the person has already left is dropped.
let latest = 0
const load = () => run('Đang tải…', async () => {
  const mine = ++latest
  const { unit, filter: f, role, page } = at.value
  const ask = new URLSearchParams({ page: String(page), ...q.value.trim() && { q: q.value.trim() }, ...unit && { unit: unit === NO_UNIT ? '' : unit }, ...STATE[f] && { state: STATE[f] }, ...role && { role } })
  try {
    const answer = await api<UsersResponse>(`/users?${ask}`)
    if (mine !== latest) return
    rows.value = answer.rows
    total.value = answer.total
    loaded.value = true
    failed.value = ''
  } catch (e) { if (mine === latest) failed.value = (e as Error).message }
})
const search = debounce(() => { if (at.value.page > 1) go({}); else load() }, 300)
const narrowed = computed(() => !!q.value.trim() || at.value.filter !== 'tat-ca' || !!at.value.role)
function clearAll() { q.value = ''; if (at.value.filter !== 'tat-ca' || at.value.role || at.value.page > 1) go({ filter: 'tat-ca', role: '' }); else load() }

// --- the units ---
const units = ref<UnitSummary[]>([])
const fallback = ref('')
const unitsFailed = ref('')
const loadUnits = async () => {
  try {
    const answer = await api<UnitsResponse>('/units')
    units.value = answer.rows
    fallback.value = answer.fallback
    unitsFailed.value = ''
  } catch (e) { unitsFailed.value = (e as Error).message }
}
const managed = computed(() => new Set(units.value.filter((u) => !u.locked && u.role).map((u) => u.role!)))
const unit = computed(() => units.value.find((u) => u.ma === at.value.unit) ?? null)
const unitName = (ma: string) => units.value.find((u) => u.ma === ma)?.ten ?? ma
const places = computed(() => [
  { id: '', label: 'Tất cả mọi người', count: undefined as number | undefined },
  ...units.value.map((u) => ({ id: u.ma, label: u.ten, count: u.members as number | undefined })),
  { id: NO_UNIT, label: `Chưa thuộc ${t('donVi')} nào`, count: undefined },
])
// Someone on the staff list of the unit whom this list, which holds accounts, cannot show.
const noAccount = computed(() => (unit.value && loaded.value && !failed.value && !narrowed.value ? Math.max(0, unit.value.members - total.value) : 0))

const table = computed(() => rows.value.map((r) => { const list = [...r.full ? [FULL.name] : [], ...rolesInOrder(r).map((c) => roleName(c, props.roles))]; return { ...r, name: nameOf(r), shownRoles: props.roles ? list.slice(0, 2) : [], moreRoles: props.roles ? list.slice(2) : [] } }))
const columns = [
  { key: 'person', label: 'Người', primary: true, class: 'w-2/5 min-w-48 wrap-anywhere' },
  { key: 'unit', label: `${T('donVi')} và chức vụ`, class: 'min-w-36 wrap-anywhere' },
  { key: 'roles', label: 'Vai trò', class: 'min-w-36 wrap-anywhere' },
]

// --- what is open over the page ---
const open = ref<{ person: UserListRow | null; locking?: boolean } | null>(null)
const editing = ref<{ unit: UnitSummary | null; start?: 'name' | 'approvers'; leaving?: UserListRow | null } | null>(null)
const moving = ref<{ unit: { ma: string; ten: string }; people: (UserListRow | null)[] } | null>(null) // null: somebody still to be chosen
const notLocked = ref<UserListRow | null>(null) // somebody set out to lock this account and it is still open
const handed = ref<Handed | null>(null)
const refresh = async () => { await Promise.all([loadUnits(), load()]) }
// The button that opened the form was locked while saving, so the focus could not go back to it by itself.
function handedOver() {
  handed.value = null
  nextTick(() => { if (!open.value) document.getElementById('person-add')?.focus() })
}
// From the question whether to lock: it is asked again afterwards, whatever became of the unit.
function toApprovers(ma: string) {
  const leaving = open.value!.person
  open.value = null
  editing.value = { unit: units.value.find((u) => u.ma === ma) ?? null, start: 'approvers', leaving }
}
// Read anew: the unit just saved may have taken a role from them, and an old copy would still show it. Not read: the red line stays, with
// its button to try again.
async function askLock(who: UserListRow) {
  const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: (who.email || who.username).slice(0, 100) })}`).catch(() => null)
  const person = answer?.rows.find((r) => r.id === who.id)
  editing.value = null
  open.value = person ? { person, locking: true } : null
  notLocked.value = answer ? null : who
}
function unitClosed() {
  const leaving = editing.value?.leaving
  if (leaving) return askLock(leaving)
  editing.value = null
}
async function unitSaved(saved?: { ma: string; ten: string }, outside: UserListRow[] = []) {
  const isNew = !editing.value?.unit
  emit('changed')
  if (saved && outside.length) moving.value = { unit: saved, people: outside }
  // The question names who approves now.
  if (editing.value?.leaving) await refresh()
  else if (isNew && saved) { loadUnits(); go({ unit: saved.ma, filter: 'tat-ca', role: '' }) } else refresh()
  await unitClosed()
}
const moveHere = () => { moving.value = { unit: { ma: unit.value!.ma, ten: unit.value!.ten }, people: [null] } }
function moved() {
  const rest = moving.value!.people.slice(1)
  moving.value = rest.length ? { ...moving.value!, people: rest } : null
}
function unitStale() { emit('changed'); refresh() }

onMounted(refresh)
onBeforeUnmount(() => search.cancel())
watch(at, (now, before) => { if (JSON.stringify(now) !== JSON.stringify(before)) load() })
watch(inject(RELOAD)!, refresh)
const me = kc.tokenParsed!.sub
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="`Người và ${t('donVi')}`" :description="`Ai làm ở ${t('donVi')} nào, giữ vai trò gì, và ai duyệt cho ${t('donVi')} đó.`">
      <template #actions><UiButton v-if="setup" id="people-setup" icon="upload" :href="routeOf('setup')">Thêm nhiều người từ tệp</UiButton><UiButton id="person-add" variant="primary" icon="plus" :disabled="!!busy" @click="open = { person: null }">Thêm người</UiButton></template>
    </UiPageHeader>

    <UiAlert v-if="unitsFailed" tone="error">Chưa tải được danh sách {{ t('donVi') }}: {{ unitsFailed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="refresh">Thử lại</UiButton></template></UiAlert>

    <div class="flex flex-col gap-5 dock:flex-row dock:items-start">
      <nav class="hidden w-60 shrink-0 flex-col gap-3 dock:flex" :aria-label="T('donVi')">
        <ul class="flex flex-col gap-0.5">
          <li v-for="p in places" :key="p.id">
            <a :href="routeOf('users', {}, queryOf({ unit: p.id }))" :aria-current="p.id === at.unit ? 'true' : undefined"
              class="flex min-h-10 items-center gap-2 rounded-button px-3 py-1.5 text-body" :class="p.id === at.unit ? 'bg-blue-tint font-semibold text-blue-deep' : 'text-charcoal hover:bg-paper'">
              <span class="min-w-0 flex-1 wrap-anywhere">{{ p.label }}</span><UiCount v-if="p.count !== undefined" :value="p.count" :label="`${p.count} người`" :tone="p.id === at.unit ? 'strong' : 'neutral'" />
            </a>
          </li>
        </ul>
        <UiButton id="unit-add" size="sm" icon="plus" class="self-start" :disabled="!!busy" @click="editing = { unit: null }">Thêm {{ t('donVi') }}</UiButton>
      </nav>
      <div class="flex flex-wrap items-center gap-3 dock:hidden">
        <UiSelect id="unit-pick" class="w-full sm:w-75" :aria-label="T('donVi')" :model-value="at.unit" :options="places.map((p) => ({ value: p.id, label: p.count === undefined ? p.label : `${p.label} (${p.count})` }))" @update:model-value="go({ unit: String($event) })" />
        <UiButton icon="plus" :disabled="!!busy" @click="editing = { unit: null }">Thêm {{ t('donVi') }}</UiButton>
      </div>

      <div class="flex min-w-0 flex-1 flex-col gap-4">
        <UiAlert v-if="notLocked && !open && !editing" id="not-locked" tone="error">Chưa khóa: {{ nameOf(notLocked) }} vẫn đăng nhập được.
          <template #action><UiButton id="lock-again" size="sm" :disabled="!!busy" @click="askLock(notLocked)">Khóa tài khoản</UiButton><UiButton size="sm" variant="quiet" @click="notLocked = null">Không khóa nữa</UiButton></template>
        </UiAlert>
        <div v-if="unit" id="unit-line" class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-ash bg-canvas px-4.5 py-3">
          <div class="min-w-0 flex-1 basis-60">
            <h2 class="font-display text-title font-bold wrap-anywhere">{{ unit.ten }}</h2>
            <p class="text-body text-steel wrap-anywhere">
              <template v-if="unit.approvers.length">{{ T('nguoiDuyet') }}: <template v-for="(a, i) in unit.approvers" :key="a.id">{{ i ? ', ' : '' }}<b class="font-semibold text-charcoal">{{ a.name }}</b><template v-if="!a.enabled"> (đã khóa)</template></template></template>
              <template v-else>Chưa có {{ t('nguoiDuyet') }}: {{ fallback }} duyệt thay.</template>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UiButton id="unit-move" size="sm" :disabled="!!busy" @click="moveHere">Chọn người đã có tài khoản</UiButton>
            <UiButton v-if="!unit.locked" id="unit-approvers" size="sm" :disabled="!!busy" @click="editing = { unit, start: 'approvers' }">{{ unit.approvers.length ? 'Đổi' : 'Chọn' }} {{ t('nguoiDuyet') }}</UiButton>
            <UiButton id="unit-edit" size="sm" :disabled="!!busy" @click="editing = { unit, start: 'name' }">Đổi tên</UiButton>
          </div>
        </div>

        <UiPanel flush>
          <div class="flex flex-wrap items-center gap-3 border-b border-ash px-4.5 py-3">
            <input id="people-search" v-model="q" type="search" :class="[input, 'sm:w-75']" placeholder="Tìm theo tên, không cần gõ dấu" aria-label="Tìm người" @input="search.schedule()" />
            <UiFilterTabs id="people-filter" v-model="filter" :items="FILTERS" label="Lọc danh sách" />
            <UiButton variant="quiet" icon="key-round" class="ml-auto" :href="routeOf('roles')">Các vai trò</UiButton>
          </div>
          <div v-if="at.role" id="role-filter" class="flex flex-wrap items-center gap-2 border-b border-ash px-4.5 py-2 text-body">
            <span class="min-w-0 wrap-anywhere">Đang giữ vai trò <b class="font-semibold">{{ roleName(at.role, roles) }}</b></span><UiButton size="sm" @click="go({ role: '' })">Bỏ lọc</UiButton>
          </div>
          <UiAlert v-if="failed" tone="error" class="m-4.5">Chưa tải được danh sách: {{ failed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
          <UiTable v-if="rows.length" :columns="columns" :rows="table" :page-size="PAGE_SIZE" openable @open="open = { person: $event }">
            <template #cell-person="{ row }">
              <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <button :id="`person-${row.username}`" type="button" class="cursor-pointer text-left font-semibold text-charcoal hover:text-blue hover:underline" @click="open = { person: row }">{{ row.name }}</button>
                <span v-if="row.id === me" class="text-small text-fog">(bạn)</span>
                <UiBadge v-if="!row.enabled" tone="bad">Đã khóa</UiBadge>
                <UiBadge v-if="row.hasPassword === false" tone="wait">Chưa có mật khẩu</UiBadge>
              </span>
              <span class="block text-small text-fog">{{ [row.username, row.email].filter(Boolean).join(' · ') }}</span>
            </template>
            <template #cell-unit="{ row }"><template v-if="row.unit">{{ unitName(row.unit) }}<span class="block text-small text-fog">{{ row.enabled || !row.title ? row.title : `Trước khi khóa: ${row.title}` }}</span></template><span v-else class="text-fog">Chưa có</span></template>
            <template #cell-roles="{ row }">{{ row.shownRoles.join(', ') || (roles ? 'Chưa có' : '') }}<span v-if="row.moreRoles.length" class="text-fog" :title="row.moreRoles.join(', ')"> +{{ row.moreRoles.length }}<span class="sr-only"> vai trò: {{ row.moreRoles.join(', ') }}</span></span></template>
          </UiTable>
          <template v-else-if="!failed">
            <p v-if="!loaded" class="px-4.5 py-10 text-center text-fog" role="status">Đang tải…</p>
            <UiEmpty v-else-if="narrowed" icon="search" :title="q.trim() ? `Không tìm thấy ai khớp “${q.trim()}”` : 'Không có ai khớp bộ lọc'" :text="unit ? `Đang tìm trong ${unit.ten}.` : undefined">
              <template #action><UiButton v-if="unit" @click="go({ unit: '' })">Tìm ở mọi {{ t('donVi') }}</UiButton><UiButton @click="clearAll">Bỏ tìm và lọc</UiButton></template>
            </UiEmpty>
            <UiEmpty v-else icon="users" :title="unit ? `Chưa có tài khoản nào ở ${unit.ten}` : at.unit === NO_UNIT ? `Ai cũng đã thuộc một ${t('donVi')}` : 'Chưa có tài khoản nào'">
              <template v-if="at.unit !== NO_UNIT" #action><UiButton v-if="unit" @click="moveHere">Chọn người đã có tài khoản</UiButton><UiButton @click="open = { person: null }">{{ unit ? 'Tạo tài khoản mới ở đây' : 'Thêm người' }}</UiButton></template>
            </UiEmpty>
          </template>
          <p v-if="noAccount" class="border-t border-ash px-4.5 py-3 text-small text-steel">Còn {{ noAccount }} người trong danh sách nhân sự của {{ unit!.ten }} chưa có tài khoản đăng nhập.</p>
          <UiPager v-if="pages > 1" :model-value="at.page" :pages="pages" :disabled="!!busy" :note="`${total} người`" @update:model-value="go({ page: $event })" />
        </UiPanel>
      </div>
    </div>
  </div>

  <PersonSheet v-if="open" :key="open.person?.id" :person="open.person" :locking="open.locking" :unit="unit?.ma" :units="units" :managed="managed" :roles="roles" :busy="busy"
    @close="open = null" @hand="handed = $event" @changed="refresh" @approvers="toApprovers" @lock="notLocked = $event ? open!.person : null" />
  <HandOver v-if="handed" :key="handed.id" :it="handed" :busy="busy" @close="handedOver" @changed="load" />
  <UnitDialog v-if="editing" :unit="editing.unit" :units="units" :fallback="fallback" :start="editing.start" :leaving="editing.leaving" :busy="busy" @close="unitClosed" @saved="unitSaved" @stale="unitStale" />
  <MoveIn v-if="moving && !open && !editing" :key="moving.people[0]?.id" :unit="moving.unit" :person="moving.people[0]!" :units="units" :managed="managed" :busy="busy" @close="moved" @changed="refresh" />
</template>
