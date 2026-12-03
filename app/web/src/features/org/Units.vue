<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Units and their approvers for quan-tri-he-thong (App.vue, and the BFF again): list, add, rename, pick 0 to 10 approvers. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import type { UnitApprover, UnitsResponse, UnitSummary, UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'
import { t, T } from '../../core/terms.ts'
import { debounce } from '../../core/debounce.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'

defineProps({ busy: String })
const run = inject(RUN)!

const MAX_APPROVERS = 10
const rows = ref<UnitSummary[]>([])
const fallback = ref('')
const loaded = ref(false)

const load = () => run('Đang tải…', async () => {
  const answer = await api<UnitsResponse>('/units')
  rows.value = answer.rows
  fallback.value = answer.fallback
  loaded.value = true
})

const columns = computed(() => [
  { key: 'ten', label: 'Tên', primary: true },
  { key: 'approvers', label: T('nguoiDuyet') },
  { key: 'members', label: 'Số người' },
  { key: 'actions', label: 'Thao tác', actions: true },
])

// --- add / edit ---
const form = reactive<{ ma: string; ten: string; approvers: UnitApprover[] }>({ ma: '', ten: '', approvers: [] })
const unit = ref<UnitSummary | null>(null) // the row being edited
const editing = ref<'add' | 'edit' | null>(null) // 'add' | 'edit' | null
const formError = ref('')
const q = ref('')
const found = ref<UserListRow[]>([])

const lockReason = computed(() => {
  const u = unit.value
  if (!u?.locked) return ''
  const why = ({ system: 'là vai trò hệ thống', unsupported: 'có mã không hỗ trợ' } as Record<string, string | undefined>)[u.locked]
    ?? `dùng chung với ${t('donVi')} ${rows.value.find((r) => r !== u && r.role === u.role)?.ten ?? 'khác'}`
  return `Vai trò duyệt của ${t('donVi')} này ${why}; đổi người giữ vai trò này ở trang Người dùng.`
})
const locked = computed(() => !!unit.value?.locked)
const full = computed(() => form.approvers.length >= MAX_APPROVERS)
const choices = computed(() => found.value.filter((u) => !form.approvers.some((a) => a.id === u.id)))

function openForm(row?: UnitSummary) {
  unit.value = row ?? null
  Object.assign(form, { ma: row?.ma ?? '', ten: row?.ten ?? '', approvers: row ? row.approvers.map((a) => ({ ...a })) : [] })
  q.value = ''
  found.value = []
  formError.value = ''
  lookup.cancel()
  latest++
  editing.value = row ? 'edit' : 'add'
}

// An answer for a search the user has already changed is dropped.
let latest = 0
const lookup = debounce(async () => {
  const mine = ++latest
  const text = q.value.trim()
  if (!text) { found.value = []; return }
  try {
    const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: text })}`)
    if (mine === latest) found.value = answer.rows
  } catch (e) {
    if (mine === latest) { found.value = []; formError.value = (e as Error).message }
  }
}, 300)
const add = (u: UserListRow) => {
  form.approvers.push({ id: u.id, username: u.username, name: `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim() || u.username, enabled: u.enabled })
  q.value = ''
  found.value = []
}
const remove = (id: string) => { form.approvers = form.approvers.filter((a) => a.id !== id) }

const save = () => run('Đang lưu…', async () => {
  const adding = editing.value === 'add'
  const body: { ten: string; ma?: string; approvers?: string[] } = { ten: form.ten.trim() }
  if (adding && form.ma.trim()) body.ma = form.ma.trim()
  if (!locked.value) body.approvers = form.approvers.map((a) => a.id)
  try {
    await (adding ? api('/units', { method: 'POST', body }) : api(`/units/${encodeURIComponent(unit.value!.ma)}`, { method: 'PUT', body }))
  } catch (e) {
    if (adding && (e as ApiError).status === 502) { // created, approvers not saved: saving again would add a duplicate
      editing.value = null
      toast({ title: (e as Error).message, tone: 'bad' })
      await load()
      return
    }
    formError.value = (e as Error).message
    if ((e as ApiError).status === 502 || (e as ApiError).status === 404) await load() // a partial save or a unit gone: show what is there now
    return
  }
  editing.value = null
  toast({ title: adding ? `Đã thêm ${t('donVi')}` : 'Đã lưu thay đổi' })
  await load()
})

