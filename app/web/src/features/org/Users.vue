<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- User administration for quan-tri-he-thong (App.vue, and the BFF again): list, add, edit, lock, temporary password. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, watch, nextTick, onMounted, onBeforeUnmount, type PropType, type Ref } from 'vue'
import type { CreatedUserResponse, UnitsResponse, UnitSummary, UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api, kc } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD, NAVIGATE } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t, T } from '../../core/terms.ts'
import { debounce } from '../../core/debounce.ts'
import { dangDuyet, lockWarning, type LockWarningInfo } from './lock.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'

// `roles`: /api/roles as App.vue loaded it, null until it arrives.
const props = defineProps({ roles: Array as PropType<RoleCatalogItem[] | null>, busy: String })
const run = inject(RUN)!

const PAGE_SIZE = 20
const ADMIN = 'quan-tri-he-thong'
const SELF_HINT = 'Bạn không thể tự khóa hoặc tự gỡ quyền quản trị của mình'
const me = kc.tokenParsed!.sub
const consoleUrl = `${kc.authServerUrl ?? ''}/admin/${kc.realm}/console/`

const rows = ref<UserListRow[]>([])
const total = ref(0)
const q = ref('')
const page = ref(1)
const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

// An answer for a search or page the user has already left is dropped.
let latest = 0
const load = () => run('Đang tải…', async () => {
  const mine = ++latest
  const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: q.value.trim(), page: page.value } as unknown as Record<string, string>)}`)
  if (mine !== latest) return
  rows.value = answer.rows
  total.value = answer.total
})
const search = debounce(() => { page.value = 1; load() }, 300)
const goto = (n: number) => { page.value = n; load() }

// Roles grouped by office; a role with no office is "Chung".
const groups = computed(() => {
  const by = new Map<string, RoleCatalogItem[]>()
  for (const r of props.roles ?? []) {
    const label = String(r.phong_ban ?? '').trim() || 'Chung'
    by.set(label, [...(by.get(label) ?? []), r])
  }
  return [...by].map(([label, items]) => ({ label, items }))
})
const rolesOf = (row: UserListRow) => (props.roles ? row.roles.map((c) => roleName(c, props.roles)).join(', ') || '—' : '')

// The units (for the select and the table) and the roles the Units page manages; a failed load leaves them empty.
const units = ref<UnitSummary[]>([])
const managed = computed(() => new Set(units.value.filter((u) => !u.locked && u.role).map((u) => u.role!)))
const unitOptions = computed(() => [
  ...(form.hadUnit ? [] : [{ value: '', label: `Chưa thuộc ${t('donVi')} nào` }]),
  ...(form.unit && !units.value.some((u) => u.ma === form.unit) ? [{ value: form.unit, label: form.unit }] : []),
  ...units.value.map((u) => ({ value: u.ma, label: u.ten })),
])
const unitName = (ma: string) => units.value.find((u) => u.ma === ma)?.ten ?? ma
const loadUnits = async () => { try { units.value = (await api<UnitsResponse>('/units')).rows } catch { units.value = [] } }

const columns = [
  { key: 'username', label: 'Tên đăng nhập', primary: true, class: 'w-full min-w-0 wrap-anywhere' },
  { key: 'fullName', label: 'Họ tên', class: 'min-w-24 whitespace-normal' },
  { key: 'email', label: 'Email' },
  { key: 'unit', label: T('donVi'), class: 'min-w-28 whitespace-normal' },
  { key: 'roles', label: 'Vai trò' },
  { key: 'enabled', label: 'Trạng thái' },
  { key: 'actions', label: 'Thao tác', actions: true },
]

// --- row overflow menu ("⋯") ---
const menuFor = ref<string | null>(null)
let menuOpener: HTMLElement | null = null
let menuBox: HTMLElement | null = null

function toggleMenu(row: UserListRow, event: MouseEvent) {
  if (menuFor.value === row.id) {
    menuFor.value = null
    return
  }
  menuOpener = event.currentTarget as HTMLElement
  menuBox = (event.currentTarget as HTMLElement).parentElement
  menuFor.value = row.id
  nextTick(() => menuBox?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus())
}
function closeMenu(restoreFocus = false) {
  if (!menuFor.value) return
  menuFor.value = null
  if (restoreFocus) menuOpener?.focus()
}
function onMenuKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const items = [...(menuBox?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
  if (!items.length) return
  event.preventDefault()
  const idx = items.indexOf(document.activeElement as HTMLElement)
  const next = event.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length
  items[next]?.focus()
}
const onDocClick = (event: MouseEvent) => { if (menuFor.value && !menuBox?.contains(event.target as Node | null)) menuFor.value = null }
const onDocKey = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !menuFor.value) return
  event.stopPropagation()
  closeMenu(true)
}

// --- add / edit ---
const form = reactive<{ id: string; username: string; firstName: string; lastName: string; email: string; roles: string[]; unit: string; title: string; hadUnit: boolean }>({ id: '', username: '', firstName: '', lastName: '', email: '', roles: [], unit: '', title: '', hadUnit: false })
const editing = ref<'add' | 'edit' | null>(null) // 'add' | 'edit' | null
const formError = ref('')
const isSelf = computed(() => editing.value === 'edit' && form.id === me)

function openForm(row?: UserListRow) {
  Object.assign(form, row ? { id: row.id, username: row.username, firstName: row.firstName, lastName: row.lastName, email: row.email, roles: [...row.roles], unit: row.unit ?? '', title: row.title ?? '', hadUnit: !!row.unit }
    : { id: '', username: '', firstName: '', lastName: '', email: '', roles: [], unit: '', title: '', hadUnit: false })
  formError.value = ''
  editing.value = row ? 'edit' : 'add'
}

watch(() => form.unit, (u) => { if (u && !form.title.trim()) form.title = 'Nhân viên' })

// A failure of the dialog's own request shows inside it (none open: a toast); a missing user (404) was removed meanwhile: say so and reload.
async function attempt(fn: () => Promise<unknown>, errorRef: Ref<string> | null) {
  try {
    await fn()
    return true
  } catch (e) {
    if ((e as ApiError).status === 404) {
      toast({ title: (e as Error).message, tone: 'bad' })
      editing.value = passwordFor.value = lockFor.value = null
      await load()
    } else if (errorRef) errorRef.value = (e as Error).message
    else toast({ title: (e as Error).message, tone: 'bad' }) // no dialog open to show it
    return false
  }
}

// --- the new account, with its temporary password shown once ---
type Created = { id: string; username: string; password: string | null; note?: string }
const created = ref<Created | null>(null)
async function copyCreated() {
  try {
    await navigator.clipboard.writeText(`Tên đăng nhập: ${created.value!.username}\nMật khẩu tạm: ${created.value!.password}`)
    toast({ title: 'Đã sao chép tên đăng nhập và mật khẩu' })
  } catch {
    toast({ title: 'Không sao chép được', message: 'Hãy chọn mật khẩu và sao chép bằng tay.', tone: 'bad' })
  }
}
// The button that opened the form was locked while saving, so the focus could not go back to it by itself.
function closeCreated() {
  created.value = null
  nextTick(() => document.getElementById('user-add')?.focus())
}
function passwordAgain() {
  const { id, username } = created.value!
  created.value = null
  openPassword({ id, username })
}
// No clear answer to a new account: it may be there, and then its password reached nobody. Name and email must both match, so that
// somebody else's account is never offered a new password.
async function madeAnyway(e: ApiError, username: string, email: string): Promise<boolean> {
  if (!isNoAnswer(e) && !(e.status >= 500)) return false
  const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: username })}`).catch(() => null)
  const u = answer?.rows.find((r) => r.username === username && r.email.toLowerCase() === email.toLowerCase())
  if (u) created.value = { id: u.id, username, password: null, note: isNoAnswer(e) ? undefined : e.message }
  return !!u
}

