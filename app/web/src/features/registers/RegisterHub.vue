<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A register from a template file, and a register as one. The page that holds this has the buttons and calls what is exposed. -->
<script setup lang="ts">
import { compare, type Decision } from '../../../../server/registers/upgrade.ts'
import { computed, ref } from 'vue'
import { RESOURCE, resourceFormat, registerTemplate, type RegisterTemplate } from '../../../../server/studio/resource.ts'
import { bare, types, type Sheet, type Summary } from '../../../../server/registers/model.ts'
import { readZip } from '../canvas/model/zip-read.ts'
import { api } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'

const props = defineProps<{sheet?:Sheet}>()
const emit = defineEmits<{ created:[id:string]; changed:[] }>()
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
    const done = mode.value==='upgrade' ? 'Đã cập nhật theo mẫu' : mode.value==='detach' ? 'Sổ không còn nhận cập nhật từ mẫu' : 'Đã khôi phục mẫu trước'
    close()
    toast({title:done})
    emit('changed')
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
  catch(e) { error.value = e instanceof SyntaxError ? 'Không đọc được mẫu. Chọn tệp .json hoặc .zip tải từ Kho mẫu.' : (e as Error).message }
  finally { busy.value = false }
}
function read(event:Event, upgrade=false) {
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
// A code for the template out of its name: Thiết bị văn phòng is thiet-bi-van-phong.
const codeOf = (title:string) => {
  const code = bare(title).replace(/[^a-z0-9]+/g,'-').replace(/^[^a-z]+|-+$/g,'').slice(0,40).replace(/-+$/,'')
  return code.length>2 ? code : 'mau-so'
}
const technical = ref(false)
function prepare(sheet:Sheet) {
  return perform(async () => {
    const {config} = sheet.retired ? {config:null} : await api<{config:{due:number;team:number}|null}>('/registers/'+sheet.id+'/inspection')
    inspection.value = config ? {due:config.due,team:config.team} : undefined
    include.value = technical.value = false
    name.value = sheet.name
    slug.value = codeOf(sheet.name)
    version.value = '1.0.0'
    exporting.value = true
  })
}
function download(sheet:Sheet) {
  return perform(async () => {
    if (!name.value) throw new Error('Đặt tên cho mẫu.')
    if (!/^[a-z][a-z0-9-]{2,39}$/.test(slug.value) || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version.value)) {
      technical.value = true
      throw new Error('Mã mẫu cần từ 3 đến 40 chữ thường không dấu, số hoặc gạch ngang. Phiên bản viết như 1.0.0.')
    }
    // Hidden columns stay at home, so the columns of the reminder move up.
    const shown = sheet.fields.flatMap((f,i) => f.hidden ? [] : [i])
    const pack = registerTemplate({ format:resourceFormat,id:slug.value,version:version.value,title:name.value,
      fields:shown.map(i => sheet.fields[i]!).map(({name,type,required}) => ({name,type,required})),
      ...(include.value && inspection.value ? {kind:'automation',inspection:{due:shown.indexOf(inspection.value.due),team:shown.indexOf(inspection.value.team)}} : {kind:'register'}) })
    const link = document.createElement('a')
    link.download = RESOURCE
    link.href = URL.createObjectURL(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),1000)
    exporting.value = false
    toast({title:'Đã tải tệp mẫu',message:'Tệp chỉ có tên các cột, không có dữ liệu.'})
  })
}
defineExpose({ pick:() => picker.value?.click(), update:() => updater.value?.click(), save:() => props.sheet && prepare(props.sheet), ask:(what:'detach'|'restore-template') => { mode.value = what } })
</script>

