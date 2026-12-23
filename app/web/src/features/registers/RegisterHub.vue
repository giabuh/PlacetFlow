<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { compare, type Decision } from '../../../../server/registers/upgrade.ts'
import { computed, ref } from 'vue'
import { RESOURCE, resourceFormat, registerTemplate, type RegisterTemplate } from '../../../../server/studio/resource.ts'
import { types, type Sheet, type Summary } from '../../../../server/registers/model.ts'
import { readZip } from '../canvas/model/zip-read.ts'
import { api } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { input } from '../../ui/classes.ts'

const props = defineProps<{sheet?:Sheet}>()
const emit = defineEmits<{ created:[id:string] }>()
const incoming = ref<RegisterTemplate>()
const mode = ref<'upgrade'|'detach'|'restore-template'>()
const comparing = ref<ReturnType<typeof compare>>()
const choices = ref<Decision>({})
const unresolved = computed(() => comparing.value?.entries.some(r=>r.conflict && !choices.value[r.key]))
function close() {
  mode.value = undefined
  comparing.value = undefined
  error.value = ''
  choices.value = {}
}
function update(sheet:Sheet) {
  return perform(async () => {
    await api('/registers/'+sheet.id,{method:'POST',body:{
      revision:sheet.revision,action:mode.value,template:comparing.value?.next,choices:choices.value,
    }})
    close()
    emit('created',sheet.id)
  })
}
const picker = ref<HTMLInputElement>()
const updater = ref<HTMLInputElement>()
const exporting = ref(false)
const busy = ref(false)
const name = ref('')
const slug = ref('')
const version = ref('1.0.0')
const error = ref('')
const inspection = ref<{due:number;team:number}>()
const include = ref(false)
async function perform(fn:()=>Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await fn() }
  catch(e) { error.value = e instanceof SyntaxError ? 'Không đọc được mẫu. Chọn lại tệp resource.json.' : (e as Error).message }
  finally { busy.value = false }
}
function pick(event:Event, upgrade=false) {
  const control = event.target as HTMLInputElement
  const file = control.files?.[0]
  if (!file) return
  control.value = ''
  return perform(async () => {
    if (file.size > 1024*1024) throw new Error('Chọn tệp dưới 1 MB.')
    const text = file.name.toLowerCase().endsWith('.zip')
      ? (await readZip(new Uint8Array(await file.arrayBuffer()),'resource'))[0]?.content : await file.text()
    if (upgrade && props.sheet) {
      comparing.value = compare(props.sheet,JSON.parse(text))
      mode.value = 'upgrade'
      return
    }
    incoming.value = registerTemplate(JSON.parse(text))
    name.value = incoming.value.title
  })
}
function create() {
  return perform(async () => {
    const book = await api<Summary>('/registers',{method:'POST',body:{name:name.value,template:incoming.value}})
    incoming.value = undefined
    emit('created',book.id)
  })
}
function prepare(sheet:Sheet) {
  return perform(async () => {
    const {config} = await api<{config:{due:number;team:number}|null}>('/registers/'+sheet.id+'/inspection')
    inspection.value = config ? {due:config.due,team:config.team} : undefined
    include.value = false
    name.value = sheet.name
    exporting.value = true
  })
}
function download(sheet:Sheet) {
  return perform(async () => {
    const pack = registerTemplate({ format:resourceFormat,id:slug.value,version:version.value,title:name.value,
      fields:sheet.fields.map(({name,type,required}) => ({name,type,required})),
      ...(include.value ? {kind:'automation',inspection:inspection.value} : {kind:'register'}) })
    const link = document.createElement('a')
    link.download = RESOURCE
    link.href = URL.createObjectURL(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),1000)
    exporting.value = false
  })
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-3 text-small">
    <input ref="picker" id="register-hub-file" type="file" hidden accept=".zip,.json" @change="pick">
    <UiButton variant="quiet" :disabled="busy" @click="picker?.click()">Nhập mẫu Hub</UiButton>
    <UiButton v-if="sheet?.manage" variant="quiet" :disabled="busy" @click="prepare(sheet)">Xuất mẫu Hub</UiButton>
    <span v-if="sheet?.template" class="wrap-anywhere text-steel">{{ sheet.template.title }} · {{ sheet.template.version }}</span>
    <template v-if="sheet?.template">
      <input ref="updater" id="register-update" type="file" hidden accept=".zip,.json" @change="pick($event,true)">
      <UiButton variant="quiet" :disabled="busy" @click="updater?.click()">So sánh bản mới</UiButton>
      <UiButton variant="quiet" :disabled="busy" @click="mode='detach'">Tách khỏi mẫu</UiButton>
    </template>
    <UiButton v-if="sheet?.canRestore" variant="quiet" :disabled="busy" @click="mode='restore-template'">Khôi phục mẫu trước</UiButton>
    <UiDialog v-if="mode && sheet" open :busy="busy" :confirm-disabled="!!unresolved"
      :title="mode==='upgrade' ? 'So sánh bản mới' : mode==='detach' ? 'Tách khỏi mẫu Hub?' : 'Khôi phục mẫu trước?'"
      :confirm-label="mode==='upgrade' ? 'Áp dụng cập nhật' : mode==='detach' ? 'Xác nhận tách' : 'Khôi phục'"
      @close="close" @confirm="update(sheet)">
      <UiAlert v-if="error" role="alert" tone="error">{{ error }}</UiAlert>
      <template v-if="comparing">
        <p class="text-body font-semibold">{{ sheet.template?.version }} → {{ comparing.next.version }}</p>
        <p v-if="comparing.mappingChanged" class="text-body">Mẫu mới đổi cột nhắc. Lịch đang chạy vẫn dùng các cột cũ. Mở Nhắc kiểm tra để đổi riêng.</p>
        <ul class="divide-y divide-ash">
          <li v-for="(row,i) in comparing.entries" :key="row.key" class="space-y-1 py-2 text-body wrap-anywhere">
            <p class="font-semibold">{{ i ? 'Cột '+i : 'Tên sổ' }} · {{ row.before }}</p>
            <fieldset v-if="row.conflict" class="space-y-2">
              <legend class="text-steel">Cả hai bên đã sửa. Chọn tên muốn giữ.</legend>
              <label class="flex items-center gap-2"><input v-model="choices[row.key]" :name="row.key" type="radio" value="local">Giữ tên hiện tại · {{ row.local }}</label>
              <label class="flex items-center gap-2"><input v-model="choices[row.key]" :name="row.key" type="radio" value="incoming">Dùng tên mới · {{ row.incoming }}</label>
            </fieldset>
            <p v-else class="text-steel">{{ row.suggested===row.local?'Giữ nguyên':'Đổi thành' }} · {{ row.suggested }}</p>
          </li>
        </ul>
      </template>
      <p v-else class="text-body">{{ mode==='detach' ? 'Bạn sẽ tiếp tục dùng sổ riêng và ngừng theo dõi phiên bản Hub.' : 'Tên sổ, tên cột và liên kết mẫu sẽ trở về lần lưu trước.' }}</p>
      <p class="text-body">Dữ liệu, quyền chia sẻ và lịch nhắc vẫn giữ nguyên.</p>
    </UiDialog>
    <UiAlert v-if="error && !mode && !incoming && !exporting" role="alert" tone="error">{{ error }}</UiAlert>
    <UiDialog v-if="incoming" open title="Kiểm tra mẫu từ Hub" confirm-label="Tạo sổ riêng" :busy="busy" @confirm="create" @close="incoming=undefined; error=''">
      <UiAlert v-if="error" role="alert" tone="error">{{ error }}</UiAlert>
      <p class="text-small wrap-anywhere">{{ incoming.id }} · {{ incoming.version }}</p>
      <UiField id="hub-book" label="Tên sổ của bạn"><input id="hub-book" v-model.trim="name" :class="input" maxlength="80"></UiField>
      <ul class="divide-y divide-ash">
        <li v-for="f in incoming.fields" :key="f.name" class="flex flex-wrap justify-between gap-2 py-2 text-body wrap-anywhere">
          <span>{{ f.name }}</span><span class="text-steel">{{ types[f.type] }}{{ f.required ? ' · Bắt buộc' : '' }}</span>
        </li>
      </ul>
      <p v-if="incoming.kind==='automation'" class="text-body">Nhắc theo {{ incoming.fields[incoming.inspection.due].name }} cho {{ incoming.fields[incoming.inspection.team].name }}. Lịch nhắc đang tắt.</p>
      <p class="text-body">Sổ mới chưa có dữ liệu và chỉ bạn xem được.</p>
    </UiDialog>
    <UiDialog v-if="exporting && sheet" open title="Xuất mẫu Hub" confirm-label="Tải resource.json" :busy="busy" @confirm="download(sheet)" @close="exporting=false; error=''">
      <UiAlert v-if="error" role="alert" tone="error">{{ error }}</UiAlert>
      <UiField id="hub-title" label="Tên mẫu công khai"><input id="hub-title" v-model.trim="name" :class="input" maxlength="80"></UiField>
      <UiField id="hub-code" label="Mã gói" hint="Dùng chữ thường không dấu, số và dấu gạch ngang."><input id="hub-code" v-model.trim="slug" :class="input" maxlength="40"></UiField>
      <UiField id="hub-version" label="Phiên bản"><input id="hub-version" v-model.trim="version" :class="input"></UiField>
      <p class="text-body wrap-anywhere">Cột công khai · {{ sheet.fields.map(f => f.name).join(' · ') }}</p>
      <label v-if="inspection" class="flex items-center gap-2 text-body"><input v-model="include" type="checkbox">Kèm cách chọn cột ngày và nhóm nhắc</label>
      <p class="text-body">Tệp chỉ chứa cấu trúc mẫu. Dữ liệu, liên kết, quyền truy cập và lịch chạy vẫn ở sổ gốc. Tải tệp chưa đăng mẫu lên Hub.</p>
    </UiDialog>
  </div>
</template>
