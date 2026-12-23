<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One row beside its register: every field, corrected in place; its state; the cases about it; its history. -->
<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import { cell, controlled, lifecycle, showCell, statusOptions, type Entry, type Sheet } from '../../../../server/registers/model.ts'
import { routeOf } from '../../core/router.ts'
import { T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import CellInput from './CellInput.vue'
import ChangeList from './ChangeList.vue'
import DueRow from './DueRow.vue'
import RelatedCases from './RelatedCases.vue'
import type { Send } from './book.ts'
import { cellOf, kept } from './kept.ts'
import { stateTone } from './rows.ts'

const props = defineProps<{ sheet: Sheet; row: string; send: Send; busy: boolean; notice?: Notice }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const entry = computed(() => props.sheet.rows.find((r) => r.id === props.row))
const teams = computed(() => props.sheet.teams ?? [])
const shown = computed(() => props.sheet.fields.flatMap((field, i) => (field.hidden ? [] : [{ field, i, value: entry.value!.fields[i]! }])))
const linked = computed(() => props.sheet.links.find((l) => l.id === entry.value?.linked)?.code)

// What is being corrected: a column, or the code. What was typed is kept until it is saved or given up.
const CODE = -1
const editing = ref<number | null>([CODE, ...props.sheet.fields.keys()].find((i) => kept.has(cellOf(props.row, i))) ?? null)
const before = (i: number) => (i === CODE ? entry.value!.code : typeof entry.value!.fields[i] === 'number' ? showCell(props.sheet.fields[i]!, entry.value!.fields[i]!) : String(entry.value!.fields[i]))
const typed = computed({ get: () => kept.get(cellOf(props.row, editing.value!))?.value ?? before(editing.value!),
  set: (value) => { const at = cellOf(props.row, editing.value!); if (value === before(editing.value!)) kept.delete(at); else kept.set(at, { value }) } })
const error = ref('')
const focus = async (id: string) => { await nextTick(); document.getElementById(id)?.focus() }
function edit(i: number) { stop(); editing.value = i; void focus('cell-value') }
function stop() {
  if (editing.value === null) return
  kept.delete(cellOf(props.row, editing.value))
  const was = editing.value
  editing.value = null
  error.value = ''
  void focus('edit-' + was)
}
const mayEdit = (i: number) => props.sheet.edit && !controlled(props.sheet.fields[i]!)

// The states only move through a decision with a reason.
const deciding = ref<{ column: number; action: string; value?: string } | null>(null)
const reason = ref('')
const steps = (column: number, value: string | number) => {
  const type = props.sheet.fields[column]!.type
  if (!props.sheet.edit) return []
  if (type === 'status') return props.sheet.manage ? statusOptions.filter((s) => s !== value).map((s) => ({ id: s, label: s, action: 'confirm', value: s })) : []
  if (!props.sheet.manage) return value === lifecycle.active ? [{ id: 'request', label: 'Yêu cầu ngừng sử dụng', action: 'request-retirement' }] : []
  return value === lifecycle.pending ? [{ id: 'approve', label: 'Duyệt ngừng sử dụng', action: 'approve-retirement' }, { id: 'decline', label: 'Từ chối, dùng tiếp', action: 'decline-retirement' }] : []
}
function decide(column: number, step: { action: string; value?: string }) { stop(); deciding.value = { column, action: step.action, value: step.value }; reason.value = ''; error.value = ''; void focus('reason') }
const removing = ref(false)

async function perform(body: Record<string, unknown>, done: string, after: () => void) {
  error.value = ''
  try { await props.send(() => ({ id: props.row, ...body })); after(); toast({ title: done }) } catch (e) { error.value = (e as Error).message }
}
function save() {
  if (deciding.value) {
    const { column, action, value } = deciding.value
    if (!reason.value.trim()) { error.value = 'Ghi lý do trước khi lưu.'; return void focus('reason') }
    return perform({ action, column, value, reason: reason.value, confirm: true }, 'Đã lưu trạng thái mới', () => { deciding.value = null; void focus('state-' + column) })
  }
  const i = editing.value
  if (i === null) return
  const now = typed.value.trim()
  if (i !== CODE) { try { cell(props.sheet.fields[i]!, now, teams.value) } catch (e) { error.value = (e as Error).message; return void focus('cell-value') } }
  if (now === before(i)) return stop()
  return perform(i === CODE ? { action: 'code', code: now } : { action: 'edit', column: i, value: now }, 'Đã lưu', stop)
}
// The row goes away with this panel, so it closes first.
const remove = () => perform({ action: 'remove', confirm: true }, `Đã xóa dòng ${entry.value!.code}`, () => emit('close'))
const name = (r: Entry) => { const i = props.sheet.fields.findIndex((f) => f.type === 'text' && !f.hidden); return i >= 0 ? String(r.fields[i]) : '' }
</script>

<template>
  <UiSheet v-if="!entry" open title="Không còn dòng này" @close="emit('close')"><p class="text-body">Dòng này đã được xóa khỏi sổ, hoặc đường dẫn không đúng.</p><template #footer><UiButton variant="primary" @click="emit('close')">Về {{ sheet.name }}</UiButton></template></UiSheet>
  <UiSheet v-else open :title="entry.code" :description="name(entry)" :busy="busy" full @close="emit('close')" @submit="save">
    <ul v-if="notice" class="rounded-card border border-ash"><DueRow :notice="notice" here @done="emit('changed')" /></ul>
    <dl class="divide-y divide-ash border-y border-ash">
      <div class="py-2.5">
        <div v-if="editing === CODE" class="flex flex-col gap-3">
          <UiField id="cell-value" v-slot="{ attrs }" label="Mã" required :error="error"><input id="cell-value" v-bind="attrs" v-model="typed" maxlength="80" :class="input"></UiField>
          <div class="flex gap-2"><UiButton type="submit" size="sm" variant="primary" :loading="busy">Lưu</UiButton><UiButton size="sm" :disabled="busy" @click="stop">Hủy</UiButton></div>
        </div>
        <div v-else class="flex items-start justify-between gap-3">
          <div class="min-w-0"><dt class="text-small text-steel">Mã</dt><dd class="font-semibold wrap-anywhere">{{ entry.code }}</dd></div>
          <UiButton v-if="sheet.manage && sheet.edit" :id="`edit-${CODE}`" variant="quiet" :disabled="busy" aria-label="Sửa mã" @click="edit(CODE)">Sửa</UiButton>
        </div>
      </div>
      <div v-if="sheet.parent" class="py-2.5"><dt class="text-small text-steel">Thuộc về</dt>
        <dd class="wrap-anywhere"><a v-if="linked" :href="routeOf('registerRow', { id: sheet.parent, row: entry.linked })" class="font-semibold text-blue-deep hover:underline">{{ linked }}</a><template v-else>Dòng của sổ bạn chưa được xem</template></dd></div>
      <div v-for="{ field, i, value } in shown" :key="i" class="py-2.5">
        <div v-if="editing === i" class="flex flex-col gap-3">
          <CellInput id="cell-value" v-model="typed" :field="field" :teams="teams" :error="error" long />
          <div class="flex gap-2"><UiButton type="submit" size="sm" variant="primary" :loading="busy">Lưu</UiButton><UiButton size="sm" :disabled="busy" @click="stop">Hủy</UiButton></div>
        </div>
        <template v-else>
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <dt class="text-small text-steel">{{ field.name }}</dt>
              <dd :id="`state-${i}`" tabindex="-1" class="whitespace-pre-line wrap-anywhere focus:outline-none"><UiBadge v-if="controlled(field)" :tone="stateTone(value)">{{ value }}</UiBadge><template v-else>{{ value === '' ? '—' : showCell(field, value, teams) }}</template></dd>
              <p v-if="field.type === 'lifecycle' && value === lifecycle.pending && entry.retirement_reason" class="mt-1 text-small text-steel wrap-anywhere">Lý do yêu cầu: {{ entry.retirement_reason }}</p>
            </div>
            <UiButton v-if="mayEdit(i)" :id="`edit-${i}`" variant="quiet" :disabled="busy" :aria-label="`Sửa ${field.name}`" @click="edit(i)">Sửa</UiButton>
          </div>
          <div v-if="steps(i, value).length && deciding?.column !== i" class="mt-2 flex flex-wrap gap-2">
            <UiButton v-for="s in steps(i, value)" :key="s.id" size="sm" :disabled="busy" @click="decide(i, s)"><span v-if="s.action === 'confirm'">Đổi thành “{{ s.label }}”</span><template v-else>{{ s.label }}</template></UiButton>
          </div>
          <div v-if="deciding?.column === i" class="mt-3 flex flex-col gap-3">
            <p v-if="deciding.action === 'approve-retirement'" class="text-small text-steel">Sau khi duyệt, dòng vẫn nằm trong sổ và không quay lại đang sử dụng được.</p>
            <p v-if="deciding.action === 'request-retirement'" class="text-small text-steel">Chủ sổ sẽ quyết định. Cho đến lúc đó dòng ở trạng thái “{{ lifecycle.pending }}”.</p>
            <UiField id="reason" v-slot="{ attrs }" :label="deciding.value ? `Lý do đổi thành “${deciding.value}”` : 'Lý do'" required :error="error"><input id="reason" v-bind="attrs" v-model="reason" maxlength="250" :class="input"></UiField>
            <div class="flex flex-wrap gap-2"><UiButton id="decide" type="submit" size="sm" variant="primary" :loading="busy">{{ { confirm: 'Đổi trạng thái', 'request-retirement': 'Gửi yêu cầu', 'approve-retirement': 'Duyệt ngừng sử dụng', 'decline-retirement': 'Từ chối, dùng tiếp' }[deciding.action] }}</UiButton><UiButton size="sm" :disabled="busy" @click="deciding = null; error = ''">Hủy</UiButton></div>
          </div>
        </template>
      </div>
    </dl>
    <section aria-labelledby="row-cases"><h3 id="row-cases" class="font-semibold">{{ T('hoSo') }} liên quan</h3><RelatedCases :key="entry.code" :book="sheet.id" :row="entry" /></section>
    <UiDisclosure v-if="sheet.manage" summary="Lịch sử của dòng"><ChangeList :key="sheet.revision" :book="sheet.id" :row="entry.id" :fields="sheet.fields" :teams="teams" /></UiDisclosure>
    <template v-if="sheet.manage && sheet.edit">
      <div v-if="removing" id="remove-ask" class="flex flex-col gap-3 rounded-card border border-red/40 bg-red-tint p-3.5">
        <p>Xóa hẳn dòng {{ entry.code }}? Không lấy lại được.</p>
        <UiAlert v-if="error && editing === null && !deciding" tone="error">{{ error }}</UiAlert>
        <div class="flex flex-wrap gap-2"><UiButton id="remove-keep" size="sm" :disabled="busy" @click="removing = false; error = ''; focus('remove-row')">Giữ lại</UiButton><UiButton size="sm" variant="danger" :loading="busy" @click="remove">Xóa dòng</UiButton></div>
      </div>
      <UiButton v-else id="remove-row" variant="quiet-danger" icon="trash-2" class="self-start" :disabled="busy" @click="stop(); deciding = null; removing = true; focus('remove-keep')">Xóa dòng</UiButton>
    </template>
  </UiSheet>
</template>