<template>
  <div class="empty:hidden">
    <input ref="picker" id="register-hub-file" type="file" hidden accept=".zip,.json" @change="read">
    <input v-if="sheet?.template" ref="updater" id="register-update" type="file" hidden accept=".zip,.json" @change="read($event,true)">
    <UiDialog v-if="mode && sheet" open :busy="busy" :confirm-disabled="!!unresolved"
      :title="mode==='upgrade' ? 'Cập nhật từ mẫu mới' : mode==='detach' ? 'Ngừng nhận cập nhật từ mẫu?' : 'Khôi phục mẫu trước?'"
      :confirm-label="mode==='upgrade' ? 'Cập nhật' : mode==='detach' ? 'Ngừng nhận' : 'Khôi phục'"
      @close="close" @confirm="update(sheet)">
      <UiAlert v-if="error" role="alert" tone="error">{{ error }}</UiAlert>
      <template v-if="comparing">
        <p class="text-body font-semibold">{{ sheet.template?.title }}: bản {{ sheet.template?.version }} → {{ comparing.next.version }}</p>
        <p v-if="comparing.mappingChanged" class="text-body">Mẫu mới dùng cột khác để nhắc. Lời nhắc của bạn vẫn theo các cột cũ. Muốn đổi, mở “Nhắc đến hạn”.</p>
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
      <p v-else class="text-body">{{ mode==='detach' ? 'Bạn vẫn dùng sổ như cũ. Khi mẫu có bản mới, sổ này không theo nữa.' : 'Tên sổ và tên các cột trở về như trước lần cập nhật gần nhất.' }}</p>
      <p class="text-body text-steel">Dữ liệu, chia sẻ và lời nhắc giữ nguyên.</p>
    </UiDialog>
    <UiAlert v-if="error && !mode && !incoming && !exporting" tone="error">{{ error }}</UiAlert>
    <UiDialog v-if="incoming" open title="Tạo sổ từ mẫu" confirm-label="Tạo sổ" :busy="busy" :confirm-disabled="!name" @confirm="create" @close="incoming=undefined; error=''">
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <UiField id="hub-book" label="Tên sổ của bạn"><input id="hub-book" v-model.trim="name" :class="input" maxlength="80"></UiField>
      <ul class="divide-y divide-ash">
        <li v-for="f in incoming.fields" :key="f.name" class="flex flex-wrap justify-between gap-2 py-2 text-body wrap-anywhere">
          <span>{{ f.name }}</span><span class="text-steel">{{ types[f.type] }}{{ f.required ? ' · Phải điền' : '' }}</span>
        </li>
      </ul>
      <p v-if="incoming.kind==='automation'" class="text-body">Mẫu này nhắc {{ incoming.fields[incoming.inspection.team].name }} khi đến {{ incoming.fields[incoming.inspection.due].name }}. Lời nhắc đang tắt, bạn bật trong “Nhắc đến hạn”.</p>
      <p class="text-body text-steel">Sổ mới chưa có dòng nào và chỉ bạn thấy.</p>
    </UiDialog>
    <UiDialog v-if="exporting && sheet" open title="Lưu làm mẫu" confirm-label="Tải tệp mẫu" :busy="busy" @confirm="download(sheet)" @close="exporting=false; error=''">
      <UiField id="hub-title" v-slot="{ attrs }" label="Tên mẫu" hint="Người dùng mẫu sẽ thấy tên này." :error="error"><input id="hub-title" v-bind="attrs" v-model.trim="name" :class="input" maxlength="80" @input="technical || (slug = codeOf(name))"></UiField>
      <p class="text-body wrap-anywhere">Mẫu gồm các cột: {{ sheet.fields.filter(f => !f.hidden).map(f => f.name).join(' · ') }}</p>
      <label v-if="inspection" class="flex items-center gap-2 text-body"><input v-model="include" type="checkbox">Kèm cách nhắc đến hạn</label>
      <p class="text-body text-steel">Tệp chỉ có tên và loại cột. Dữ liệu và chia sẻ ở lại sổ của bạn.</p>
      <UiDisclosure v-model:open="technical" summary="Chi tiết kỹ thuật">
        <div class="space-y-3">
          <UiField id="hub-code" label="Mã mẫu" hint="Chữ thường không dấu, số và gạch ngang."><input id="hub-code" v-model.trim="slug" :class="input" maxlength="40"></UiField>
          <UiField id="hub-version" label="Phiên bản" hint="Tăng số này khi đưa ra bản mới của cùng một mẫu."><input id="hub-version" v-model.trim="version" :class="input"></UiField>
        </div>
      </UiDisclosure>
    </UiDialog>
  </div>
</template>
