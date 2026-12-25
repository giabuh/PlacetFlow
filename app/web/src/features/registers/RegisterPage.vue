<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One register: its rows, one row beside them, and what its owner does with the register itself. -->
<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import { daysLate } from '../../../../server/registers/inspection-list.ts'
import { teamsOf, unitTeam } from '../../../../server/registers/model.ts'
import { today } from '../../../../server/workflow/day.ts'
import type { ApiError } from '../../core/api-error.ts'
import { number } from '../../core/format.ts'
import { NAVIGATE, ROUTE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiField from '../../ui/UiField.vue'
import UiMenu from '../../ui/UiMenu.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiPanel from '../../ui/UiPanel.vue'
import AddRow from './AddRow.vue'
import ColumnsSheet from './ColumnsSheet.vue'
import DueList from './DueList.vue'
import RegisterHub from './RegisterHub.vue'
import RegisterHistory from './RegisterHistory.vue'
import RegisterViews from './RegisterViews.vue'
import Reminders from './Reminders.vue'
import RowPanel from './RowPanel.vue'
import ShareSheet from './ShareSheet.vue'
import { useBook } from './book.ts'
import { importOf, kept } from './kept.ts'
import { sharedWords } from './share.ts'

const props = defineProps<{ id: string; row?: string; roles: RoleCatalogItem[]; own?: string[]; dues: Notice[] }>()
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE)!
const { sheet, failed, gone, busy, load, send } = useBook(props.id)
const teams = computed(() => [...teamsOf(props.roles), ...(sheet.value?.units ?? []).map(unitTeam)])
const teamName = (id: string) => teams.value.find((x) => x.id === id)?.name ?? id
const mine = computed(() => props.dues.filter((n) => n.book === props.id))
const lateRows = computed(() => mine.value.filter((n) => daysLate(n.due, today()) > 0).length)
const reminders = ref<InstanceType<typeof Reminders> | null>(null)

// Who sees it, in words: the owner reads it under the name of the register.
const shared = computed(() => {
  const s = sheet.value
  if (!s) return ''
  if (s.retired) return 'Đã ngừng dùng. Chỉ bạn thấy sổ này.'
  if (!s.manage) return s.edit ? 'Bạn được xem và sửa.' : 'Bạn chỉ xem.'
  return (sharedWords(s, teamName) || 'Chỉ bạn thấy sổ này') + '.'
})
const about = computed(() => (sheet.value ? `${number(sheet.value.rows.length)} dòng. ${shared.value}${reminders.value?.line ? ` ${reminders.value.line}` : ''}` : ''))
const waiting = computed(() => { const k = kept.get(importOf(props.id)); return !!(k?.pasted || k?.text?.trim()) })

