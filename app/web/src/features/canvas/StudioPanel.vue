<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Applications made with the earlier version of the Studio: opened, edited and published here. New ones start from an application
     template (components/AppTemplateDialog.vue). -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { CanvasCatalogRole, CanvasGraph } from './model/types.ts'
import type { Draft, Saved } from '../../../../server/studio/enrollment/application.ts'
import { checks, checkName, simulateJoin, type Check, type Vote } from '../../../../server/studio/enrollment/parallel.ts'
import { cashier, insertPayment, removePayment, paymentPage } from '../../../../server/studio/enrollment/payment.ts'
import { example, fields, fieldTypes, type FieldId, type Manifest, type SourceField } from '../../../../server/studio/enrollment/manifest.ts'
import { destinations, isDestination } from '../../../../server/studio/presentation.ts'
import type { Impact, Target } from '../../../../server/studio/enrollment/impact.ts'
import type { History, audience } from '../../../../server/studio/enrollment/selection.ts'
import type { Scope } from '../../../../server/studio/generic.ts'
import StudioGuest from './components/StudioGuest.vue'
import StudioHistory from './components/StudioHistory.vue'
import StudioImpact from './components/StudioImpact.vue'
import { config, t, T } from '../../core/terms.ts'
import { api } from '../../core/api.ts'
import StudioSuggestion from './components/StudioSuggestion.vue'
import StudioPresets from './components/StudioPresets.vue'
import { readZip } from './model/zip-read.ts'
import StepNotes from '../requests/StepNotes.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import { input } from '../../ui/classes.ts'
import UiDisclosure from '../../ui/UiDisclosure.vue'