const save = () => run('Đang lưu…', async () => {
  const adding = editing.value === 'add'
  const username = form.username.trim()
  const body = { firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), roles: form.roles.filter((r) => !managed.value.has(r)),
    unit: form.unit || null, title: form.unit ? form.title.trim() : '' }
  const ok = await attempt(async () => {
    if (!adding) return api(`/users/${encodeURIComponent(form.id)}`, { method: 'PUT', body })
    try {
      const made = await api<CreatedUserResponse>('/users', { method: 'POST', body: { username, ...body, firstPassword: true } })
      created.value = { id: made.id, username: made.username, password: made.password ?? null }
    } catch (e) {
      if (!await madeAnyway(e as ApiError, username, body.email)) throw e
    }
  }, formError)
  if (!ok) return
  editing.value = null
  if (!adding) toast({ title: 'Đã lưu thay đổi' })
  await load()
})

// --- temporary password ---
const passwordFor = ref<Pick<UserListRow, 'id' | 'username'> | null>(null)
const password = ref('')
const passwordError = ref('')
const openPassword = (row: Pick<UserListRow, 'id' | 'username'>) => { passwordFor.value = row; password.value = ''; passwordError.value = '' }
const setPassword = () => run('Đang đặt mật khẩu…', async () => {
  const ok = await attempt(() => api(`/users/${encodeURIComponent(passwordFor.value!.id)}/password`, { method: 'POST', body: { password: password.value } }), passwordError)
  if (!ok) return
  passwordFor.value = null
  password.value = ''
  toast({ title: 'Đã đặt mật khẩu tạm', message: 'Người dùng phải đổi mật khẩu ở lần đăng nhập sau' })
  await load() // the row may have said it had none
})

