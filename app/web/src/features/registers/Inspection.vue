<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Entry, Sheet } from '../../../../server/registers/model.ts'
import type { Rule } from '../../../../server/registers/automation.ts'
import { columns, expression, inspectionList } from '../../../../server/registers/inspection-list.ts'
import { api } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { input } from '../../ui/classes.ts'

const props = defineProps<{ sheet: Sheet }>()
const emit = defineEmits<{ edit:[row:Entry,column:number] }>()
type Exception = { item:string; code:string; due:string; version:number }
const skipping = ref<Exception>()
const sources = { recovery:'Thử lại', manual:'Thủ công', api:'API', webhook:'Webhook', plugin:'Tiện ích', data:'Dữ liệu', workflow:'Ngừng sử dụng', schedule:'Lịch' }
type Run = { origin:keyof typeof sources; finished_at:string; result:{due:number;created:number;unmatched:number} }
type Settings = { exceptions?:Exception[]; version: number; config: Rule | null; history?: Run[] }
type Notice = { book: string; code: string; due: string }
const url = '/registers/' + props.sheet.id + '/inspection'
const dates = props.sheet.fields.flatMap((f,i) => f.type === 'date' ? [i] : [])
const teams = props.sheet.fields.flatMap((f,i) => f.type === 'text' ? [i] : [])
const available = props.sheet.manage && dates.length && teams.length
const notices = ref<Notice[]>([])
const current = ref<Settings>()
const formula = ref('')
const showFormula = ref(false)
function today(timeZone:string) {
  const parts = new Intl.DateTimeFormat('en-CA',{ timeZone, year:'numeric',month:'2-digit',day:'2-digit' }).formatToParts()
  return ['year','month','day'].map(k => parts.find(p => p.type === k)?.value).join('-')
}
const preview = computed(() => {
  if (!draft.value || !enabled.value || !open.value) return
  try {
    const refs = columns(props.sheet.fields,showFormula.value ? formula.value : draft.value)
    return { refs, ...inspectionList(props.sheet,refs,today(daily.value ? zone.value : 'UTC')) }
  } catch (err) { return { message:(err as Error).message, refs:undefined, results:[], ready:[], problems:[] } }
})
function switchMapping() {
  if (showFormula.value && preview.value?.refs) Object.assign(draft.value!,preview.value.refs)
  else if (draft.value) formula.value = expression(draft.value)
  showFormula.value = !showFormula.value
}
const open = ref(false)
const enabled = ref(false)
const apiClient = ref('')
const hookClient = ref('')
const pluginId = ref('')
const pluginVersion = ref('')
const draft = ref<Rule>()
const busy = ref(false)
const feedback = ref('')
const error = ref('')
const time = ref('08:00')
const zone = ref('Asia/Ho_Chi_Minh')
const daily = ref(true)
const defaultZone = 'Asia/Ho_Chi_Minh'
const zones = [...new Set(['UTC',defaultZone,...(Intl.supportedValuesOf?.('timeZone') ?? [])])]
const schedule = computed(() => current.value?.config?.schedule)
async function perform(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  feedback.value = error.value = ''
  try { await work() } catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
async function reload() {
  notices.value = (await api<Notice[]>('/registers/notices')).filter(n => n.book === props.sheet.id)
  if (available) current.value = await api<Settings>(url)
}
onMounted(() => perform(reload))
function edit() {
  const config = current.value?.config
  enabled.value = !!config || !current.value?.version
  apiClient.value = config?.api ?? ''
  hookClient.value = config?.webhook ?? ''
  pluginId.value = config?.plugin?.id ?? ''
  pluginVersion.value = config?.plugin?.version ?? ''
  const preset = !current.value?.version && props.sheet.template?.kind === 'automation' ? props.sheet.template.inspection : null
  daily.value = config ? !!config.schedule : !preset
  time.value = config?.schedule?.time ?? '08:00'
  zone.value = config?.schedule?.zone ?? defaultZone
  draft.value = config ? { ...config } : { due:preset?.due ?? dates[0], team:preset?.team ?? teams[0], api:null, webhook:null, plugin:null, data:false, workflow:false, schedule:null }
  error.value = ''
  showFormula.value = false
  open.value = true
}
function save() {
  if (!draft.value || !current.value) return
  if (enabled.value && !!pluginId.value.trim() !== !!pluginVersion.value.trim()) {
    error.value = 'Nhập cả mã và phiên bản tiện ích hoặc xóa cả hai.'
    return
  }
  if (enabled.value && !preview.value?.refs) return
  const config = enabled.value ? { ...draft.value, ...preview.value?.refs,
    api:apiClient.value.trim() || null, webhook:hookClient.value.trim() || null,
    plugin:pluginId.value.trim() ? { id:pluginId.value.trim(), version:pluginVersion.value.trim() } : null,
    schedule: daily.value ? { time:time.value, zone:zone.value } : null } : null
  return perform(async () => {
    const result = await api<Settings>(url,{ method:'POST', body:{ version:current.value!.version, config } })
    current.value = { ...result, history:current.value?.history }
    if (!result.config) notices.value = []
    open.value = false
    feedback.value = config ? 'Đã lưu cách nhắc kiểm tra.' : 'Đã tắt nhắc kiểm tra và các kết nối của sổ.'
  })
}
function editTeam(issue:Exception) {
  const row = props.sheet.rows.find(r => r.id === issue.item)
  if (row && current.value?.config) emit('edit',row,current.value.config.team)
}
function resolve(issue:Exception, action:'retry'|'skip') {
  return perform(async () => {
    skipping.value = undefined
    const result = await api<{unmatched?:number;created?:number}>(url+'/resolve',{
      method:'POST',body:{item:issue.item,day:issue.due,version:issue.version,revision:props.sheet.revision,action},
    })
    await reload()
    feedback.value = issue.code + ' · ' + (action === 'skip' ? 'Đã bỏ qua kỳ này.' : result.unmatched
      ? 'Chưa khớp nhóm. Sửa mã nhóm hoặc kiểm tra quyền chia sẻ sổ.'
      : result.created ? 'Đã tạo lời nhắc.' : 'Đã có lời nhắc cho kỳ này.')
  })
}
function run() {
  return perform(async () => {
    const day = today(schedule.value?.zone ?? 'UTC')
    const result = await api<{created:number;due:number;unmatched:number}>(url+'/manual',{
      method:'POST',body:{day,occurrence:crypto.randomUUID()},
    })
    await reload()
    feedback.value = result.due + ' dòng đến hạn. Đã tạo ' + result.created + ' lời nhắc mới.' +
      (result.unmatched ? ' Có ' + result.unmatched + ' dòng chưa khớp nhóm được chia sẻ.' : '')
  })
}
</script>

<template>
  <div v-if="available || notices.length || error" class="space-y-2">
    <div v-if="available" class="flex flex-wrap items-center gap-2">
      <UiButton :disabled="busy || !current" @click="edit">Nhắc kiểm tra</UiButton>
      <UiButton v-if="current?.config" :disabled="busy" @click="run">Kiểm tra ngay</UiButton>
      <span v-if="schedule" class="text-small text-steel">Hằng ngày lúc {{ schedule.time }} · {{ schedule.zone }}</span>
    </div>
    <UiAlert v-if="error && !open" role="alert" tone="error">{{ error }}</UiAlert>
    <p v-if="feedback" role="status" class="text-body">{{ feedback }}</p>
    <details v-if="current?.exceptions?.length" open class="border-y border-ash py-2 text-body">
      <summary class="cursor-pointer font-semibold">{{ current.exceptions.length }} dòng cần chủ sổ kiểm tra</summary>
      <p class="my-2 text-small text-steel">Chọn mã nhóm đã được chia sẻ sổ, rồi thử lại từng dòng. Các dòng khác giữ nguyên.</p>
      <ul class="max-h-64 divide-y divide-ash overflow-auto">
        <li v-for="issue in current.exceptions" :key="issue.item" class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="wrap-anywhere">{{ issue.code }} · {{ issue.due.split('-').reverse().join('/') }}</span>
          <div class="flex flex-wrap gap-2">
            <UiButton :disabled="busy" @click="editTeam(issue)">Sửa nhóm</UiButton>
            <UiButton :disabled="busy" @click="resolve(issue,'retry')">Thử lại</UiButton>
            <UiButton variant="link" :disabled="busy" @click="skipping=issue">Bỏ qua kỳ này</UiButton>
          </div>
        </li>
      </ul>
    </details>
    <UiDialog v-if="skipping" open title="Bỏ qua kỳ kiểm tra?" confirm-label="Xác nhận bỏ qua" @confirm="resolve(skipping,'skip')" @close="skipping=undefined">
      <p class="text-body">Sổ sẽ bỏ qua {{ skipping.code }} ngày {{ skipping.due.split('-').reverse().join('/') }} cho đến khi bạn lưu lại cách nhắc. Các kỳ khác vẫn được kiểm tra.</p>
    </UiDialog>
    <details v-if="current?.history?.length" class="text-small">
      <summary class="cursor-pointer font-medium">Các lần kiểm tra gần đây</summary>
      <ol class="mt-2 divide-y divide-ash">
        <li v-for="entry in current.history" :key="entry.finished_at" class="flex flex-wrap justify-between gap-2 py-2">
          <span>{{ sources[entry.origin] }} · {{ new Date(entry.finished_at).toLocaleString('vi-VN') }}</span>
          <span>{{ entry.result.due }} đến hạn · {{ entry.result.created }} lời nhắc mới · {{ entry.result.unmatched }} chưa khớp nhóm</span>
        </li>
      </ol>
    </details>
    <details v-if="notices.length" class="border-y border-ash py-2 text-body">
      <summary class="cursor-pointer font-semibold">{{ notices.length }} thiết bị đến hạn kiểm tra</summary>
      <ul class="mt-2 divide-y divide-ash">
        <li v-for="n in notices" :key="n.code" class="flex justify-between gap-2 py-2"><span class="wrap-anywhere">{{ n.code }}</span><time :datetime="n.due">{{ n.due.split('-').reverse().join('/') }}</time></li>
      </ul>
    </details>
    <UiDialog v-if="open && draft" open title="Nhắc kiểm tra" :busy="busy" :confirm-disabled="enabled && !preview?.refs" :confirm-label="enabled ? 'Lưu cách nhắc' : 'Tắt nhắc kiểm tra'" @close="open=false" @confirm="save">
      <UiAlert v-if="error" role="alert" tone="error">{{ error }}</UiAlert>
      <label class="flex items-center gap-2 text-body"><input v-model="enabled" type="checkbox"> Bật nhắc kiểm tra cho sổ này</label>
      <template v-if="enabled">
        <p class="text-body text-steel">Lời nhắc xuất hiện trong sổ của nhóm phụ trách. Mỗi thiết bị chỉ được nhắc một lần cho mỗi ngày đến hạn.</p>
        <div class="flex flex-wrap items-center justify-between gap-x-2">
          <span class="text-small font-medium">{{ showFormula ? 'Đang dùng công thức' : 'Đang chọn từ danh sách' }}</span>
          <UiButton variant="link" @click="switchMapping">{{ showFormula ? 'Chọn cột từ danh sách' : 'Dùng công thức' }}</UiButton>
        </div>
        <UiField v-if="showFormula" id="inspection-formula" label="Công thức kiểm tra" hint="Đánh số từ 1, bỏ qua cột mã và mã liên kết. Chọn ngày trước, nhóm sau.">
          <input id="inspection-formula" v-model="formula" maxlength="96" :class="input">
        </UiField>
        <template v-else>
        <UiField id="inspection-date" label="Cột ngày đến hạn">
          <select id="inspection-date" v-model="draft.due" :class="input"><option v-for="i in dates" :key="i" :value="i">{{ sheet.fields[i].name }}</option></select>
        </UiField>
        <UiField id="inspection-team" label="Cột mã nhóm phụ trách" :hint="sheet.reader || sheet.editor ? 'Dùng mã nhóm đã được chia sẻ sổ · ' + [sheet.reader,sheet.editor].filter(Boolean).join(', ') : 'Có thể lưu lịch cho sổ riêng. Chưa nhóm nào nhận được lời nhắc cho đến khi bạn phân quyền.'">
          <select id="inspection-team" v-model="draft.team" :class="input"><option v-for="i in teams" :key="i" :value="i">{{ sheet.fields[i].name }}</option></select>
        </UiField>
        </template>
        <p v-if="preview?.message" role="alert" class="text-body text-red-deep">{{ preview.message }}</p>
        <details v-else-if="preview?.results?.length" class="text-small">
          <summary class="cursor-pointer font-medium">
            <template v-if="!preview.ready.length && !preview.problems.length">Chưa có thiết bị đang sử dụng đến hạn. Xem {{ preview.results.length }} dòng</template>
            <template v-else>Xem trước · {{ preview.ready.length }} dòng có thể nhắc · {{ preview.problems.length }} dòng cần kiểm tra</template>
          </summary>
          <ul class="mt-2 max-h-40 divide-y divide-ash overflow-y-auto">
            <li v-for="item in preview.results" :key="item.code" class="flex justify-between gap-2 py-2 wrap-anywhere">
              <span>{{ item.code }}</span>
              <span>{{ item.status === 'due' ? 'Nhóm ' + item.team : item.status === 'pending' ? 'Chưa đến hạn' : item.status === 'inactive' ? 'Tạm bỏ qua' : item.status === 'unmatched' ? 'Kiểm tra mã nhóm' : 'Kiểm tra ngày' }}</span>
            </li>
          </ul>
        </details>
        <label class="flex items-center gap-2 text-body"><input v-model="daily" type="checkbox"> Kiểm tra hằng ngày</label>
        <div v-if="daily" class="grid min-w-0 gap-3 sm:grid-cols-2">
          <UiField id="inspection-time" label="Giờ chạy"><input id="inspection-time" v-model="time" :class="input" type="time" required></UiField>
          <UiField id="inspection-zone" label="Múi giờ"><select id="inspection-zone" v-model="zone" :class="input"><option v-for="z in zones" :key="z">{{ z }}</option></select></UiField>
        </div>
        <label class="flex items-center gap-2 text-body"><input v-model="draft.data" type="checkbox"> Khi nhập hoặc sửa dữ liệu</label>
        <label v-if="sheet.fields.some(f => f.type === 'lifecycle')" class="flex items-center gap-2 text-body"><input v-model="draft.workflow" type="checkbox"> Khi gửi hoặc xử lý yêu cầu ngừng sử dụng</label>
        <details class="space-y-3 border-t border-ash pt-3">
          <summary class="cursor-pointer font-medium">Kết nối nâng cao</summary>
          <p class="text-small text-steel">Để trống để tắt từng kết nối. API và webhook cần tài khoản có quyền sửa sổ. Tiện ích chỉ nhận số lượng.</p>
          <UiField id="inspection-api" label="Mã ứng dụng gọi API"><input id="inspection-api" v-model="apiClient" :class="input" maxlength="96"></UiField>
          <UiField id="inspection-hook" label="Mã ứng dụng gửi webhook"><input id="inspection-hook" v-model="hookClient" :class="input" maxlength="96"></UiField>
          <div class="grid gap-3 sm:grid-cols-2">
            <UiField id="inspection-plugin" label="Mã tiện ích"><input id="inspection-plugin" v-model="pluginId" :class="input" maxlength="29"></UiField>
            <UiField id="inspection-version" label="Phiên bản"><input id="inspection-version" v-model="pluginVersion" :class="input" maxlength="96"></UiField>
          </div>
        </details>
      </template>
      <p v-else class="text-body">Khi tắt, sổ dừng chạy tự động và ngắt các kết nối đã cấp quyền kiểm tra.</p>
    </UiDialog>
  </div>
</template>