onMounted(load)
onBeforeUnmount(lookup.cancel)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel flush>
      <template #actions>
        <UiButton variant="primary" :disabled="!!busy" @click="openForm()">Thêm {{ t('donVi') }}</UiButton>
      </template>
      <UiTable :columns="columns" :rows="rows" :page-size="20" :empty="busy || !loaded ? 'Đang tải…' : `Chưa có ${t('donVi')} nào.`">
        <template #cell-ten="{ row }"><span class="font-medium">{{ row.ten }}</span></template>
        <template #cell-approvers="{ row }">
          <span v-if="!row.approvers.length" class="text-fog">{{ fallback }} duyệt</span>
          <span v-else class="inline-flex min-w-32 flex-wrap items-center gap-1.5 whitespace-normal">
            <template v-for="a in row.approvers" :key="a.id">
              <span>{{ a.name }}</span><UiBadge v-if="!a.enabled" :tone="toneOf('account', a.enabled)">Đã khóa</UiBadge>
            </template>
          </span>
          <UiBadge v-if="row.locked" tone="neutral" class="ml-1.5">Cố định</UiBadge>
          <UiBadge v-if="row.roleMissing" :tone="toneOf('lookup', false)" class="ml-1.5">Thiếu vai trò</UiBadge>
        </template>
        <template #cell-actions="{ row }">
          <UiButton variant="link" :disabled="!!busy" @click="openForm(row)" :aria-label="`Sửa ${row.ten}`">Sửa</UiButton>
        </template>
      </UiTable>
    </UiPanel>
  </div>

  <UiDialog :open="!!editing" :title="`${editing === 'add' ? 'Thêm' : 'Sửa'} ${t('donVi')}`" confirm-label="Lưu" :busy="!!busy"
    @close="editing = null" @confirm="save">
    <div class="flex flex-col gap-3">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiField id="unit-name" :label="`Tên ${t('donVi')}`" required>
        <input id="unit-name" v-model="form.ten" :class="input" required maxlength="100" autocomplete="off" />
      </UiField>
      <UiField v-if="editing === 'add'" id="unit-code" label="Mã" hint="Chữ thường, số và dấu gạch nối; không đổi được sau khi tạo.">
        <input id="unit-code" v-model="form.ma" :class="input" maxlength="40" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="Tự sinh từ tên" autocomplete="off" />
      </UiField>
      <div v-else class="flex flex-col gap-1.5">
        <span class="text-small font-medium">Mã</span>
        <span class="font-mono text-body">{{ form.ma }}</span>
      </div>
      <UiAlert v-if="unit?.roleMissing">Vai trò duyệt chưa có trong hệ thống; chọn {{ t('nguoiDuyet') }} để tạo lại</UiAlert>
      <UiAlert v-if="locked" tone="info">{{ lockReason }}</UiAlert>
      <fieldset class="flex min-w-0 flex-col gap-2">
        <legend class="mb-1 text-small font-medium">{{ T('nguoiDuyet') }}</legend>
        <ul v-if="form.approvers.length" class="flex flex-wrap gap-2" :aria-label="`${T('nguoiDuyet')} đã chọn`">
          <li v-for="a in form.approvers" :key="a.id" class="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-paper py-1 pl-3 pr-1 text-small">
            <span class="min-w-0 wrap-anywhere">{{ a.name }}</span>
            <UiBadge v-if="!a.enabled" :tone="toneOf('account', a.enabled)">Đã khóa</UiBadge>
            <button v-if="!locked" type="button" class="grid size-6 place-items-center rounded-pill text-steel hover:bg-smoke" :aria-label="`Bỏ ${a.name}`" @click="remove(a.id)">×</button>
          </li>
        </ul>
        <small v-else class="text-micro text-fog">Để trống: {{ fallback }} duyệt</small>
        <template v-if="!locked">
          <input id="unit-search" v-model="q" type="search" :class="input" :disabled="full" placeholder="Tìm theo tên hoặc email…" :aria-label="`Tìm ${t('nguoiDuyet')}`" autocomplete="off" @input="lookup.schedule()" />
          <small v-if="full" class="text-micro text-fog">Tối đa {{ MAX_APPROVERS }} {{ t('nguoiDuyet') }}.</small>
          <ul v-if="choices.length && !full" class="flex max-h-44 flex-col overflow-y-auto rounded-input border border-smoke" aria-label="Kết quả tìm kiếm">
            <li v-for="u in choices" :key="u.id" class="border-b border-smoke last:border-b-0">
              <button type="button" class="flex w-full items-center gap-2 px-2.5 py-2 text-left text-body hover:bg-paper disabled:cursor-not-allowed disabled:text-fog"
                :disabled="!u.enabled" @click="add(u)">
                <span class="min-w-0 flex-1 wrap-anywhere">{{ `${u.lastName ?? ''} ${u.firstName ?? ''}`.trim() || u.username }} <span class="font-mono text-micro text-fog">{{ u.username }}</span></span>
                <UiBadge v-if="!u.enabled" :tone="toneOf('account', u.enabled)">Đã khóa</UiBadge>
              </button>
            </li>
          </ul>
        </template>
      </fieldset>
    </div>
  </UiDialog>
</template>
