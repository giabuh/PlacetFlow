<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One person beside the list: who they are, their unit, their roles, and what can be done with the account. person: null makes a new one. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, nextTick, watch } from 'vue'
import type { CreatedUserResponse, PasswordResponse, UnitSummary, UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api, kc } from '../../core/api.ts'
import { isNoAnswer, type ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t, T } from '../../core/terms.ts'
import { approvesFor, dangDuyet, lockWarning, othersOf, type LockWarningInfo } from './lock.ts'
import { ADMIN_RIGHTS, FULL, FULL_ROLE, isAdminRight, loginOf, nameOf, personErrors, type FormErrors, type PersonForm } from './people.ts'
import type { Handed } from './HandOver.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiIconButton from '../../ui/UiIconButton.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'

// Mounted while it is open. managed: the roles a unit gives to its approvers. unit: where a new person starts. locking: open at the
// question whether to lock, after the approver of a unit was changed for it.
const props = defineProps<{ person: UserListRow | null; locking?: boolean; unit?: string; units: UnitSummary[]; managed: Set<string>; roles: RoleCatalogItem[] | null; busy?: string }>()
// hand: an account whose login and temporary password have to be passed on. changed: read the list again. approvers: open that unit.
// lock: whether somebody set out to lock this account and has not done it.
const emit = defineEmits<{ close: []; hand: [it: Handed]; changed: []; approvers: [ma: string]; lock: [open: boolean] }>()
const run = inject(RUN)!

const SELF_HINT = 'Bạn không thể tự khóa hoặc tự gỡ quyền quản trị của mình.'
const SELF_ROLE = 'quan-tri-he-thong'
const BASE_ROLE = 'nhan-vien'
const adding = !props.person
const isSelf = props.person?.id === kc.tokenParsed!.sub
const start = (): PersonForm => (props.person
  ? { username: props.person.username, lastName: props.person.lastName, firstName: props.person.firstName, email: props.person.email, unit: props.person.unit ?? '', title: props.person.title ?? '', roles: props.person.roles.filter((r) => !props.managed.has(r)) }
  // Who works here sends requests, so that role is there from the start and can be taken off.
  : { username: '', lastName: '', firstName: '', email: '', unit: props.unit ?? '', title: props.unit ? 'Nhân viên' : '', roles: props.roles?.some((r) => r.ma === BASE_ROLE) ? [BASE_ROLE] : [] })
const form = reactive(start())
const untouched = JSON.stringify(form)
const had = [...form.roles]
const dirty = computed(() => JSON.stringify(form) !== untouched)
const formError = ref('')
const errors = ref<FormErrors<keyof PersonForm>>({})
const checked = ref(false) // after the first try the notes follow what is typed
watch(form, () => { if (checked.value) errors.value = personErrors(form, adding) })

const ownLogin = ref(false) // typed by hand: the name no longer writes it
watch(() => [form.lastName, form.firstName], () => { if (adding && !ownLogin.value) form.username = loginOf(form.lastName, form.firstName) })
watch(() => form.unit, (u) => { if (u && !form.title.trim()) form.title = 'Nhân viên' })

const unitOptions = computed(() => [
  ...(props.person?.unit ? [] : [{ value: '', label: `Chưa thuộc ${t('donVi')} nào` }]),
  ...(form.unit && !props.units.some((u) => u.ma === form.unit) ? [{ value: form.unit, label: form.unit }] : []),
  ...props.units.map((u) => ({ value: u.ma, label: u.ten })),
])

// --- roles ---
const name = (ma: string) => roleName(ma, props.roles)
const plainRoles = computed(() => form.roles.filter((r) => !isAdminRight(r)))
const fromUnits = computed(() => (props.person?.roles ?? []).filter((r) => props.managed.has(r)))
const roleOptions = computed(() => (props.roles ?? []).filter((r) => !form.roles.includes(r.ma) && !props.managed.has(r.ma) && !isAdminRight(r.ma) && r.ma !== FULL_ROLE)
  .map((r) => ({ value: r.ma, label: r.phong_ban && !name(r.ma).includes(r.phong_ban) ? `${name(r.ma)} · ${r.phong_ban}` : name(r.ma) })).sort((a, b) => a.label.localeCompare(b.label, 'vi')))
const rights = computed(() => ADMIN_RIGHTS.filter((r) => props.roles?.some((x) => x.ma === r.ma) || form.roles.includes(r.ma)))
const held = computed(() => rights.value.filter((r) => form.roles.includes(r.ma)))
const drop = (ma: string) => { form.roles = form.roles.filter((r) => r !== ma) }

// --- closing ---
const leaving = ref(false)
const close = () => { if (dirty.value) leaving.value = true; else emit('close') }

