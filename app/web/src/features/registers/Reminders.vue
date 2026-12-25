<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Nhắc đến hạn": which group is told when which day comes, at what time. On the page it is one line, only when rows need the owner. -->
<script setup lang="ts">
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue'
import { UNIT, unitTeam, type Sheet, type Team } from '../../../../server/registers/model.ts'
import type { Rule } from '../../../../server/registers/automation.ts'
import { dueColumn, inspectionList, LEADS, teamColumn } from '../../../../server/registers/inspection-list.ts'
import { showDay } from '../../../../server/workflow/day.ts'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { newId } from '../../core/id.ts'
import { REFRESH } from '../../core/run.ts'
import { input } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import UiTime from '../../ui/UiTime.vue'
import type { Send } from './book.ts'
import { ownName } from './share.ts'

const props = defineProps<{ sheet: Sheet; teams: Team[]; own: string[]; open: boolean; send: Send }>()
const emit = defineEmits<{ open: []; close: []; columns: [date: boolean]; row: [id: string] }>()
const refresh = inject(REFRESH, undefined)
type Exception = { item: string; code: string; due: string; version: number }
type Run = { origin: string; finished_at: string; result: { due: number; created: number; unmatched: number } }
type Settings = { exceptions?: Exception[]; version: number; config: Rule | null; history?: Run[] }
const ZONE = 'Asia/Ho_Chi_Minh'
const ORIGINS: Record<string, string> = { recovery: 'Nhắc lại', manual: 'Bấm nhắc ngay', api: 'API', webhook: 'Webhook', plugin: 'Tiện ích mở rộng', data: 'Khi sửa dữ liệu', workflow: 'Khi ngừng sử dụng', schedule: 'Hằng ngày' }
const url = `/registers/${props.sheet.id}/inspection`

const current = ref<Settings>()
const failed = ref('')
async function load() {
  try { current.value = await api<Settings>(url); failed.value = '' } catch (e) { failed.value = (e as Error).message }
}
onMounted(load)
watch(() => props.sheet.revision, load)
const exceptions = computed(() => current.value?.exceptions ?? [])

const pick = (is: typeof dueColumn) => props.sheet.fields.flatMap((f, i) => (is(f) ? [{ value: i, label: f.name }] : []))
const dates = computed(() => pick(dueColumn))
// A text column is only offered while it is the one in use: it holds group codes from before there were team columns.
const groups = computed(() => pick((f) => teamColumn(f) && (f.type === 'team' || props.sheet.fields.indexOf(f) === current.value?.config?.team || (props.sheet.template?.kind === 'automation' && props.sheet.fields.indexOf(f) === props.sheet.template.inspection.team))))
const ready = computed(() => dates.value.length > 0 && groups.value.length > 0)

