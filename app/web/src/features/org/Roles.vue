<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Role labels for quan-tri-he-thong (App.vue, and the BFF again): holder counts, add, rename, name roles that have no label. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, watch, onMounted } from 'vue'
import type { RoleAdminResponse, RoleAdminRow } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { t } from '../../core/terms.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'

type RoleFormMode = 'add' | 'edit' | 'name'

defineProps({ busy: String })
const emit = defineEmits(['changed']) // role names are read by other screens too: App.vue loads them again
const run = inject(RUN)!

const rows = ref<RoleAdminRow[]>([])
const unlabeled = ref<string[]>([])
const loaded = ref(false)

const load = () => run('Đang tải…', async () => {
  const answer = await api<RoleAdminResponse>('/role-admin')
  rows.value = answer.rows
  unlabeled.value = answer.unlabeled
  loaded.value = true
})

const columns = [
  { key: 'ten', label: 'Tên hiển thị', primary: true },
  { key: 'phong_ban', label: 'Nhóm' },
  { key: 'holders', label: 'Số người giữ' },
  { key: 'kind', label: 'Loại' },
  { key: 'actions', label: 'Thao tác', actions: true },
]
const unlabeledColumns = [
  { key: 'ma', label: 'Mã vai trò', primary: true },
  { key: 'actions', label: 'Thao tác', actions: true },
]
const unlabeledRows = computed(() => unlabeled.value.map((ma) => ({ ma })))
const kindLabel = (r: RoleAdminRow) => (r.kind === 'unit' ? `Của ${t('donVi')} ${r.phong_ban || r.unit}` : r.kind === 'system' ? 'Hệ thống' : 'Tự tạo')

// --- add / rename / name ---
const form = reactive({ ma: '', ten: '', phong_ban: '' })
const editing = ref<RoleFormMode | null>(null) // 'add' | 'edit' | 'name' | null
const formError = ref('')

function openForm(mode: RoleFormMode, row?: { ma: string; ten?: string; phong_ban?: string }) {
  Object.assign(form, { ma: row?.ma ?? '', ten: row?.ten ?? '', phong_ban: row?.phong_ban ?? '' })
  formError.value = ''
  editing.value = mode
}

const reload = () => { emit('changed'); return load() }
const save = () => run('Đang lưu…', async () => {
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
  toast({ title: adding ? 'Đã thêm vai trò' : 'Đã lưu thay đổi' })
  await reload()
})

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel flush>
      <template #actions>
        <UiButton variant="primary" :disabled="!!busy" @click="openForm('add')">Thêm vai trò</UiButton>
      </template>
      <UiTable :columns="columns" :rows="rows" :page-size="20" :empty="busy || !loaded ? 'Đang tải…' : 'Chưa có vai trò nào.'">
        <template #cell-ten="{ row }"><span class="font-medium">{{ row.ten }}</span></template>
        <template #cell-phong_ban="{ row }">{{ row.phong_ban || '—' }}</template>
        <template #cell-holders="{ row }">{{ row.holders ?? '—' }}</template>
        <template #cell-kind="{ row }"><UiBadge tone="neutral">{{ kindLabel(row) }}</UiBadge></template>
        <template #cell-actions="{ row }">
          <UiButton v-if="row.kind !== 'unit'" variant="quiet" :disabled="!!busy" :aria-label="`Sửa tên ${row.ten}`" @click="openForm('edit', row)">Sửa tên</UiButton>
        </template>
      </UiTable>
    </UiPanel>

    <UiPanel v-if="unlabeled.length" flush title="Chưa có tên hiển thị">
      <UiTable :columns="unlabeledColumns" :rows="unlabeledRows" :page-size="20">
        <template #cell-ma="{ row }"><span class="font-mono">{{ row.ma }}</span></template>
        <template #cell-actions="{ row }">
          <UiButton variant="quiet" :disabled="!!busy" :aria-label="`Đặt tên ${row.ma}`" @click="openForm('name', row)">Đặt tên</UiButton>
        </template>
      </UiTable>
    </UiPanel>
  </div>

  <UiDialog :open="!!editing" :title="editing === 'add' ? 'Thêm vai trò' : editing === 'name' ? 'Đặt tên vai trò' : 'Sửa tên vai trò'" confirm-label="Lưu" :busy="!!busy"
    @close="editing = null" @confirm="save">
    <div class="flex flex-col gap-3">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiField id="role-name" label="Tên hiển thị" required>
        <input id="role-name" v-model="form.ten" :class="input" required maxlength="100" autocomplete="off" />
      </UiField>
      <UiField id="role-group" label="Nhóm" hint="Không bắt buộc; dùng để gom các vai trò cùng nhóm.">
        <input id="role-group" v-model="form.phong_ban" :class="input" maxlength="80" autocomplete="off" />
      </UiField>
      <div v-if="editing !== 'add'" class="flex flex-col gap-1.5">
        <span class="text-small font-medium">Mã</span>
        <span class="font-mono text-body">{{ form.ma }}</span>
      </div>
    </div>
  </UiDialog>
</template>