// A person removed meanwhile (404): say so, and the list is read again.
async function attempt(fn: () => Promise<unknown>, said: { value: string }) {
  try {
    await fn()
    return true
  } catch (e) {
    if ((e as ApiError).status === 404) {
      toast({ title: (e as Error).message, tone: 'bad' })
      emit('changed')
      emit('close')
    } else said.value = (e as Error).message
    return false
  }
}

// --- save ---
// No clear answer to a new account: it may be there, and then its password reached nobody. Name and email must both match, so that
// somebody else's account is never offered a new password.
async function madeAnyway(e: ApiError, username: string, email: string): Promise<Handed | null> {
  if (!isNoAnswer(e) && !(e.status >= 500)) return null
  const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: username })}`).catch(() => null)
  const u = answer?.rows.find((r) => r.username === username && r.email.toLowerCase() === email.toLowerCase())
  return u ? { id: u.id, username, name: nameOf(u), password: null, isNew: true, note: isNoAnswer(e) ? undefined : e.message } : null
}
const granting = ref<typeof ADMIN_RIGHTS>([]) // administering roles about to be given, asked about by name
function save() {
  checked.value = true
  errors.value = personErrors(form, adding)
  const first = (['lastName', 'firstName', 'username', 'email', 'title'] as const).find((k) => errors.value[k])
  if (first) return nextTick(() => document.getElementById(`person-${first}`)?.focus())
  granting.value = held.value.filter((r) => !props.person?.roles.includes(r.ma))
  if (!granting.value.length) return store()
}
const store = () => run('Đang lưu…', async () => {
  granting.value = []
  formError.value = ''
  const username = form.username.trim()
  const body = { firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), roles: form.roles, unit: form.unit || null, title: form.unit ? form.title.trim() : '' }
  let hand: Handed | null = null
  const ok = await attempt(async () => {
    if (props.person) return api(`/users/${encodeURIComponent(props.person.id)}`, { method: 'PUT', body: { ...body, had } })
    try {
      const made = await api<CreatedUserResponse>('/users', { method: 'POST', body: { username, ...body, firstPassword: true } })
      hand = { id: made.id, username: made.username, name: nameOf(made), password: made.password ?? null, isNew: true }
    } catch (e) {
      hand = await madeAnyway(e as ApiError, username, body.email)
      if (!hand) throw e
    }
  }, formError)
  if (!ok) return
  if (hand) emit('hand', hand)
  else toast({ title: `Đã lưu ${nameOf({ ...body, username })}` })
  emit('changed')
  emit('close')
})

// --- the account ---
const enabled = ref(props.person?.enabled ?? true)
const asking = ref<'password' | 'lock' | null>(props.locking && enabled.value ? 'lock' : null)
const askError = ref('')
const warned = ref<LockWarningInfo | null>(null) // set by a 409 DANG_DUYET: the second press of "Vẫn khóa" sends force
const ask = (what: 'password' | 'lock') => { asking.value = what; askError.value = ''; warned.value = null }
// Said in the first question already; the answer adds the tasks that wait.
const units = computed(() => (props.person ? approvesFor(props.person.id, props.units) : []))
const warning = computed(() => {
  const p = props.person, info = warned.value ?? (units.value.length ? { units: units.value } : null)
  return p && info ? lockWarning(info, nameOf(p), { unitWord: t('donVi'), approverWord: t('nguoiDuyet'), requestWord: t('deNghi'), others: (ma) => othersOf(p.id, ma, props.units) }) : ''
})
const toChange = computed(() => (warned.value?.units ?? units.value)[0])
// Setting out to lock and not having done it is said until it is done: the person can still sign in.
const tried = ref(!!props.locking)
const notLocked = ref(false)
function stopAsking() {
  asking.value = null
  if (!tried.value) return
  notLocked.value = true
  emit('lock', true)
}
const newPassword = () => run('Đang tạo mật khẩu…', async () => {
  const p = props.person!
  let made: PasswordResponse | undefined
  if (!await attempt(async () => { made = await api<PasswordResponse>(`/users/${encodeURIComponent(p.id)}/password`, { method: 'POST', body: {} }) }, askError)) return
  asking.value = null
  emit('hand', { id: p.id, username: p.username, name: nameOf(p), password: made!.password ?? null, isNew: false })
  emit('changed')
})
const lockedAnyway = async (p: UserListRow) => (await api<UsersResponse>(`/users?${new URLSearchParams({ q: p.username })}`).catch(() => null))?.rows.some((r) => r.id === p.id && !r.enabled)
const setEnabled = (on: boolean) => run(on ? 'Đang mở khóa…' : 'Đang khóa…', async () => {
  const p = props.person!
  const send = (force: boolean) => api(`/users/${encodeURIComponent(p.id)}/enabled`, { method: 'POST', body: force ? { enabled: on, force } : { enabled: on } })
  formError.value = askError.value = ''
  if (!on) tried.value = true
  let asked = false
  const ok = await attempt(async () => {
    try { await send(!on && !!warned.value) } catch (e) {
      const warn = !on && dangDuyet(e as ApiError)
      // Nothing the question did not say already: that was the answer to it.
      if (warn && !warned.value && warn.openTasks === 0 && warn.units.every((u) => units.value.some((x) => x.id === u.id))) return void await send(true)
      warned.value = warn || null
      if (warn) { asked = true; return }
      if (!on && isNoAnswer(e) && await lockedAnyway(p)) return
      throw on ? e : Object.assign(new Error(`Chưa khóa được: ${(e as Error).message}`), { status: (e as ApiError).status })
    }
  }, on ? formError : askError)
  if (!ok || asked) return
  asking.value = null
  enabled.value = on
  notLocked.value = tried.value = false
  emit('lock', false)
  toast({ title: on ? `Đã mở khóa ${nameOf(p)}` : `Đã khóa ${nameOf(p)}` })
  emit('changed')
})
</script>

<template>
  <UiSheet open full :title="person ? nameOf(person) : 'Thêm người'" :description="person ? `Tên đăng nhập: ${person.username}` : 'Tạo xong, bạn nhận mật khẩu tạm để gửi cho người đó.'" :busy="!!busy" @close="close" @submit="save">
    <template v-if="person">
      <div v-if="!enabled || person.hasPassword === false" class="flex flex-wrap gap-2">
        <UiBadge v-if="!enabled" tone="bad">Đã khóa: không đăng nhập được</UiBadge>
        <UiBadge v-if="person.hasPassword === false" tone="wait">Chưa có mật khẩu: chưa đăng nhập được</UiBadge>
      </div>
      <div class="flex flex-wrap gap-2">
        <UiButton id="person-password" size="sm" icon="key-round" :disabled="!!busy" @click="ask('password')">{{ person.hasPassword === false ? 'Tạo mật khẩu' : 'Cấp lại mật khẩu' }}</UiButton>
        <UiButton v-if="enabled" id="person-lock" size="sm" icon="lock" :disabled="!!busy || isSelf" @click="ask('lock')">Khóa tài khoản</UiButton>
        <UiButton v-else id="person-unlock" size="sm" icon="lock" :disabled="!!busy" @click="setEnabled(true)">Mở khóa tài khoản</UiButton>
      </div>
      <p v-if="isSelf" class="text-small text-fog">{{ SELF_HINT }}</p>
      <UiAlert v-if="notLocked && enabled" id="person-not-locked" tone="error">Chưa khóa: {{ nameOf(person) }} vẫn đăng nhập được.</UiAlert>
    </template>
    <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>

    <div class="grid gap-4 sm:grid-cols-2">
      <UiField id="person-lastName" v-slot="{ attrs }" label="Họ và tên đệm" required :error="errors.lastName"><input id="person-lastName" v-bind="attrs" v-model="form.lastName" :class="input" maxlength="100" autocomplete="off" placeholder="Nguyễn Văn" /></UiField>
      <UiField id="person-firstName" v-slot="{ attrs }" label="Tên" required :error="errors.firstName"><input id="person-firstName" v-bind="attrs" v-model="form.firstName" :class="input" maxlength="100" autocomplete="off" placeholder="An" /></UiField>
    </div>
    <UiField v-if="adding" id="person-username" v-slot="{ attrs }" label="Tên đăng nhập" required hint="Tự điền theo họ tên, bạn sửa được. Không đổi được sau khi tạo." :error="errors.username">
      <input id="person-username" v-bind="attrs" v-model="form.username" :class="input" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck="false" @input="ownLogin = !!form.username" />
    </UiField>
    <UiField id="person-email" v-slot="{ attrs }" label="Email" required :error="errors.email"><input id="person-email" v-bind="attrs" v-model="form.email" inputmode="email" :class="input" maxlength="200" autocomplete="off" /></UiField>
    <UiField id="person-unit" :label="T('donVi')"><UiSelect id="person-unit" v-model="form.unit" :options="unitOptions" /></UiField>
    <UiField v-if="form.unit" id="person-title" v-slot="{ attrs }" label="Chức vụ" required :error="errors.title"><input id="person-title" v-bind="attrs" v-model="form.title" :class="input" maxlength="100" autocomplete="off" /></UiField>

    <section class="flex flex-col gap-2" aria-labelledby="person-roles">
      <h3 id="person-roles" class="text-small font-semibold">Vai trò</h3>
      <p class="text-small text-fog">Vai trò quyết định người này thấy trang nào và duyệt {{ t('hoSo') }} nào.</p>
      <ul v-if="plainRoles.length || fromUnits.length" class="flex flex-wrap gap-2" aria-label="Vai trò đang có">
        <li v-for="r in plainRoles" :key="r" class="inline-flex max-w-full items-center gap-1 rounded-pill bg-paper py-1 pr-1 pl-3 text-small">
          <span class="min-w-0 wrap-anywhere">{{ name(r) }}</span><UiIconButton icon="x" size="sm" :label="`Bỏ vai trò ${name(r)}`" @click="drop(r)" />
        </li>
        <li v-for="r in fromUnits" :key="r" class="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-paper px-3 py-1 text-small"><span class="min-w-0 py-1 wrap-anywhere">{{ name(r) }}</span></li>
      </ul>
      <p v-if="fromUnits.length" class="text-small text-fog">{{ fromUnits.map(name).join(', ') }}: đổi ở phần {{ t('nguoiDuyet') }} của {{ t('donVi') }}.</p>
      <UiSelect id="person-role" model-value="" :options="roleOptions" :disabled="!roleOptions.length" placeholder="Thêm vai trò…" aria-label="Thêm vai trò" @update:model-value="form.roles.push(String($event))" />
    </section>

    <UiDisclosure v-if="rights.length || person?.full" id="person-rights" framed :open="held.length > 0 || person?.full || undefined">
      <template #summary>Quyền quản trị<span v-if="held.length || person?.full" class="font-normal text-steel">: {{ [...person?.full ? [FULL.name] : [], ...held.map((r) => name(r.ma))].join(', ') }}</span></template>
      <div class="flex flex-col gap-3">
        <p v-if="person?.full" id="person-full" class="text-body"><span class="font-medium">{{ FULL.name }}</span><span class="block text-small text-fog">{{ FULL.opens }}</span></p>
        <label v-for="r in person?.full ? [] : rights" :key="r.ma" class="flex cursor-pointer items-start gap-2.5 text-body">
          <input :id="`person-right-${r.ma}`" v-model="form.roles" type="checkbox" class="mt-1 size-4 shrink-0" :value="r.ma" :disabled="isSelf && r.ma === SELF_ROLE" />
          <span class="min-w-0"><span class="font-medium">{{ name(r.ma) }}</span><span class="block text-small text-fog">{{ r.opens }}</span></span>
        </label>
      </div>
    </UiDisclosure>

    <template #footer>
      <UiButton :disabled="!!busy" @click="close">{{ dirty || adding ? 'Hủy' : 'Đóng' }}</UiButton>
      <UiButton id="person-save" type="submit" variant="primary" :disabled="!adding && !dirty" :loading="!!busy">{{ adding ? 'Tạo tài khoản' : 'Lưu' }}</UiButton>
    </template>
  </UiSheet>

  <UiDialog :open="leaving" title="Bỏ những gì vừa nhập?" confirm-label="Bỏ" cancel-label="Tiếp tục nhập" @close="leaving = false" @confirm="emit('close')" />

  <UiDialog :open="granting.length > 0" danger :title="`Trao quyền quản trị cho ${nameOf(form)}?`" confirm-label="Trao quyền" :busy="!!busy" @close="granting = []" @confirm="store">
    <ul class="flex flex-col gap-2 text-body"><li v-for="r in granting" :key="r.ma"><b class="font-semibold">{{ name(r.ma) }}.</b> {{ r.opens }}</li></ul>
  </UiDialog>

  <UiDialog :open="asking === 'password'" :title="`${person?.hasPassword === false ? 'Tạo' : 'Cấp lại'} mật khẩu cho ${person ? nameOf(person) : ''}?`"
    :description="`${person?.hasPassword === false ? '' : 'Mật khẩu đang dùng sẽ hết hiệu lực. '}Hệ thống tạo một mật khẩu tạm để bạn gửi cho người này; họ đổi lại ở lần đăng nhập đầu.`"
    confirm-label="Tạo mật khẩu tạm" :busy="!!busy" @close="asking = null" @confirm="newPassword">
    <UiAlert v-if="askError" tone="error">{{ askError }}</UiAlert>
  </UiDialog>

  <UiDialog :open="asking === 'lock'" danger :title="`Khóa tài khoản của ${person ? nameOf(person) : ''}?`" description="Người này không đăng nhập được cho đến khi được mở khóa. Dữ liệu của họ vẫn còn."
    :confirm-label="warned ? 'Vẫn khóa' : 'Khóa'" :busy="!!busy" @close="stopAsking" @confirm="setEnabled(false)">
    <UiAlert v-if="askError" tone="error">{{ askError }}</UiAlert>
    <UiAlert v-if="warning" tone="wait">{{ warning }}</UiAlert>
    <UiButton v-if="toChange" id="person-approvers" class="self-start" wrap :disabled="!!busy" @click="emit('approvers', toChange.id)">Đổi {{ t('nguoiDuyet') }} của {{ toChange.name }}</UiButton>
  </UiDialog>
</template>