// --- lock / unlock ---
const lockFor = ref<UserListRow | null>(null)
const lockError = ref('')
const lockWarn = ref<LockWarningInfo | null>(null) // set by a 409 DANG_DUYET: the second press of "Vẫn khóa" sends force
const navigate = inject(NAVIGATE)!
const setEnabled = (row: UserListRow | null, enabled: boolean) => run(enabled ? 'Đang mở khóa…' : 'Đang khóa…', async () => {
  const force = !enabled && !!lockWarn.value
  const ok = await attempt(async () => {
    try { await api(`/users/${encodeURIComponent(row!.id)}/enabled`, { method: 'POST', body: force ? { enabled, force } : { enabled } }) } catch (e) {
      const warn = !enabled && dangDuyet(e as ApiError)
      if (!warn) { lockWarn.value = null; throw e } // another error shows as an error, and the next press checks again
      lockWarn.value = warn
      throw Object.assign(new Error(lockWarning(warn, row!.username, t('donVi'), t('nguoiDuyet'))), { status: 409 })
    }
  }, enabled ? null : lockError)
  if (!ok) return
  lockFor.value = null
  lockWarn.value = null
  toast({ title: enabled ? `Đã mở khóa ${row!.username}` : `Đã khóa ${row!.username}` })
  await load()
})
const openLock = (row: UserListRow) => { lockFor.value = row; lockError.value = ''; lockWarn.value = null }