type Task = 'add' | 'share' | 'columns' | 'rename' | 'reminders' | 'retire' | 'history' | ''
const task = ref<Task>('')
const error = ref('')
const name = ref('')
const told = ref<{ lines: string[]; alone: boolean } | null>(null) // who sees it, right after sharing
const wantDay = ref(false) // and a day among them
const wantDue = ref(false) // the columns are opened to add what a reminder needs
const hub = ref<InstanceType<typeof RegisterHub> | null>(null)
const open = (what: Task) => { error.value = ''; told.value = null; wantDue.value = wantDay.value = false; if (what === 'rename') name.value = sheet.value!.name; task.value = what }
const items = computed(() => {
  const s = sheet.value
  if (!s) return []
  return [
    ...s.edit ? [{ id: 'import', label: 'Nhập từ Excel' }] : [],
    ...s.manage && !s.retired ? [{ id: 'reminders', label: 'Nhắc đến hạn' }, { id: 'columns', label: 'Sửa cột' }, { id: 'rename', label: 'Đổi tên sổ' }] : [],
    ...s.manage ? [{ id: 'history', label: 'Lịch sử thay đổi' }, ...s.head ? [] : [{ id: 'save-template', label: 'Lưu làm mẫu…' }]] : [],
    ...s.manage && !s.retired && s.template ? [{ id: 'update-template', label: 'Cập nhật từ mẫu mới…' }, { id: 'detach', label: 'Ngừng nhận cập nhật từ mẫu' }] : [],
    ...s.manage && !s.retired && s.canRestore ? [{ id: 'restore-template', label: 'Khôi phục mẫu trước' }] : [],
    ...s.manage && !s.retired ? [{ id: 'retire', label: 'Ngừng dùng sổ', danger: true }] : [],
  ]
})
function choose(id: string) {
  if (id === 'import') return navigate('registerImport', { id: props.id })
  if (id === 'save-template') return hub.value?.save()
  if (id === 'update-template') return hub.value?.update()
  if (id === 'detach' || id === 'restore-template') return hub.value?.ask(id)
  open(id as Task)
}
const words = (e: unknown) => ((e as ApiError).body?.code === 'open' ? `Còn ${t('quyTrinh')} đang ghi vào sổ. Mở “Chia sẻ”, ngừng cho phép từng ${t('quyTrinh')}, rồi làm lại.` : (e as Error).message)
async function perform(body: Record<string, unknown>, done: string) {
  error.value = ''
  try { await send(() => body); task.value = ''; toast({ title: done }) } catch (e) { error.value = words(e) }
}
const toRow = (row?: string) => navigate(row ? 'registerRow' : 'register', { id: props.id, ...(row && { row }) }, route.value.query)
</script>