const props = defineProps<{ graph: CanvasGraph; roles: CanvasCatalogRole[]; userRoles: string[] }>()
const emit = defineEmits<{ load: [CanvasGraph]; update: [CanvasGraph]; editField: [string, string] }>()
const root = '/admin/studio'
const show = ref(false)
const pending = ref(false)
const error = ref('')
const stale = ref(false)
const message = ref('')
const current = ref<Saved>()
const list = ref<{ id: string; name: string; revision: number; active: number | null }[]>([])
const incoming = ref<Manifest>()
const preview = ref<Manifest>()
const tab = ref<'page' | 'fields' | 'roles' | 'hub' | 'guest' | 'impact' | 'history'>('page')
type Report = Impact & { active: number | null; scope: Scope; groups: ReturnType<typeof audience> }
const report = ref<Report>()
const history = ref<History>()
const scope = ref<Scope | 'auto'>('auto')
const scopeNames = { all: 'Toàn bộ ứng dụng', page: 'Trang xếp lớp', mobile: 'Thứ tự trên điện thoại' }
const scopeHelp = {
  all: 'Áp dụng cả các bước, trang và phân quyền trong bản nháp.',
  page: 'Giữ các bước, nhãn dữ liệu và phân quyền đang dùng. Chỉ cập nhật trang xếp lớp.',
  mobile: 'Chỉ đổi thứ tự hai mục trên điện thoại. Mọi chỉnh sửa khác vẫn ở bản nháp.',
}
let reviewed = ''
const labels = example().labels
const fieldIds = Object.keys(labels) as SourceField[]
function findField(graph: CanvasGraph, id: SourceField) {
  const node = graph.nodes.find((n) => n.id === (id === 'lop' || id === 'soBuoi' ? 'placement' : 'start'))
  return node && (node.kind === 'staff' || node.kind === 'start') ? node.props.fields.find((f) => f.id === id) : undefined
}
const label = (id: SourceField) => findField(props.graph, id)?.name || labels[id]
function rename(id: SourceField, value: string) {
  const graph = JSON.parse(JSON.stringify(props.graph)) as CanvasGraph
  const field = findField(graph, id)
  if (!field || value === field.name) return
  field.name = value
  emit('update', graph)
}
function restore(id: SourceField) {
  const graph = JSON.parse(JSON.stringify(props.graph)) as CanvasGraph
  const node = graph.nodes.find((n) => n.id === (id === 'lop' || id === 'soBuoi' ? 'placement' : 'start'))
  if (!node || (node.kind !== 'staff' && node.kind !== 'start')) { show.value = false; return }
  if (node.props.fields.some((f) => f.id === id)) return
  node.props.fields.push({ id, name: labels[id], type: fieldTypes[id], required: true })
  emit('update', graph)
}
const destinationNames = computed(() => ({ tasks: T('hopViec'), workbench: 'Việc của ' + t('quyTrinh') + ' này', catalog: 'Tạo ' + t('deNghi') }))
function chooseDestination(event: Event) {
  if (!page.value) return
  const value = (event.target as HTMLSelectElement).value
  if (isDestination(value)) page.value.afterSubmit = value
  else delete page.value.afterSubmit
}
function mobileFirst(value: string) {
  if (!page.value) return
  if (value === 'lop' || value === 'soBuoi') page.value.mobileOrder = value === 'lop' ? ['lop', 'soBuoi'] : ['soBuoi', 'lop']
  else delete page.value.mobileOrder
}
function caption(id: FieldId, value: string) {
  if (!page.value) return
  const next = { ...page.value.captions }
  if (value) next[id] = value
  else delete next[id]
  if (Object.keys(next).length) page.value.captions = next
  else delete page.value.captions
}
const staff = (graph: CanvasGraph) => graph.nodes.find((node): node is Extract<CanvasGraph['nodes'][number], { kind: 'staff' }> => node.kind === 'staff' && node.id === 'placement')
const previewPhone = ref(false)
const draggingField = ref<FieldId>()
function moveFirst(id: FieldId) {
  if (!page.value) return
  if (previewPhone.value) mobileFirst(id)
  else if (page.value.order[0] !== id) page.value.order.reverse()
}
function dropField(id: FieldId) {
  const from = draggingField.value
  draggingField.value = undefined
  if (!from || id === from || !page.value) return
  const order = previewPhone.value && page.value.mobileOrder || page.value.order
  moveFirst(order[1])
}
function toggleLayout() {
  if (!page.value) return
  if (page.value.layout) delete page.value.layout
  else page.value.layout = { columns: 2, density: 'normal', notes: [] }
}
const page = computed(() => current.value?.source.page)
watch([page, () => props.graph], () => { preview.value = undefined }, { deep: true })
const manager = ref('')
const starter = ref('')
const handler = ref('')
const accountant = ref('')
const hasPayment = computed(() => !!cashier(props.graph))
function togglePayment() {
  if (!current.value) return
  const graph = JSON.parse(JSON.stringify(props.graph)) as CanvasGraph
  if (!(hasPayment.value ? removePayment(graph) : insertPayment(graph))) {
    error.value = 'Kiểm tra đường nối từ Ghi danh đến Xếp lớp trong Sơ đồ trước khi đổi bước thu học phí.'
    return
  }
  if (cashier(graph)) current.value.source.payment ??= paymentPage()
  else accountant.value = ''
  scope.value = 'all'
  error.value = ''
  preview.value = undefined
  emit('update', graph)
}
const votes = ref<Partial<Record<Check,Vote>>>({})
const outcome = computed(() => simulateJoin(votes.value))
function toggleChecks(enabled:boolean) {
  const source = current.value?.source
  if (!source?.payment) return
  if (enabled) {
    source.payment.parallel = true
    source.reviewers = ['', '']
  } else {
    delete source.payment.parallel
    delete source.reviewers
  }
  votes.value = {}
  scope.value = 'all'
  preview.value = undefined
}
function packageChild(event:Event) {
  const payment = current.value?.source.payment
  if (!payment) return
  if ((event.target as HTMLInputElement).checked) payment.child = true
  else { toggleChecks(false); delete payment.child }
  scope.value = 'all'
  preview.value = undefined
}
function repairPayment() {
  if (!current.value) return
  toggleChecks(false)
  if (hasPayment.value) current.value.source.payment = paymentPage()
  else delete current.value.source.payment
  scope.value = 'all'
  preview.value = undefined
}
const local = ref(false)
function groupName(id: string) {
  if (!id) return 'Chưa chọn nhóm'
  return props.roles.find((role) => role.ma === id)?.ten || 'Chưa liên kết · ' + id
}
const audiences = computed(() => ({
  accounting: groupName(report.value?.groups.accounting ?? ''),
  intake: groupName(report.value?.groups.intake ?? ''), placement: groupName(report.value?.groups.placement ?? ''),
  management: groupName(report.value?.groups.management ?? ''),
}))
const tabs = [{ id: 'page', label: 'Trang xếp lớp' }, { id: 'fields', label: 'Nhãn dữ liệu' }, { id: 'roles', label: 'Phân quyền' }, { id: 'guest', label: 'Trang cho khách' }, { id: 'hub', label: 'Gói từ Kho mẫu' }] as const