onMounted(() => {
  loadUnits()
  load()
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onDocKey, true)
})
onBeforeUnmount(() => {
  search.cancel()
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onDocKey, true)
})
watch(inject(RELOAD)!, () => { loadUnits(); load() })
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel flush>
      <template #actions>
        <input v-model="q" type="search" :class="[input, 'sm:w-64']" placeholder="Tìm theo tên hoặc email…" aria-label="Tìm người dùng" @input="search.schedule()" />
        <UiButton id="user-add" variant="primary" :disabled="!!busy" @click="openForm()">Thêm người dùng</UiButton>
        <a :href="consoleUrl" target="_blank" rel="noopener" class="text-small text-blue hover:underline">Mở console Keycloak</a>
      </template>
      <UiTable :columns="columns" :rows="rows.map((r, i) => ({ ...r, fullName: `${r.lastName} ${r.firstName}`.trim(), nearBottom: i >= rows.length - 2 && rows.length > 3 }))" :page-size="PAGE_SIZE"
        :empty="busy ? 'Đang tải…' : q.trim() ? 'Không có người dùng khớp từ khóa.' : 'Chưa có người dùng nào.'">
        <template #cell-username="{ row }"><span class="font-mono font-medium">{{ row.username }}</span><UiBadge v-if="row.hasPassword === false" tone="wait" class="ml-2">Chưa có mật khẩu</UiBadge></template>
        <template #cell-email="{ row }">{{ row.email || '—' }}</template>
        <template #cell-unit="{ row }">{{ row.unit ? unitName(row.unit) : '—' }}</template>
        <template #cell-roles="{ row }"><span class="inline-block min-w-28 whitespace-normal">{{ rolesOf(row) }}</span></template>
        <template #cell-enabled="{ row }"><UiBadge :tone="toneOf('account', row.enabled)">{{ row.enabled ? 'Đang hoạt động' : 'Đã khóa' }}</UiBadge></template>
        <template #cell-actions="{ row }">
          <UiButton variant="link" :disabled="!!busy" @click="openForm(row)" :aria-label="`Sửa ${row.username}`">Sửa</UiButton>
          <div class="relative">
            <button type="button" :disabled="!!busy" :aria-label="`Thao tác khác cho ${row.username}`" :aria-expanded="menuFor === row.id" aria-haspopup="menu"
              class="grid size-8 cursor-pointer place-items-center rounded-button text-fog hover:bg-paper hover:text-charcoal disabled:cursor-not-allowed disabled:opacity-55"
              @click.stop="toggleMenu(row, $event)">⋯</button>
            <div v-if="menuFor === row.id" role="menu" :class="row.nearBottom ? 'bottom-full mb-1' : 'top-full mt-1'"
              class="absolute left-0 z-30 flex min-w-44 md:left-auto md:right-0 flex-col rounded-button border border-ash bg-canvas p-1.5 shadow-pop"
              @keydown="onMenuKey">
              <button type="button" role="menuitem" :disabled="!!busy" :aria-label="`Đặt mật khẩu tạm cho ${row.username}`"
                class="w-full cursor-pointer whitespace-nowrap rounded-input px-2.5 py-2 text-left text-small font-medium text-charcoal hover:bg-paper"
                @click="closeMenu(); openPassword(row)">Đặt mật khẩu tạm</button>
              <button v-if="!row.enabled" type="button" role="menuitem" :disabled="!!busy" :aria-label="`Mở khóa ${row.username}`"
                class="w-full cursor-pointer whitespace-nowrap rounded-input px-2.5 py-2 text-left text-small font-medium text-charcoal hover:bg-paper"
                @click="closeMenu(); setEnabled(row, true)">Mở khóa</button>
              <button v-else-if="row.id !== me" type="button" role="menuitem" :disabled="!!busy" :aria-label="`Khóa ${row.username}`"
                class="w-full cursor-pointer whitespace-nowrap rounded-input px-2.5 py-2 text-left text-small font-medium text-red hover:bg-red-tint"
                @click="closeMenu(); openLock(row)">Khóa</button>
              <button v-else type="button" role="menuitem" disabled :title="SELF_HINT"
                class="w-full cursor-not-allowed whitespace-nowrap rounded-input px-2.5 py-2 text-left text-small font-medium text-red opacity-55">Khóa</button>
            </div>
          </div>
        </template>
      </UiTable>
      <nav v-if="pages > 1" aria-label="Phân trang" class="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5">
        <span class="text-micro text-fog">Trang {{ page }} trên {{ pages }} · {{ total }} người dùng</span>
        <div class="flex gap-2">
          <UiButton size="sm" :disabled="page === 1 || !!busy" @click="goto(page - 1)">Trang trước</UiButton>
          <UiButton size="sm" :disabled="page === pages || !!busy" @click="goto(page + 1)">Trang sau</UiButton>
        </div>
      </nav>
    </UiPanel>
  </div>

  <UiDialog :open="!!editing" :title="editing === 'add' ? 'Thêm người dùng' : 'Sửa người dùng'" confirm-label="Lưu" :busy="!!busy"
    @close="editing = null" @confirm="save">
    <div class="flex flex-col gap-3">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiField id="user-username" label="Tên đăng nhập" required hint="3–60 ký tự: chữ thường, số, dấu chấm, gạch dưới, gạch nối.">
        <input id="user-username" v-model="form.username" :class="input" required minlength="3" maxlength="60" pattern="[a-z0-9._\-]+"
          autocomplete="off" :disabled="editing === 'edit'" />
      </UiField>
      <UiField id="user-last" label="Họ và tên đệm" required>
        <input id="user-last" v-model="form.lastName" :class="input" required maxlength="100" />
      </UiField>
      <UiField id="user-first" label="Tên" required>
        <input id="user-first" v-model="form.firstName" :class="input" required maxlength="100" />
      </UiField>
      <UiField id="user-email" label="Email" required>
        <input id="user-email" v-model="form.email" type="email" :class="input" required maxlength="200" />
      </UiField>
      <UiField id="user-unit" :label="T('donVi')">
        <UiSelect id="user-unit" v-model="form.unit" :options="unitOptions" />
      </UiField>
      <UiField v-if="form.unit" id="user-title" label="Chức vụ" required>
        <input id="user-title" v-model="form.title" :class="input" required maxlength="100" />
      </UiField>
      <fieldset class="flex max-h-48 min-w-0 flex-col gap-2 overflow-y-auto">
        <legend class="mb-1 text-small font-medium">Vai trò</legend>
        <div v-for="g in groups" :key="g.label" class="flex flex-col gap-1.5">
          <span class="text-micro font-medium uppercase text-fog">{{ g.label }}</span>
          <label v-for="r in g.items" :key="r.ma" class="flex items-center gap-2.25 text-body">
            <input v-model="form.roles" type="checkbox" :value="r.ma" :disabled="managed.has(r.ma) || (isSelf && r.ma === ADMIN)" />
            <span class="min-w-0">{{ r.ten || r.ma }}<small v-if="managed.has(r.ma)" class="ml-2 text-micro text-fog">Đổi ở trang {{ T('donVi') }}</small></span>
          </label>
        </div>
        <small v-if="isSelf" class="text-micro text-fog">{{ SELF_HINT }}</small>
      </fieldset>
    </div>
  </UiDialog>

  <UiDialog :open="!!created" info persistent close-label="Xong" close-id="user-created-done" :title="`Đã tạo tài khoản ${created?.username ?? ''}`" @close="closeCreated">
    <div v-if="created" class="flex flex-col gap-3">
      <template v-if="created.password">
        <p class="text-body">Gửi riêng cho người dùng hai dòng dưới đây. Họ phải đổi mật khẩu ở lần đăng nhập đầu tiên.</p>
        <dl class="grid grid-cols-label-value gap-x-4 gap-y-2 rounded-input border border-smoke bg-paper px-3.5 py-3 text-body">
          <dt class="text-steel">Tên đăng nhập</dt><dd class="font-mono font-medium break-all select-all">{{ created.username }}</dd>
          <dt class="text-steel">Mật khẩu tạm</dt><dd id="user-created-password" class="font-mono font-medium break-all select-all">{{ created.password }}</dd>
        </dl>
        <UiButton id="user-created-copy" class="self-start" data-autofocus @click="copyCreated">Sao chép tên đăng nhập và mật khẩu</UiButton>
        <UiAlert tone="wait">Mật khẩu này chỉ hiện một lần. Nếu lỡ mất, đặt mật khẩu tạm khác ở nút ⋯ của người dùng.</UiAlert>
      </template>
      <template v-else>
        <UiAlert tone="wait">{{ created.note ? `${created.note}. ` : '' }}Tài khoản chưa có mật khẩu để giao, nên người dùng chưa đăng nhập được.</UiAlert>
        <UiButton id="user-created-password-again" class="self-start" data-autofocus @click="passwordAgain">Đặt mật khẩu tạm</UiButton>
      </template>
    </div>
  </UiDialog>

  <UiDialog :open="!!passwordFor" title="Đặt mật khẩu tạm" :description="`Tài khoản ${passwordFor?.username ?? ''}. Người dùng phải đổi mật khẩu ở lần đăng nhập sau.`"
    confirm-label="Đặt mật khẩu" :busy="!!busy" @close="passwordFor = null; password = ''" @confirm="setPassword">
    <UiAlert v-if="passwordError" tone="error">{{ passwordError }}</UiAlert>
    <UiField id="user-password" label="Mật khẩu tạm" required>
      <input id="user-password" v-model="password" type="password" :class="input" required autocomplete="new-password" />
    </UiField>
  </UiDialog>

  <UiDialog :open="!!lockFor" danger title="Khóa tài khoản" :description="`${lockFor?.username ?? ''} sẽ không đăng nhập được cho đến khi được mở khóa.`"
    :confirm-label="lockWarn ? 'Vẫn khóa' : 'Khóa'" :busy="!!busy" @close="lockFor = null" @confirm="setEnabled(lockFor, false)">
    <UiAlert v-if="lockWarn" tone="wait">{{ lockError }}</UiAlert>
    <UiAlert v-else-if="lockError" tone="error">{{ lockError }}</UiAlert>
    <UiButton v-if="lockWarn" variant="link" class="mt-2" @click="lockFor = null; navigate('units')">Mở trang {{ T('donVi') }}</UiButton>
  </UiDialog>
</template>