<template>
  <div class="flex flex-col gap-5">
    <UiPageHeader :title="sheet?.name ?? 'Sổ dữ liệu'" :description="about" :back="{ label: 'Sổ dữ liệu', href: routeOf('registers') }">
      <template v-if="sheet?.retired" #status><UiBadge>Đã ngừng dùng</UiBadge></template>
      <template v-if="sheet && (items.length || sheet.edit)" #actions>
        <UiMenu v-if="items.length" id="register-menu" label="Thao tác khác với sổ" :items="items" :disabled="busy" @pick="choose" />
        <UiButton v-if="sheet.manage && !sheet.retired" id="share" icon="users" @click="open('share')">Chia sẻ</UiButton>
        <UiButton v-if="sheet.edit && sheet.rows.length" id="add-row" variant="primary" icon="plus" @click="open('add')">Thêm dòng</UiButton>
        <UiButton v-if="sheet.retired" id="reopen" variant="primary" :loading="busy" @click="perform({ action: 'reopen', confirm: true }, 'Sổ đã dùng lại được')">Dùng lại sổ</UiButton>
      </template>
    </UiPageHeader>
    <UiAlert v-if="error && !task" tone="error">{{ error }}</UiAlert>
    <UiAlert v-if="failed && !gone" tone="error">Chưa {{ sheet ? 'cập nhật' : 'tải' }} được sổ: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <UiPanel v-if="gone"><UiEmpty icon="lock" title="Không mở được sổ này" text="Sổ không còn dùng nữa, hoặc chủ sổ chưa chia sẻ cho nhóm của bạn."><template #action><UiButton :href="routeOf('registers')">Về Sổ dữ liệu</UiButton></template></UiEmpty></UiPanel>
    <p v-else-if="!sheet && !failed" role="status" class="text-steel">Đang tải sổ…</p>

    <template v-if="sheet">
      <UiAlert v-if="told" id="share-result" :tone="told.alone ? 'wait' : 'good'">
        <p class="font-semibold">{{ told.alone ? 'Đã lưu, nhưng chưa có ai khác xem được sổ này' : `Đã chia sẻ ${sheet.name}` }}</p>
        <p v-for="line in told.lines" :key="line">{{ line }}</p>
        <p v-if="!told.alone && sheet.units?.length">Khi duyệt {{ t('deNghi') }} của {{ t('donVi') }} bạn, ai xem được sổ sẽ thấy sổ ở mục “Dữ liệu đối chiếu”.</p>
      </UiAlert>
      <UiAlert v-if="waiting && sheet.edit" id="import-waiting" tone="info">Bạn đang nhập dở một bảng vào sổ này.<template #action><UiButton size="sm" :href="routeOf('registerImport', { id })">Nhập tiếp</UiButton></template></UiAlert>
      <DueList id="register-dues" :title="`${mine.length} dòng chờ bạn kiểm tra${lateRows ? `, ${lateRows} dòng quá hạn` : ''}`" :dues="mine" here @done="load" />
      <Reminders v-if="sheet.manage && !sheet.retired" ref="reminders" :own="own ?? []" :sheet="sheet" :teams="teams" :open="task === 'reminders'" :send="send" @open="open('reminders')" @close="task = ''" @columns="(date) => { open('columns'); wantDue = true; wantDay = date }" @row="(row) => { task = ''; toRow(row) }" />
      <RegisterViews v-if="sheet.rows.length" :sheet="sheet" :dues="mine" />
      <UiPanel v-else>
        <UiEmpty icon="table" title="Sổ chưa có dòng nào" :text="sheet.edit ? 'Dán bảng từ Excel để nhập nhiều dòng một lần, hoặc thêm từng dòng.' : 'Chủ sổ chưa nhập dữ liệu.'">
          <template v-if="sheet.edit" #action><UiButton id="import-first" variant="primary" :href="routeOf('registerImport', { id })">Nhập từ Excel</UiButton><UiButton id="add-row" @click="open('add')">Thêm một dòng</UiButton></template>
        </UiEmpty>
      </UiPanel>

      <RowPanel v-if="row" :key="row" :sheet="sheet" :row="row" :send="send" :busy="busy" :notice="mine.find((n) => n.item === row)" @close="toRow()" @changed="load" />
      <AddRow :open="task === 'add'" :sheet="sheet" :send="send" :busy="busy" @close="task = ''" @row="(id) => { task = ''; toRow(id) }" />
      <ShareSheet v-if="sheet.manage && task === 'share'" :sheet="sheet" :teams="teams" :roles="roles" :own="own ?? []" :send="send" :busy="busy" @close="task = ''" @shared="(lines, alone) => { told = { lines, alone } }" />
      <ColumnsSheet v-if="sheet.manage && task === 'columns'" :sheet="sheet" :send="send" :busy="busy" :due="wantDue" :date="wantDay" @close="task = ''" @reminders="open('reminders')" />
      <RegisterHistory v-if="sheet.manage && task === 'history'" :sheet="sheet" :teams="teams" @close="task = ''" />
      <RegisterHub v-if="sheet.manage" ref="hub" :sheet="sheet" @changed="load" />
      <UiDialog :open="task === 'rename'" title="Đổi tên sổ" confirm-label="Lưu" :busy="busy" :confirm-disabled="!name.trim() || name.trim() === sheet.name" @close="task = ''" @confirm="perform({ action: 'rename', name }, 'Đã đổi tên sổ')">
        <UiField id="rename" v-slot="{ attrs }" label="Tên sổ" :error="error"><input id="rename" v-bind="attrs" v-model="name" maxlength="80" :class="input"></UiField>
      </UiDialog>
      <UiDialog :open="task === 'retire'" title="Ngừng dùng sổ này?" confirm-label="Ngừng dùng sổ" cancel-label="Giữ lại" danger :busy="busy" @close="task = ''" @confirm="perform({ action: 'retire', confirm: true }, `Đã ngừng dùng ${sheet.name}`)">
        <p class="text-body text-steel">Mọi người sẽ không còn thấy “{{ sheet.name }}” và lời nhắc của sổ dừng lại. Các dòng vẫn còn nguyên. Bạn mở lại được bất cứ lúc nào ở cuối trang Sổ dữ liệu.</p>
        <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      </UiDialog>
    </template>
  </div>
</template>
