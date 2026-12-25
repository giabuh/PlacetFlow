<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The roles, below "Người và đơn vị": who holds each, add, rename, name roles that have no name yet. For quan-tri-he-thong
     (App.vue, and the BFF again). -->
<script setup lang="ts">
import { ref, reactive, computed, inject, nextTick, watch, onMounted } from 'vue'
import type { RoleAdminResponse, RoleAdminRow, UnitsResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { pages, pagesOfRole } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { t, T } from '../../core/terms.ts'
import { FULL, FULL_ROLE, isAdminRight } from './people.ts'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSelect from '../../ui/UiSelect.vue'

type RoleFormMode = 'add' | 'edit' | 'name'

defineProps<{ busy?: string }>()
const emit = defineEmits<{ changed: [] }>() // role names are read by other screens too: App.vue loads them again
const run = inject(RUN)!

const rows = ref<RoleAdminRow[]>([])
const unlabeled = ref<string[]>([])
const units = ref<string[]>([])
const loaded = ref(false)
const failed = ref('')

const load = () => run('Đang tải…', async () => {
  try {
    const [answer, known] = await Promise.all([api<RoleAdminResponse>('/role-admin'), api<UnitsResponse>('/units')])
    units.value = known.rows.map((u) => u.ten)
    rows.value = answer.rows
    unlabeled.value = answer.unlabeled
    loaded.value = true
    failed.value = ''
  } catch (e) { failed.value = (e as Error).message }
})

const columns = computed(() => [
  { key: 'ten', label: 'Vai trò', primary: true },
  { key: 'holders', label: 'Người giữ' },
  { key: 'actions', label: 'Thao tác', actions: true },
])
// Why a role is there, when its name alone does not say it.
const about = (r: RoleAdminRow) => (r.kind === 'unit' ? `Nhóm duyệt của ${r.phong_ban || r.unit}, đổi tên cùng ${t('donVi')} đó` : isAdminRight(r.ma) || r.ma === FULL_ROLE ? 'Quyền quản trị' : r.phong_ban !== r.ten ? r.phong_ban : '')

// What it lets somebody do, from the menu and from the processes in use.
const SOME = 3
function does(r: RoleAdminRow): string {
  if (r.ma === FULL_ROLE) return FULL.opens
  const opened = pagesOfRole(r.ma, { reviewer: !!r.phong_ban, head: r.kind === 'unit' })
  const steps = r.steps ?? []
  const said = [
    r.kind === 'unit' && `Duyệt ${t('deNghi')} của ${r.phong_ban || r.unit} ở các bước dành cho người đứng đầu ${t('donVi')}.`,
    steps.length > 0 && `Làm bước ${steps.slice(0, SOME).map((s) => `${s.step} (${s.process})`).join(', ')}${steps.length > SOME ? ` và ${steps.length - SOME} bước khác` : ''}.`,
    opened.length > 0 && `Mở được ${opened.join(', ')}.`,
    !r.steps && 'Chưa đọc được các bước giao cho vai trò này.',
  ].filter(Boolean)
  return said.length ? said.join(' ') : `Chỉ dùng các trang chung. Chưa có bước nào trong ${t('quyTrinh')} giao cho vai trò này.`
}

// --- add / rename / name ---
const form = reactive({ ma: '', ten: '', phong_ban: '' })
const editing = ref<RoleFormMode | null>(null)
// The group of a role may be a name that is no unit (any longer): only the role that has it keeps the choice.
const own = ref('')
const groups = computed(() => [{ value: '', label: `Không thuộc ${t('donVi')} nào` }, ...[...new Set([...own.value ? [own.value] : [], ...units.value])].map((ten) => ({ value: ten, label: ten }))])
const formError = ref('')
const missing = ref('')

function openForm(mode: RoleFormMode, row?: { ma: string; ten?: string; phong_ban?: string }) {
  Object.assign(form, { ma: row?.ma ?? '', ten: row?.ten ?? '', phong_ban: row?.phong_ban ?? '' })
  own.value = form.phong_ban
  formError.value = missing.value = ''
  editing.value = mode
}

const reload = () => { emit('changed'); return load() }
function save() {
  missing.value = form.ten.trim() ? '' : 'Nhập tên vai trò.'
  if (missing.value) return nextTick(() => document.getElementById('role-name')?.focus())
  return run('Đang lưu…', async () => {
    const adding = editing.value === 'add'
    const body = { ten: form.ten.trim(), phong_ban: form.phong_ban.trim() }
    try {
      await (adding ? api('/role-admin', { method: 'POST', body }) : api(`/role-admin/${encodeURIComponent(form.ma)}`, { method: 'PUT', body }))
    } catch (e) {
      formError.value = (e as Error).message
      if ((e as ApiError).status === 404) await reload() // the role is gone: show what is there now
      return
    }
    editing.value = null
    toast(adding ? { title: `Đã thêm vai trò ${body.ten}`, message: 'Giao vai trò này khi mở từng người trong danh sách.' } : { title: `Đã lưu ${body.ten}` })
    await reload()
  })
}

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader title="Vai trò" :description="pages().roles.desc" :back="{ label: pages().users.title, href: routeOf('users') }">
      <template #actions><UiButton id="role-add" variant="primary" icon="plus" :disabled="!!busy" @click="openForm('add')">Thêm vai trò</UiButton></template>
    </UiPageHeader>
    <UiAlert v-if="failed" tone="error">Chưa tải được danh sách vai trò: {{ failed }}<template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template></UiAlert>
    <UiPanel v-if="loaded || !failed" flush>
      <UiTable :columns="columns" :rows="rows" row-key="ma" :page-size="50" :search="(r) => [r.ten, r.phong_ban]" search-label="Tìm vai trò" :empty="loaded ? 'Chưa có vai trò nào.' : 'Đang tải…'">
        <template #cell-ten="{ row }"><span class="font-semibold">{{ row.ten }}</span><span v-if="about(row)" class="block text-small text-fog">{{ about(row) }}</span><span class="block text-small text-steel">{{ does(row) }}</span></template>
        <template #cell-holders="{ row }">
          <a v-if="row.holders" :href="routeOf('users', {}, { 'vai-tro': row.ma })" class="font-medium text-blue hover:underline">{{ row.holders }} người</a>
          <span v-else class="text-fog">{{ row.holders === null ? 'Chưa đếm được' : 'Chưa có ai' }}</span>
        </template>
        <template #cell-actions="{ row }"><UiButton v-if="row.kind !== 'unit'" variant="quiet" :disabled="!!busy" :aria-label="`Đổi tên ${row.ten}`" @click="openForm('edit', row)">Đổi tên</UiButton></template>
      </UiTable>
    </UiPanel>

    <UiPanel v-if="unlabeled.length" id="roles-unnamed" flush title="Vai trò chưa có tên" description="Có trong hệ thống nhưng đang hiện bằng mã. Đặt tên để mọi người đọc hiểu.">
      <ul class="divide-y divide-ash">
        <UiRow v-for="ma in unlabeled" :key="ma"><template #title><span class="font-mono">{{ ma }}</span></template><template #action><UiButton size="sm" :disabled="!!busy" :aria-label="`Đặt tên ${ma}`" @click="openForm('name', { ma })">Đặt tên</UiButton></template></UiRow>
      </ul>
    </UiPanel>
  </div>

  <UiDialog :open="!!editing" :title="editing === 'add' ? 'Thêm vai trò' : editing === 'name' ? `Đặt tên cho ${form.ma}` : 'Đổi tên vai trò'" :confirm-label="editing === 'add' ? 'Thêm vai trò' : 'Lưu'" :busy="!!busy" @close="editing = null" @confirm="save">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiField id="role-name" v-slot="{ attrs }" label="Tên vai trò" required :error="missing"><input id="role-name" v-bind="attrs" v-model="form.ten" :class="input" maxlength="100" autocomplete="off" placeholder="ví dụ Thủ quỹ" /></UiField>
      <UiField id="role-group" :label="T('donVi')" :hint="`Có ${t('donVi')} thì người giữ vai trò này cùng duyệt cho ${t('donVi')} đó. Không có thì họ chỉ gửi ${t('deNghi')}.`"><UiSelect id="role-group" v-model="form.phong_ban" :options="groups" /></UiField>
    </div>
  </UiDialog>
</template>