// '': nobody has said yet which day counts. The day something was done is a date as well.
const due = ref<number | ''>(''), before = ref(0), undated = ref('')
const team = ref(0), time = ref('08:00'), onEdit = ref(true), onRetire = ref(true), daily = ref(true)
const apiClient = ref(''), hookClient = ref(''), plugin = ref(''), pluginVersion = ref('')
const busy = ref(false)
const error = ref('')
function fill() {
  const config = current.value?.config, preset = props.sheet.template?.kind === 'automation' ? props.sheet.template.inspection : null
  due.value = config?.due ?? preset?.due ?? ''
  before.value = config?.before ?? 0
  undated.value = ''
  team.value = config?.team ?? preset?.team ?? groups.value[0]?.value ?? 0
  time.value = config?.schedule?.time ?? '08:00'
  daily.value = config ? !!config.schedule : true
  onEdit.value = config?.data ?? true
  onRetire.value = config?.workflow ?? true
  apiClient.value = config?.api ?? ''
  hookClient.value = config?.webhook ?? ''
  plugin.value = config?.plugin?.id ?? ''
  pluginVersion.value = config?.plugin?.version ?? ''
  error.value = ''
}
watch([() => props.open, () => current.value?.version, ready], ([open]) => { if (open) fill() }, { immediate: true })
const zone = computed(() => current.value?.config?.schedule?.zone ?? ZONE)
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: zone.value, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const clock = () => new Intl.DateTimeFormat('en-GB', { timeZone: zone.value, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
const preview = computed(() => {
  if (!ready.value || due.value === '' || !dates.value.some((d) => d.value === due.value) || !groups.value.some((g) => g.value === team.value)) return null
  return inspectionList(props.sheet, { due: due.value, team: team.value, before: before.value }, day())
})
const name = (id: string | undefined) => props.teams.find((x) => x.id === id)?.name ?? id ?? ''
const typed = computed(() => props.sheet.fields[team.value]?.type === 'team')
const unmatched = computed(() => preview.value?.results.filter((r) => r.status === 'unmatched').length ?? 0)
const early = (n: number) => (n ? `Trước ${n} ngày` : 'Đúng ngày')
const leads = LEADS.map((n) => ({ value: n, label: early(n) }))
// In one quiet line, for the header of the register.
const when = (c: Rule) => [c.schedule && `lúc ${c.schedule.time}`, `${c.before ? `${c.before} ngày trước ngày` : 'khi đến ngày'} trong cột “${props.sheet.fields[c.due]?.name}”`].filter(Boolean).join(', ')
const line = computed(() => (current.value?.config ? `Đang nhắc nhóm phụ trách ${when(current.value.config)}.` : ''))
defineExpose({ line })
const blank = computed(() => (typed.value ? props.sheet.rows.filter((r) => r.fields[team.value] === '').length : 0))
// Told only when they may read the register, which the list of groups cannot say for somebody who is in several.
const outside = computed(() => [...new Set((typed.value ? props.sheet.rows : []).map((r) => String(r.fields[team.value])).filter((id) => id && !props.sheet.readers?.includes(id) && id !== props.sheet.editor && id !== UNIT + props.sheet.unit))].map(name))

async function perform(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await work() } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
const run = async () => {
  const result = await api<{ created: number; due: number; unmatched: number }>(url + '/manual', { method: 'POST', body: { day: day(), occurrence: newId() } })
  await Promise.all([load(), refresh?.()])
  return result
}
const runNow = () => perform(async () => {
  const { due: found, created, unmatched } = await run()
  toast({ title: found ? `${found} dòng đến hạn, ${created} dòng vừa được nhắc` : 'Hôm nay chưa có dòng nào đến hạn', message: unmatched ? `${unmatched} dòng chưa có nhóm phụ trách.` : '' })
})
const save = () => perform(async () => {
  if (!ready.value) return
  if (due.value === '') { undated.value = 'Chọn cột ghi ngày cần nhắc.'; document.getElementById('inspection-date')?.focus(); return }
  if (!!plugin.value.trim() !== !!pluginVersion.value.trim()) throw new Error('Nhập cả mã và phiên bản tiện ích, hoặc để trống cả hai.')
  const config: Rule = { due: due.value, ...(before.value && { before: before.value }), team: team.value, data: onEdit.value, workflow: onRetire.value && props.sheet.fields.some((f) => f.type === 'lifecycle'),
    api: apiClient.value.trim() || null, webhook: hookClient.value.trim() || null, plugin: plugin.value.trim() ? { id: plugin.value.trim(), version: pluginVersion.value.trim() } : null,
    schedule: daily.value ? { time: time.value, zone: zone.value } : null }
  const saved = await api<Settings>(url, { method: 'POST', body: { version: current.value!.version, config } })
  current.value = { ...current.value, ...saved }
  // The time of today has passed, so what is already due would wait until tomorrow.
  const now = preview.value!.ready.length > 0 && daily.value && clock() >= time.value
  if (now) await run()
  toast({ title: 'Đã lưu cách nhắc', message: [now && `Đã nhắc ${preview.value!.ready.length} dòng.`, line.value].filter(Boolean).join(' ') })
  emit('close')
})
const stop = () => perform(async () => {
  const saved = await api<Settings>(url, { method: 'POST', body: { version: current.value!.version, config: null } })
  current.value = { ...saved, exceptions: [], history: current.value?.history }
  await refresh?.()
  toast({ title: 'Đã tắt nhắc đến hạn' })
  emit('close')
})
// Kept on the server as a rule without a reminder, so it is not asked again.
const decline = () => perform(async () => {
  current.value = { ...current.value, ...await api<Settings>(url, { method: 'POST', body: { version: current.value!.version, config: null } }) }
  toast({ title: 'Sổ này không nhắc đến hạn', message: 'Muốn bật sau này, mở “Nhắc đến hạn” trong các thao tác của sổ.' })
})
const skip = (x: Exception) => perform(async () => {
  await api(url + '/resolve', { method: 'POST', body: { item: x.item, day: x.due, version: x.version, revision: props.sheet.revision, action: 'skip' } })
  await load()
  toast({ title: `Bỏ qua ${x.code} kỳ này` })
})
const everybody = ref('')
// The head of a unit gives rows to everybody in it, or to whoever heads it. A register is open to one unit.
const mine = computed(() => (props.sheet.units ?? []).filter((u) => !props.sheet.unit || u.id === props.sheet.unit).map(unitTeam))
const receivers = computed(() => [...mine.value, ...props.teams.filter((x) => !x.id.startsWith(UNIT) && (!props.sheet.head || props.sheet.units!.some((u) => u.head === x.id)))].map((x) => ({ value: x.id, label: ownName(x, props.own) })))
const opens = computed(() => everybody.value.startsWith(UNIT) && everybody.value !== UNIT + props.sheet.unit)
const assign = () => perform(async () => {
  const count = blank.value, opened = opens.value, to = name(everybody.value)
  // Only who may read the register is reminded; the hint under the choice has said so.
  if (opens.value) await props.send(({ readers, editor }) => ({ action: 'share', readers, editor, unit: everybody.value.slice(UNIT.length), unit_edit: false }))
  await props.send(() => ({ action: 'fill', column: team.value, value: everybody.value }))
  toast({ title: `Đã giao ${count} dòng cho ${to}`, message: opened ? `${to} giờ cũng xem được sổ này.` : '' })
  everybody.value = ''
  if (current.value?.config) await run()
  // The choice is gone with the blank rows; what is left to do is to save.
  await nextTick()
  document.getElementById('save-reminder')?.focus()
})
</script>

<template>
  <UiAlert v-if="exceptions.length" id="reminder-problems" tone="wait">{{ exceptions.length }} dòng cần nhắc mà chưa có nhóm phụ trách, nên chưa nhắc được ai.<template #action><UiButton size="sm" @click="emit('open')">Xem</UiButton></template></UiAlert>
  <UiAlert v-else-if="current?.version === 0 && dates.length" id="reminder-off"><span class="font-semibold">Sổ có ngày cần nhắc không?</span> Ví dụ ngày hết hạn, ngày kiểm tra tới. Chưa bật thì chưa ai được nhắc.<p v-if="error && !open" role="alert" class="text-red-deep">{{ error }}</p>
    <template #action><UiButton size="sm" variant="quiet" :disabled="busy" @click="decline">Không cần nhắc</UiButton><UiButton id="reminder-on" size="sm" :disabled="busy" @click="emit('open')">Bật nhắc</UiButton></template></UiAlert>
  <UiSheet :open="open" title="Nhắc đến hạn" description="Dòng đến hạn hiện ở Trang chính của nhóm phụ trách, với nút “Đã kiểm tra”." :busy="busy" full @close="emit('close')" @submit="save">
    <UiAlert v-if="failed" tone="error">Chưa tải được cách nhắc: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
    <p v-else-if="!current" role="status" class="text-steel">Đang tải…</p>
    <template v-else-if="!ready">
      <p>Để nhắc được, sổ cần {{ dates.length ? '' : 'một cột ghi ngày đến hạn và ' }}một cột ghi nhóm nào lo dòng đó.</p>
      <UiButton id="reminder-columns" variant="primary" class="self-start" @click="emit('columns', false)">Thêm cột còn thiếu</UiButton>
    </template>
    <template v-else>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiField id="inspection-team" label="Nhắc ai?"><UiSelect id="inspection-team" v-model="team" :options="groups" /></UiField>
      <div class="flex flex-col items-start gap-1">
        <UiField id="inspection-date" class="w-full" label="Ngày cần nhắc ghi ở cột nào?" hint="Ngày hết hạn hoặc ngày phải làm lần tới, không phải ngày đã làm." :error="undated"><UiSelect id="inspection-date" v-model="due" :options="dates" placeholder="Chọn cột ngày" :invalid="!!undated" @update:model-value="undated = ''" /></UiField>
        <UiButton v-if="due === ''" id="reminder-date-column" variant="quiet" size="sm" @click="emit('columns', true)">Sổ chưa có cột như vậy, thêm cột</UiButton>
      </div>
      <UiField id="inspection-before" label="Nhắc trước"><UiSelect id="inspection-before" v-model="before" :options="leads" /></UiField>
      <UiField v-if="daily" id="inspection-time" label="Lúc mấy giờ mỗi ngày?"><UiTime id="inspection-time" v-model="time" /></UiField>
      <div v-if="preview" id="reminder-preview" class="flex flex-col gap-2 rounded-md bg-paper px-3.5 py-3">
        <p v-if="preview.ready.length || !unmatched">{{ preview.ready.length ? `Hôm nay sẽ nhắc ${preview.ready.length} dòng.` : 'Hôm nay chưa có dòng nào cần nhắc.' }}</p>
        <p v-if="unmatched" id="reminder-unmatched">{{ unmatched }} dòng cần nhắc nhưng chưa có nhóm phụ trách.</p>
        <p v-if="outside.length" class="text-small text-steel wrap-anywhere">Ngoài bạn, người của {{ outside.slice(0, 3).join(', ') }}{{ outside.length > 3 ? ' và nhóm khác' : '' }} chỉ thấy lời nhắc khi cũng xem được sổ này. Cho họ xem ở “Chia sẻ”.</p>
      </div>
      <div v-if="blank" id="reminder-blank" class="flex flex-col gap-3 rounded-card border border-ash p-3.5">
        <UiField id="everybody" :label="`${blank} dòng chưa có nhóm phụ trách. Giao tất cả cho`" :hint="opens ? `${name(everybody)} cũng sẽ xem được sổ này.` : ''"><UiSelect id="everybody" v-model="everybody" placeholder="Chọn nhóm" :options="receivers" /></UiField>
        <UiButton class="self-start" :disabled="!everybody || busy" @click="assign">Giao {{ blank }} dòng</UiButton>
      </div>
      <UiDisclosure v-if="exceptions.length" :summary="`${exceptions.length} dòng chưa nhắc được ai`" open>
        <ul class="divide-y divide-ash">
          <li v-for="x in exceptions" :key="x.item" class="flex flex-wrap items-center justify-between gap-2 py-2">
            <button type="button" class="cursor-pointer text-left font-semibold text-blue-deep wrap-anywhere hover:underline" @click="emit('row', x.item)">{{ x.code }} · {{ showDay(x.due) }}</button>
            <UiButton variant="quiet" :disabled="busy" @click="skip(x)">Bỏ qua kỳ này</UiButton>
          </li>
        </ul>
        <p class="text-small text-steel">Mở từng dòng để chọn nhóm phụ trách.</p>
      </UiDisclosure>
      <UiDisclosure summary="Chi tiết kỹ thuật">
        <div class="flex flex-col gap-3">
          <label class="flex items-center gap-2"><input id="reminder-daily" v-model="daily" type="checkbox">Kiểm tra mỗi ngày</label>
          <label class="flex items-center gap-2"><input v-model="onEdit" type="checkbox">Kiểm tra ngay khi nhập hoặc sửa dữ liệu</label>
          <label v-if="sheet.fields.some((f) => f.type === 'lifecycle')" class="flex items-center gap-2"><input v-model="onRetire" type="checkbox">Kiểm tra ngay khi có dòng ngừng sử dụng</label>
          <UiField id="inspection-api" label="Mã ứng dụng được gọi API" hint="Để trống để tắt. Tài khoản gọi cần có quyền sửa sổ."><input id="inspection-api" v-model="apiClient" :class="input" maxlength="96"></UiField>
          <UiField id="inspection-hook" label="Mã ứng dụng được gửi webhook"><input id="inspection-hook" v-model="hookClient" :class="input" maxlength="96"></UiField>
          <UiField id="inspection-plugin" label="Mã tiện ích mở rộng"><input id="inspection-plugin" v-model="plugin" :class="input" maxlength="29"></UiField>
          <UiField id="inspection-version" label="Phiên bản tiện ích"><input id="inspection-version" v-model="pluginVersion" :class="input" maxlength="96"></UiField>
          <template v-if="current.history?.length"><p class="font-semibold">Các lần kiểm tra gần đây</p>
            <ol class="divide-y divide-ash text-small"><li v-for="x in current.history" :key="x.finished_at" class="py-2">{{ ORIGINS[x.origin] }} · {{ dateTime(x.finished_at) }}<br><span class="text-steel">{{ x.result.due }} đến hạn, {{ x.result.created }} được nhắc, {{ x.result.unmatched }} chưa có nhóm</span></li></ol></template>
        </div>
      </UiDisclosure>
      <div v-if="current.config" class="flex flex-wrap gap-x-5 gap-y-2"><UiButton id="remind-now" size="sm" :disabled="busy" @click="runNow">Nhắc ngay</UiButton><UiButton id="remind-stop" variant="quiet-danger" :disabled="busy" @click="stop">Tắt nhắc</UiButton></div>
    </template>
    <template v-if="current && ready" #footer><UiButton :disabled="busy" @click="emit('close')">Hủy</UiButton><UiButton id="save-reminder" type="submit" variant="primary" :loading="busy">Lưu</UiButton></template>
  </UiSheet>
</template>