async function attempt(fn: () => Promise<void>) {
  if (pending.value) return
  pending.value = true
  stale.value = false
  error.value = message.value = ''
  try { await fn() } catch (e) { stale.value = (e as { status?: number }).status === 409; error.value = (e as Error).message } finally { pending.value = false }
}
async function versions(explicit = false) {
  const draft = current.value!
  const result = await api<History>(root + '/' + draft.id + '/releases')
  if (result.revision !== draft.revision || result.active !== draft.active)
    throw Object.assign(new Error('Phiên bản đã thay đổi. Mở lại bản mới để tiếp tục.'), { status: 409 })
  history.value = result
  if (explicit || result.pending) tab.value = 'history'
}
const change = (action: 'recover' | 'cancel' | 'rollback', target?: number) => attempt(async () => {
  const draft = current.value!
  const result = await api<Pick<Saved, 'revision' | 'active'>>(root + '/' + draft.id + '/' + action, {
    method: 'POST', body: { revision: draft.revision, base: draft.active, target, token: history.value?.pending?.token },
  })
  draft.revision = result.revision
  draft.active = result.active
  report.value = history.value = undefined
  scope.value = 'auto'
  tab.value = 'page'
  message.value = action === 'cancel' ? 'Đã hủy lần đưa vào sử dụng. Bạn có thể chỉnh sửa bản nháp.' : 'Lần ghi danh mới sẽ dùng bản ' + result.active + '.'
  await versions(true)
})
let bound = ''
function open() {
  report.value = undefined
  if (tab.value === 'impact') tab.value = 'page'
  show.value = true
  preview.value = undefined
  message.value = error.value = ''
  // The server keeps applications of any workflow in the same store; this screen reads only the enrollment ones.
  if (!current.value) return attempt(async () => { list.value = (await api<(typeof list.value[number] & { kind?: string })[]>(root)).filter((row) => (row.kind ?? 'enrollment') === 'enrollment') })
  void attempt(() => versions())
  const bindings = JSON.stringify([props.graph.process.managers, props.graph.process.starters, staff(props.graph)?.props.groups, cashier(props.graph)?.props.groups, current.value.source.connection])
  if (bound === bindings) return
  bound = bindings
  manager.value = props.graph.process.managers[0] ?? ''
  starter.value = props.graph.process.starters?.[0] ?? ''
  accountant.value = cashier(props.graph)?.props.groups?.[0] ?? ''
  handler.value = staff(props.graph)?.props.groups?.[0] ?? ''
  local.value = current.value.source.connection === 'local'
}
function load(id?: string) {
  return attempt(async () => {
    const saved = id ? await api<Saved>(root + '/' + id) :
      await api<Saved>(root, { method: 'POST', body: { manifest: incoming.value } })
    bound = ''
    tab.value = 'page'
    history.value = undefined
    scope.value = 'auto'
    current.value = saved
    incoming.value = undefined
    emit('load', JSON.parse(JSON.stringify(saved.source.graph)))
    show.value = false
  })
}
async function pickFile(event: Event) {
  const el = event.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  incoming.value = undefined
  await attempt(async () => {
    if (file.size > 1024 * 1024) throw new Error('Chọn gói dưới 1 MB.')
    const text = file.name.endsWith('.zip') ? (await readZip(new Uint8Array(await file.arrayBuffer()), true))[0]?.content : await file.text()
    let manifest: unknown
    try { manifest = JSON.parse(text) } catch { throw new Error('Không đọc được gói. Chọn application.json hoặc tệp ZIP từ Kho mẫu.') }
    incoming.value = await api(root + '/preview', { method: 'POST', body: { manifest } })
  })
}
function candidate(): Draft {
  const graph = JSON.parse(JSON.stringify(props.graph)) as CanvasGraph
  const node = staff(graph)
  if ([graph.process.managers, graph.process.starters, node?.props.groups, cashier(graph)?.props.groups].some((roles) => roles && roles.length > 1)) {
    throw new Error('Mẫu này hỗ trợ một nhóm cho mỗi vai trò. Chọn lại nhóm ở mục Các bước.')
  }
  graph.process.managers = manager.value ? [manager.value] : []
  graph.process.starters = starter.value ? [starter.value] : null
  const accounting = cashier(graph)
  if (accounting) accounting.props.groups = accountant.value ? [accountant.value] : null
  if (node) node.props.groups = handler.value ? [handler.value] : null
  return { ...current.value!.source, graph, connection: local.value ? 'local' : null }
}

const inspect = () => attempt(async () => {
  const draft = current.value!
  const source = candidate()
  const signature = JSON.stringify(source)
  if (tab.value === 'impact') {
    report.value = undefined
    tab.value = 'page'
  }
  const result = await api<Report>(root + '/' + draft.id + '/impact', {
    method: 'POST', body: { source, revision: draft.revision, base: draft.active, scope: draft.active ? scope.value : 'all' },
  })
  if (signature !== JSON.stringify(candidate())) throw new Error('Bản nháp vừa đổi. Hãy kiểm tra lại.')
  reviewed = signature
  report.value = result
  tab.value = 'impact'
  await nextTick()
  document.getElementById('studio-result')?.focus()
})

async function focus(target: Target) {
  if (target === 'graph') { show.value = false; return }
  const fieldId = fieldIds.find((id) => target === 'field-' + id)
  if (fieldId && findField(props.graph, fieldId) && report.value?.findings.some((f) => f.target === target && f.level === 'block')) {
    show.value = false
    await nextTick()
    emit('editField', fieldId === 'lop' || fieldId === 'soBuoi' ? 'placement' : 'start', fieldId)
    return
  }
  if (target.startsWith('field-') || target.startsWith('caption-')) tab.value = 'fields'
  else if (['manager', 'starter', 'handler', 'reviewOne', 'accountant', 'payment-links', 'local'].includes(target)) tab.value = 'roles'
  else if (target === 'slug' || target === 'version') tab.value = 'hub'
  else tab.value = 'page'
  await nextTick()
  document.getElementById('studio-' + target)?.focus()
}

