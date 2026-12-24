<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A unit: its name and the 0 to 10 people who approve for it. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, nextTick, onBeforeUnmount } from 'vue'
import type { UnitApprover, UnitSummary, UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'
import { t, T } from '../../core/terms.ts'
import { debounce } from '../../core/debounce.ts'
import { nameOf } from './people.ts'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiIconButton from '../../ui/UiIconButton.vue'

// Mounted while it is open. unit: null for a new one. start: where the person begins.
const props = defineProps<{ unit: UnitSummary | null; units: UnitSummary[]; fallback: string; start?: 'name' | 'approvers'; busy?: string }>()
// saved: the code of the unit when it is known. A partial save says it too: what is stored has changed.
const emit = defineEmits<{ close: []; saved: [ma?: string]; stale: [] }>()
const run = inject(RUN)!

const MAX_APPROVERS = 10
const form = reactive<{ ma: string; ten: string; approvers: UnitApprover[] }>({ ma: '', ten: props.unit?.ten ?? '', approvers: (props.unit?.approvers ?? []).map((a) => ({ ...a })) })
const formError = ref('')
const wrong = reactive({ ten: '', ma: '' })
const q = ref('')
const found = ref<UserListRow[]>([])
const answered = ref('') // the text `found` answers; while it differs from the box, the list is still on its way
const active = ref<string | null>(null) // the person Enter picks

const locked = computed(() => !!props.unit?.locked)
const lockReason = computed(() => {
  const u = props.unit
  if (!u?.locked) return ''
  const why = ({ system: 'là vai trò hệ thống', unsupported: 'có mã không hỗ trợ' } as Record<string, string | undefined>)[u.locked]
    ?? `dùng chung với ${t('donVi')} ${props.units.find((r) => r.ma !== u.ma && r.role === u.role)?.ten ?? 'khác'}`
  return `Vai trò duyệt của ${t('donVi')} này ${why}. Muốn đổi ${t('nguoiDuyet')}, mở từng người trong danh sách và đổi vai trò của họ.`
})
const full = computed(() => form.approvers.length >= MAX_APPROVERS)
const choices = computed(() => found.value.filter((u) => !form.approvers.some((a) => a.id === u.id)))
const listed = computed(() => !!answered.value && answered.value === q.value.trim() && !full.value)

// An answer for a search the user has already changed is dropped.
let latest = 0
async function find() {
  lookup.cancel()
  const mine = ++latest
  const text = q.value.trim()
  if (!text) return clearSearch()
  try {
    const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: text })}`)
    if (mine !== latest) return
    found.value = answer.rows
    answered.value = text
    active.value = choices.value.find((u) => u.enabled)?.id ?? null
  } catch (e) {
    if (mine === latest) { found.value = []; answered.value = ''; formError.value = (e as Error).message }
  }
}
const lookup = debounce(find, 300)
function clearSearch() {
  lookup.cancel()
  latest++
  q.value = answered.value = ''
  found.value = []
  active.value = null
}
const add = (u: UserListRow) => {
  if (!u.enabled) return
  form.approvers.push({ id: u.id, username: u.username, name: nameOf(u), enabled: u.enabled })
  clearSearch()
}
// Enter belongs to the search, never to the form: it would save the unit without the person being looked for. It picks only from a
// list that is on screen for this very text; before that it asks at once.
function onSearchKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    const u = listed.value && choices.value.find((x) => x.id === active.value)
    if (u) add(u)
    else if (!listed.value) find()
  } else if (event.key === 'Escape' && q.value) {
    event.preventDefault()
    event.stopPropagation()
    clearSearch()
  } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && listed.value) {
    event.preventDefault()
    const able = choices.value.filter((u) => u.enabled)
    if (!able.length) return
    const at = able.findIndex((u) => u.id === active.value)
    active.value = able[(at + (event.key === 'ArrowDown' ? 1 : -1) + able.length) % able.length].id
    nextTick(() => document.getElementById(`unit-found-${active.value}`)?.scrollIntoView?.({ block: 'nearest' }))
  }
}
const remove = (id: string) => { form.approvers = form.approvers.filter((a) => a.id !== id) }

function save() {
  wrong.ten = form.ten.trim() ? '' : `Nhập tên ${t('donVi')}.`
  wrong.ma = !form.ma.trim() || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.ma.trim()) ? '' : 'Mã chỉ gồm chữ thường không dấu, số và dấu gạch nối.'
  if (wrong.ten || wrong.ma) return nextTick(() => document.getElementById(wrong.ten ? 'unit-name' : 'unit-code')?.focus())
  return run('Đang lưu…', async () => {
    const { unit } = props
    const body: { ten: string; ma?: string; approvers?: string[] } = { ten: form.ten.trim() }
    if (!unit && form.ma.trim()) body.ma = form.ma.trim()
    if (!locked.value) body.approvers = form.approvers.map((a) => a.id)
    try {
      const made = await (unit ? api<UnitSummary>(`/units/${encodeURIComponent(unit.ma)}`, { method: 'PUT', body }) : api<UnitSummary>('/units', { method: 'POST', body }))
      toast({ title: unit ? `Đã lưu ${body.ten}` : `Đã thêm ${body.ten}` })
      emit('saved', unit?.ma ?? made?.ma)
    } catch (e) {
      const { status, message } = e as ApiError
      if (!unit && status === 502) { // created, approvers not saved: saving again would add a duplicate
        toast({ title: message, tone: 'bad' })
        return emit('saved')
      }
      formError.value = message
      if (status === 502 || status === 404) emit('stale') // a partial save or a unit gone: show what is there now
    }
  })
}
onBeforeUnmount(lookup.cancel)
</script>

<template>
  <UiDialog open :title="unit ? `Sửa ${unit.ten}` : `Thêm ${t('donVi')}`" :confirm-label="unit ? 'Lưu' : `Thêm ${t('donVi')}`" :busy="!!busy" @close="emit('close')" @confirm="save">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiField id="unit-name" v-slot="{ attrs }" :label="`Tên ${t('donVi')}`" required :error="wrong.ten">
        <input id="unit-name" v-bind="attrs" v-model="form.ten" :class="input" maxlength="100" autocomplete="off" :data-autofocus="start !== 'approvers' ? '' : undefined" />
      </UiField>
      <UiAlert v-if="unit?.roleMissing">Nhóm duyệt của {{ t('donVi') }} này không còn trong hệ thống. Chọn {{ t('nguoiDuyet') }} rồi lưu để tạo lại.</UiAlert>
      <UiAlert v-if="locked" tone="info">{{ lockReason }}</UiAlert>
      <fieldset class="flex min-w-0 flex-col gap-2">
        <legend class="mb-1.5 text-small font-semibold">{{ T('nguoiDuyet') }}</legend>
        <ul v-if="form.approvers.length" class="flex flex-wrap gap-2" :aria-label="`${T('nguoiDuyet')} đã chọn`">
          <li v-for="a in form.approvers" :key="a.id" class="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-paper py-1 text-small" :class="locked ? 'px-3' : 'pl-3 pr-1'">
            <span class="min-w-0 wrap-anywhere">{{ a.name }}</span>
            <UiBadge v-if="!a.enabled" :tone="toneOf('account', a.enabled)">Đã khóa</UiBadge>
            <UiIconButton v-if="!locked" icon="x" size="sm" :label="`Bỏ ${a.name}`" @click="remove(a.id)" />
          </li>
        </ul>
        <p v-else class="text-small text-fog">Chưa chọn ai: {{ fallback }} duyệt thay.</p>
        <template v-if="!locked">
          <input id="unit-search" v-model="q" type="search" role="combobox" :class="input" :disabled="full" placeholder="Tìm theo tên, không cần gõ dấu" :aria-label="`Tìm ${t('nguoiDuyet')}`" autocomplete="off"
            aria-autocomplete="list" aria-haspopup="listbox" aria-controls="unit-found" :aria-expanded="listed ? 'true' : 'false'" :aria-activedescendant="listed && active ? `unit-found-${active}` : undefined"
            :data-autofocus="start === 'approvers' ? '' : undefined" @input="lookup.schedule()" @keydown="onSearchKey" />
          <small v-if="full" class="text-micro text-fog">Tối đa {{ MAX_APPROVERS }} {{ t('nguoiDuyet') }}.</small>
          <ul v-if="listed && choices.length" id="unit-found" role="listbox" class="flex max-h-44 flex-col overflow-y-auto rounded-input border border-field" aria-label="Kết quả tìm kiếm" @mousedown.prevent>
            <li v-for="u in choices" :id="`unit-found-${u.id}`" :key="u.id" role="option" :aria-selected="u.id === active" :aria-disabled="!u.enabled"
              class="flex shrink-0 items-center gap-2 border-b border-ash px-2.5 py-2 text-body last:border-b-0" :class="[u.enabled ? 'cursor-pointer' : 'cursor-not-allowed text-fog', u.id === active && 'bg-blue-tint']" @mousemove="u.enabled && (active = u.id)" @click="add(u)">
              <span class="min-w-0 flex-1 wrap-anywhere">{{ nameOf(u) }} <span class="text-micro text-fog">{{ u.username }}</span></span>
              <UiBadge v-if="!u.enabled" :tone="toneOf('account', u.enabled)">Đã khóa</UiBadge>
            </li>
          </ul>
          <p v-else-if="listed" class="text-small text-steel wrap-anywhere" role="status">{{ found.length ? 'Những người khớp đều đã được chọn.' : `Không tìm thấy ai khớp “${answered}”.` }}</p>
        </template>
      </fieldset>
      <UiDisclosure summary="Chi tiết kỹ thuật" :open="!!wrong.ma || undefined">
        <UiField v-if="!unit" id="unit-code" v-slot="{ attrs }" label="Mã" hint="Để trống thì tự tạo từ tên. Không đổi được về sau." :error="wrong.ma">
          <input id="unit-code" v-bind="attrs" v-model="form.ma" :class="input" maxlength="40" placeholder="ví dụ ke-toan" autocomplete="off" />
        </UiField>
        <p v-else class="text-small text-steel">Mã: <span class="font-mono">{{ unit.ma }}</span></p>
      </UiDisclosure>
    </div>
  </UiDialog>
</template>