async function save() {
  const draft = current.value!
  const source = candidate()
  const { graph } = source
  const saved = await api<Saved>(root + '/' + draft.id + '/save', { method: 'POST', body: { source, revision: draft.revision, base: draft.active } })
  if (JSON.stringify(graph) !== JSON.stringify(props.graph)) emit('update', graph)
  current.value = saved
  report.value = undefined
  if (tab.value === 'impact') tab.value = 'page'
  preview.value = undefined
  message.value = 'Đã lưu bản nháp ' + saved.revision + ' trên máy chủ.'
}
const publish = () => attempt(async () => {
  if (!report.value || report.value.blocked || (scope.value !== 'auto' && scope.value !== report.value.scope) || reviewed !== JSON.stringify(candidate())) {
    report.value = undefined
    tab.value = 'page'
    throw new Error('Bản nháp vừa đổi. Hãy kiểm tra lại trước khi đưa vào sử dụng.')
  }
  const { scope: selected, active: base } = report.value
  await save()
  const draft = current.value!
  try {
    const result = await api<{ active: number }>(root + '/' + draft.id + '/publish', {
      method: 'POST', body: { revision: draft.revision, base, scope: selected },
    })
    draft.active = result.active
    scope.value = 'auto'
    message.value = 'Đã đưa vào sử dụng “' + scopeNames[selected] + '”. Lần ghi danh mới sẽ dùng bản ' + result.active + '.'
  } catch (e) {
    await versions()
    if (!history.value?.pending) throw e
    message.value = 'Đã lưu bản nháp. Kiểm tra lần đưa vào sử dụng đang chờ.'
  }
})
const exportDraft = () => attempt(async () => {
  await save()
  preview.value = await api<Manifest>(root + '/' + current.value!.id + '/export')
})
function download() {
  const link = document.createElement('a')
  link.download = 'application.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(preview.value, null, 2)], { type: 'application/json' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
</script>

<template>
  <UiButton id="studio-open" :variant="current ? 'primary' : 'secondary'" @click="open">{{ current ? 'Trang và đưa vào sử dụng' : 'Ứng dụng bản trước' }}</UiButton>
  <UiDialog :open="show" :wide="!!current" :busy="pending" :title="current ? graph.process.name : 'Ứng dụng tạo bằng phiên bản trước'"
    :info="!current || tab === 'history' || tab === 'guest'" close-label="Đóng" cancel-label="Về bản nháp" confirm-label="Lưu bản nháp"
    @close="show = false" @confirm="attempt(save)">
    <UiAlert v-if="error" tone="error" role="alert">
      {{ error }}
      <UiButton v-if="current && stale && !history?.pending" variant="quiet" @click="load(current.id)">Bỏ thay đổi cục bộ và mở bản mới</UiButton>
    </UiAlert>
    <p v-if="message" class="text-body font-medium text-blue" role="status">{{ message }}</p>
    <template v-if="!current">
      <p class="text-body text-steel">Các ứng dụng này vẫn mở, sửa và đưa vào sử dụng được tại đây. Ứng dụng mới bắt đầu từ một mẫu ở màn hình này.</p>
      <label class="w-fit cursor-pointer text-body font-semibold text-blue underline-offset-4 hover:underline focus-within:underline">Nhập gói bản trước từ Kho mẫu
        <input id="studio-file" type="file" accept=".json,.zip" class="sr-only" :disabled="pending" @change="pickFile" />
      </label>
      <div v-if="incoming" class="space-y-2 border-t border-ash pt-4">
        <h4 class="font-semibold">{{ incoming.workflow.label }} · {{ incoming.version }}</h4>
        <p v-if="incoming.payment?.parallel">Hai nhóm xét duyệt song song. Chọn lại cả hai nhóm sau khi nhập.</p>
        <p v-if="incoming.payment" class="text-body">{{ incoming.payment.child ? `${T('quyTrinh')} con` : 'Các bước' }} · {{ incoming.payment.heading }} → {{ incoming.workflow.labelStep }}</p>
        <p class="text-small text-steel">{{ incoming.requirements.map((r) => r.id + ' ' + r.version).join(', ') }}</p>
        <p class="text-small">Tạo sổ trống và bản nháp chưa cấp quyền. Chưa có thao tác nào chạy.</p>
        <UiButton id="studio-import" :disabled="pending" @click="load()">Nhập bản nháp</UiButton>
      </div>
      <p v-if="pending && !list.length" class="text-body text-fog" role="status">Đang tải…</p>
      <p v-else-if="!list.length && !error" class="text-body text-fog">Không có ứng dụng nào từ phiên bản trước.</p>
      <div v-if="list.length" class="border-t border-ash pt-2">
        <button v-for="row in list" :key="row.id" type="button" :disabled="pending" class="flex w-full cursor-pointer flex-wrap justify-between gap-2 py-3 text-left hover:text-blue" @click="load(row.id)">
          <span>{{ row.name }} · {{ row.id.slice(0, 8) }}</span><span class="text-small text-steel">Bản {{ row.revision }} · {{ row.active ? 'Đang dùng bản ' + row.active : 'Chưa đưa vào sử dụng' }}</span>
        </button>
      </div>
    </template>
    <template v-else-if="page">
      <div class="flex flex-wrap items-center gap-3 border-b border-ash pb-3">
        <UiButton v-for="item in tabs" :id="'studio-' + item.id" :key="item.id" :aria-pressed="tab === item.id"
          variant="secondary" class="aria-pressed:border-blue aria-pressed:bg-blue/10 aria-pressed:text-blue"
          :disabled="pending || !!history?.pending" @click="tab = item.id; error = message = ''">{{ item.label }}</UiButton>
        <div class="ml-auto flex flex-wrap items-center gap-3">
          <span class="text-small text-steel">{{ current.active ? 'Đang dùng bản ' + current.active : 'Chưa đưa vào sử dụng' }}</span>
          <UiButton id="studio-history" variant="quiet" :disabled="pending" @click="attempt(() => versions(true))">Phiên bản</UiButton>
        </div>
      </div>
      <fieldset :disabled="pending" class="min-w-0">
        <StudioHistory v-if="tab === 'history' && history" :key="history.active ?? 0" :app-id="current.id" :history="history" :group-name="groupName" :labels="scopeNames" @change="change" />
        <template v-else-if="tab === 'guest'">
          <StudioGuest v-if="current.active" :key="current.id + current.active" :id="current.id" :active="current.active" :revision="current.revision" @busy="pending = $event" />
          <p v-else>Hãy đưa ứng dụng vào sử dụng trước. Sau đó bạn có thể mở riêng trang đăng ký cho khách tại đây.</p>
        </template>
        <div v-else-if="tab === 'page'" class="grid gap-5 md:grid-cols-2">
          <div class="flex flex-col gap-4">
            <StudioSuggestion v-if="config.ai" :current="current" :candidate="candidate" :destinations="destinationNames" @accept="current.source.page=$event" />
            <UiField id="studio-context" label="Tiêu đề phần thông tin"><input id="studio-context" v-model="page.context" :class="input" maxlength="96" /></UiField>
            <UiField id="studio-heading" label="Tiêu đề phần nhập liệu"><input id="studio-heading" v-model="page.heading" :class="input" maxlength="96" /></UiField>
            <UiField id="studio-button" label="Nhãn nút hoàn thành"><input id="studio-button" v-model="page.button" :class="input" maxlength="32" /></UiField>
            <UiField id="studio-afterSubmit" label="Sau khi hoàn thành" hint="Chỉ chuyển trang khi đã lưu thành công.">
              <select id="studio-afterSubmit" :value="page.afterSubmit ?? ''" :class="input" @change="chooseDestination">
                <option value="">Về nơi đã mở việc</option>
                <option v-for="id in destinations" :key="id" :value="id">{{ destinationNames[id] }}</option>
              </select>
            </UiField>
            <UiButton id="studio-reorder" @click="page.order.reverse()">{{ page.mobileOrder ? 'Đảo thứ tự trên máy tính' : 'Đảo thứ tự trên cả hai thiết bị' }}</UiButton>
            <UiField id="studio-mobile" label="Thứ tự trên điện thoại" hint="Chỉ đổi thứ tự trên điện thoại. Chọn thứ tự chung để dùng lại bố cục máy tính.">
              <select id="studio-mobile" :value="page.mobileOrder?.[0] || ''" :class="input" @change="mobileFirst(($event.target as HTMLSelectElement).value)">
                <option value="">Theo thứ tự chung</option>
                <option v-for="id in fields" :key="id" :value="id">{{ page.captions?.[id] || label(id) }} trước</option>
              </select>
            </UiField>
            <div class="space-y-3 border-t border-ash pt-3">
              <StudioPresets :layout="page.layout" @apply="page.layout=$event" />
              <UiButton id="studio-layout" @click="toggleLayout">{{ page.layout ? 'Dùng lại bố cục mặc định' : 'Tùy chỉnh bố cục' }}</UiButton>
              <template v-if="page.layout">
                <div class="grid gap-3 sm:grid-cols-2">
                  <UiField id="studio-columns" label="Cột trên máy tính">
                    <select id="studio-columns" v-model="page.layout.columns" :class="input"><option :value="1">Một cột</option><option :value="2">Hai cột</option></select>
                  </UiField>
                  <UiField id="studio-density" label="Khoảng cách">
                    <select id="studio-density" v-model="page.layout.density" :class="input"><option value="normal">Tiêu chuẩn</option><option value="compact">Gọn</option></select>
                  </UiField>
                </div>
                <p class="text-small text-steel">Điện thoại luôn hiển thị một cột. Trở về mặc định sẽ bỏ các khối hướng dẫn trong bản nháp.</p>
                <div v-for="(note,i) in page.layout.notes" :key="i" class="space-y-2 border-t border-ash pt-3">
                  <UiField :id="'studio-note-' + i" :label="'Hướng dẫn ' + (i+1)">
                    <input :id="'studio-note-' + i" v-model="note.text" maxlength="96" :class="input">
                  </UiField>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <UiField :id="'section-' + i" label="Đặt trong phần">
                      <select :id="'section-' + i" v-model="note.section" :class="input">
                        <option value="context">Thông tin</option><option value="form">Nhập liệu</option>
                      </select>
                    </UiField>
                    <UiField :id="'style-' + i" label="Cách hiển thị">
                      <select :id="'style-' + i" v-model="note.style" :class="input">
                        <option value="plain">Thông thường</option><option value="accent">Nhấn mạnh</option>
                      </select>
                    </UiField>
                  </div>
                  <UiButton variant="quiet-danger" @click="page.layout.notes.splice(i,1)">Xóa hướng dẫn {{ i + 1 }}</UiButton>
                </div>
                <UiButton id="studio-note-add" :disabled="page.layout.notes.length >= 4"
                  @click="page.layout.notes.push({ section: 'form', text: '', style: 'plain' })">Thêm hướng dẫn</UiButton>
              </template>
            </div>
          </div>
          <section class="min-w-0 space-y-3 self-start rounded-card bg-paper p-5 wrap-anywhere md:sticky md:top-0" aria-label="Xem trước trang nhân viên">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-semibold">{{ previewPhone ? 'Xem trước · Điện thoại' : 'Xem trước · Máy tính' }}</h3>
              <UiButton id="studio-phone-preview" size="sm" :aria-pressed="previewPhone" @click="previewPhone = !previewPhone">
                {{ previewPhone ? 'Xem trên máy tính' : 'Xem trên điện thoại' }}
              </UiButton>
            </div>
            <h4 :data-palette="page.layout?.palette" class="text-title font-semibold">{{ page.context }}</h4>
            <StepNotes :layout="page.layout" section="context" />
            <p class="text-small text-steel">{{ label('title') }} · {{ label('phone') }}</p>
            <h4 :data-palette="page.layout?.palette" class="border-t border-ash pt-4 text-title font-semibold">{{ page.heading }}</h4>
            <StepNotes :layout="page.layout" section="form" />
            <p class="text-small text-steel">Kéo để đổi chỗ hoặc chọn “Đưa lên đầu”. {{ previewPhone ? 'Chỉ đổi trên điện thoại.' : page.mobileOrder ? 'Điện thoại giữ thứ tự riêng.' : 'Cả hai thiết bị cùng thay đổi.' }}</p>
            <ol class="grid" :class="[!previewPhone && page.layout?.columns !== 1 && 'sm:grid-cols-2', page.layout?.density === 'compact' ? 'gap-2' : 'gap-4']">
              <li v-for="(id,i) in (previewPhone && page.mobileOrder || page.order)" :key="id" :id="'preview-field-' + id"
                draggable="true" class="min-w-0 cursor-grab space-y-1 text-small font-medium active:cursor-grabbing"
                @dragstart="draggingField = id" @dragend="draggingField = undefined" @dragover.prevent @drop.prevent="dropField(id)">
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <span>{{ page.captions?.[id] || label(id) }}</span>
                  <UiButton v-if="i" size="sm" variant="quiet" :aria-label="'Đưa lên đầu ' + (page.captions?.[id] || label(id)) + (previewPhone ? ' trên điện thoại' : page.mobileOrder ? ' trên máy tính' : ' trên cả hai thiết bị')" @click="moveFirst(id)">Đưa lên đầu · {{ previewPhone ? 'Điện thoại' : page.mobileOrder ? 'Máy tính' : 'Cả hai' }}</UiButton>
                </div>
                <span aria-hidden="true" class="block h-10 rounded-input border border-smoke bg-canvas"></span>
              </li>
            </ol>
            <p v-if="page.mobileOrder" class="text-small text-steel">Trên điện thoại · {{ page.mobileOrder.map(id => page?.captions?.[id] || label(id)).join(' → ') }}</p>
            <p class="pt-2 font-semibold text-blue-deep">{{ page.button }}</p>
            <p v-if="page.afterSubmit" class="text-small text-steel">Lưu xong sẽ mở {{ destinationNames[page.afterSubmit] }}.</p>
          </section>
        </div>
        <div v-else-if="tab === 'impact' && report" class="space-y-4">
          <UiAlert v-if="current.active" tone="wait">Nếu đang nhận đăng ký công khai, liên kết cho khách sẽ đóng khi đổi phiên bản. Bạn có thể mở lại ở mục Trang cho khách.</UiAlert>
          <div v-if="current.active" class="space-y-1 bg-paper p-3 rounded-input">
            <p class="font-semibold">{{ scope === 'auto' ? 'Đề xuất' : 'Sẽ đưa vào sử dụng' }} · {{ scopeNames[report.scope] }}</p>
            <p class="text-body text-steel">{{ scopeHelp[report.scope] }}</p>
          </div>
          <StudioImpact :report="report" :groups="audiences" @focus="focus" />
        </div>
        <div v-else-if="tab === 'fields'" class="grid gap-5 md:grid-cols-2">
          <section class="space-y-3">
            <h4 class="text-title font-semibold">Tên các bước</h4>
            <p class="text-small text-steel">Trang liên kết tự cập nhật khi bạn đưa bản mới vào sử dụng.</p>
            <UiField v-for="id in fieldIds" :id="'studio-field-' + id" :key="id" :label="labels[id]">
              <input v-if="findField(graph, id)" :id="'studio-field-' + id" :class="input" maxlength="96" :value="findField(graph, id)?.name"
                @change="rename(id, ($event.target as HTMLInputElement).value)" />
              <UiButton v-else :id="'studio-field-' + id" @click="restore(id)">Khôi phục mục gốc</UiButton>
            </UiField>
          </section>
          <section class="space-y-3">
            <h4 class="text-title font-semibold">Nhãn riêng khi xếp lớp</h4>
            <p class="text-small text-steel">Để trống để dùng tên của bước.</p>
            <UiField v-for="id in fields" :id="'studio-caption-' + id" :key="id" :label="labels[id]">
              <input :id="'studio-caption-' + id" :class="input" class="placeholder:text-steel" maxlength="96" :placeholder="label(id)"
                :value="page.captions?.[id] || ''" @input="caption(id, ($event.target as HTMLInputElement).value)" />
            </UiField>
          </section>
        </div>
        <div v-else-if="tab === 'roles'" class="grid gap-4 sm:grid-cols-2">
          <UiField id="studio-manager" label="Nhóm quản lý"><select id="studio-manager" v-model="manager" :class="input"><option value="">Chọn nhóm của bạn</option><option v-for="role in roles.filter((r) => userRoles.includes(r.ma))" :key="role.ma" :value="role.ma">{{ role.ten }}</option></select></UiField>
          <UiField id="studio-starter" label="Nhóm ghi danh"><select id="studio-starter" v-model="starter" :class="input"><option value="">Chọn nhóm</option><option v-for="role in roles" :key="role.ma" :value="role.ma">{{ role.ten }}</option></select></UiField>
          <UiField id="studio-handler" label="Nhóm xếp lớp"><select id="studio-handler" v-model="handler" :class="input"><option value="">Chọn nhóm</option><option v-for="role in roles" :key="role.ma" :value="role.ma">{{ role.ten }}</option></select></UiField>
          <label class="flex items-center gap-2 text-body"><input id="studio-local" v-model="local" type="checkbox" /> Dùng sổ học viên nội bộ</label>
          <section class="space-y-3 border-t border-ash pt-4 sm:col-span-2" aria-labelledby="studio-payment-title">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h4 id="studio-payment-title" class="text-title font-semibold">Thu học phí trước khi xếp lớp</h4>
              <UiButton id="studio-payment" @click="togglePayment">{{ hasPayment ? 'Xóa bước thu học phí' : 'Thêm bước thu học phí' }}</UiButton>
            </div>
            <p class="text-body text-steel">Kế toán xem học phí và nhập số phiếu thu. Người xếp lớp chỉ nhận việc sau khi kế toán xác nhận.</p>
            <template v-if="hasPayment && current.source.payment">
              <label class="flex items-center gap-2 text-body"><input id="studio-child" type="checkbox" :checked="current.source.payment.child" @change="packageChild"> Chạy thu học phí và xếp lớp trong {{ t('quyTrinh') }} con</label>
              <p v-if="current.source.payment.child" class="text-small text-steel">Hai bước này đi cùng bản ghi danh. Chỉ tên lớp và số buổi được trả về. Số phiếu thu vẫn ở bước kế toán.</p>
              <label v-if="current.source.payment.child" class="flex items-center gap-2 text-body">
                <input id="studio-parallel" type="checkbox" :checked="current.source.payment.parallel" @change="toggleChecks(($event.target as HTMLInputElement).checked)">
                Hai nhóm xét duyệt song song trước khi thu học phí
              </label>
              <fieldset v-if="current.source.reviewers" class="space-y-3 border-l-2 border-ash pl-4">
                <legend class="text-body font-semibold">Cần cả hai nhóm đồng ý</legend>
                <p class="text-small text-steel">Ai gửi đăng ký thì không được tự duyệt. Thành viên thuộc cả hai nhóm chỉ xử lý bước thẩm định ghi danh.</p>
                <div class="grid gap-3 sm:grid-cols-2">
                  <UiField v-for="(step, i) in checks" :id="'studio-' + step" :key="step" :label="checkName(step)">
                    <select :id="'studio-' + step" v-model="current.source.reviewers[i]" :class="input">
                      <option value="">Chọn nhóm</option>
                      <option v-for="role in roles" :key="role.ma" :value="role.ma" :disabled="role.ma === current.source.reviewers[1-i]">{{ role.ten }}</option>
                    </select>
                  </UiField>
                </div>
                <UiDisclosure summary="Thử kết quả xét duyệt">
                  <div class="my-3 grid gap-3 sm:grid-cols-2">
                    <UiField v-for="step in checks" :id="'studio-test-' + step" :key="step" :label="checkName(step)">
                      <select :id="'studio-test-' + step" v-model="votes[step]" :class="input">
                        <option :value="undefined">Chưa xử lý</option><option value="yes">Đồng ý</option><option value="no">Từ chối</option>
                      </select>
                    </UiField>
                  </div>
                  <p class="mb-2 text-small text-steel">Hệ thống đợi đủ hai kết quả. Nếu có người từ chối, việc ghi danh sẽ dừng trước bước thu phí.</p>
                  <output id="studio-outcome" class="font-semibold">{{ outcome.next === 'waiting' ? 'Đang chờ ' + outcome.active.map(checkName).join(' và ') : outcome.next === 'payment' ? 'Chuyển sang thu học phí' : 'Kết thúc ghi danh, không thu học phí' }}</output>
                </UiDisclosure>
              </fieldset>
              <UiField id="studio-accountant" label="Nhóm thu học phí">
                <select id="studio-accountant" v-model="accountant" :class="input"><option value="">Chọn nhóm</option><option v-for="role in roles" :key="role.ma" :value="role.ma">{{ role.ten }}</option></select>
              </UiField>
              <div class="grid gap-4 sm:grid-cols-2">
                <UiField id="studio-payment-heading" label="Tiêu đề phần nhập phiếu"><input id="studio-payment-heading" v-model="current.source.payment.heading" :class="input" maxlength="96" /></UiField>
                <UiField id="studio-payment-button" label="Nhãn nút xác nhận"><input id="studio-payment-button" v-model="current.source.payment.button" :class="input" maxlength="32" /></UiField>
              </div>
            </template>
            <div v-else-if="hasPayment || current.source.payment" class="space-y-2">
              <p role="alert" class="text-body text-red-deep">{{ hasPayment ? 'Bước thu học phí chưa có trang xử lý.' : 'Trang thu học phí, nút xác nhận và điều kiện xếp lớp vẫn liên kết với bước đã bỏ.' }}</p>
              <UiButton id="studio-payment-links" @click="repairPayment">{{ hasPayment ? 'Tạo lại trang thu học phí' : 'Gỡ liên kết cho lượt ghi danh mới' }}</UiButton>
            </div>
            <p v-else id="studio-accountant" tabindex="-1" class="text-body">Lượt ghi danh mới sẽ đi thẳng từ ghi danh đến xếp lớp.</p>
          </section>
        </div>
        <div v-else class="space-y-3" @input="preview = undefined">
          <p>Xuất các bước, trang và danh sách thành phần. Kiểm tra các nhãn để tránh chia sẻ thông tin riêng.</p>
          <div class="grid gap-4 sm:grid-cols-2">
            <UiField id="studio-slug" label="Mã gói"><input id="studio-slug" v-model="current.source.slug" :class="input" /></UiField>
            <UiField id="studio-version" label="Phiên bản gói"><input id="studio-version" v-model="current.source.version" :class="input" /></UiField>
          </div>
          <UiButton @click="exportDraft">Lưu và kiểm tra gói</UiButton>
          <div v-if="preview" class="flex flex-wrap items-center justify-between gap-3">
            <span class="text-small">{{ preview.requirements.map((r) => r.id + ' ' + r.version).join(', ') }}</span>
            <UiButton @click="download">Tải application.json</UiButton>
          </div>
        </div>
      </fieldset>
      <div v-if="tab !== 'history' && tab !== 'guest'" class="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-ash pt-4">
        <UiField v-if="current.active" id="studio-scope" label="Đưa phần nào vào sử dụng?">
          <select id="studio-scope" v-model="scope" :disabled="pending" :class="input" @change="tab === 'impact' && inspect()">
            <option value="auto">Đề xuất theo thay đổi</option>
            <option v-for="(name, id) in scopeNames" :key="id" :value="id">{{ name }}</option>
          </select>
        </UiField>
        <p v-else class="text-small text-steel">Bản nháp {{ current.revision }} · Lần ghi danh cũ giữ nguyên phiên bản.</p>
        <UiButton v-if="tab === 'impact' && report" id="studio-publish" :disabled="pending || report.blocked" @click="publish">{{ report.scope === 'mobile' ? 'Đưa bản điện thoại vào sử dụng' : report.scope === 'page' ? 'Đưa trang xếp lớp vào sử dụng' : 'Lưu và đưa vào sử dụng' }}</UiButton>
        <UiButton v-else id="studio-review" :disabled="pending" @click="inspect">Xem ảnh hưởng trước khi đưa vào sử dụng</UiButton>
      </div>
    </template>
  </UiDialog>
</template>
