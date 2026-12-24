<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import type { PageLayout } from '../../../../../server/studio/presentation.ts'
import { resourceFormat } from '../../../../../server/studio/resource.ts'
import { createPresetWorker } from '../model/create-preset-worker.ts'
import { checkPreset, type Preset } from '../model/preset.ts'
import { readZip } from '../model/zip-read.ts'
import UiButton from '../../../ui/UiButton.vue'
import { textarea } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'

const props = defineProps<{layout?:PageLayout}>()
const emit = defineEmits<{ apply:[layout:PageLayout] }>()
const header = {format:resourceFormat,id:'mau-huong-dan',version:'1.0.0',title:'Hướng dẫn xếp lớp'}
const example = {...header,kind:'component',layout:{columns:1,density:'normal',notes:[
  {section:'form',style:'accent',text:'Kiểm tra tên lớp trước khi xác nhận.'},
]}}
const source = ref('')
const checked = ref<Preset>()
const picker = ref<HTMLInputElement>()
const error = ref('')
const busy = ref(false)
const message = ref('')
const names = {blue:'Xanh dương',indigo:'Chàm',teal:'Xanh ngọc'}
let mounted = true
onBeforeUnmount(()=>{mounted=false})
function reset() {
  checked.value = undefined
  error.value = message.value = ''
}
function sample(theme:boolean) {
  reset()
  source.value = JSON.stringify(theme ? {...header,id:'xanh-ngoc',kind:'theme',title:names.teal,palette:'teal'} : example,null,2)
}
async function preview(file?:File) {
  if (busy.value) return
  reset()
  busy.value = true
  try {
    if (file) {
      if (file.size>1024*1024) throw new Error('Chọn tệp dưới 1 MB.')
      const raw = file.name.toLowerCase().endsWith('.zip')
        ? (await readZip(new Uint8Array(await file.arrayBuffer()),'resource'))[0]?.content : await file.text()
      if (raw.length>16384) throw new Error('Tệp giao diện vượt quá 16 KB.')
      source.value = raw
    }
    const item = await checkPreset(source.value, createPresetWorker)
    if (mounted) checked.value = item
  } catch(e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
function pick() {
  const file = picker.value?.files?.[0]
  if (!file) return
  picker.value!.value = ''
  return preview(file)
}
function apply(item:Preset) {
  const layout:PageLayout = props.layout ?? {columns:2,density:'normal',notes:[]}
  emit('apply',item.kind==='theme' ? {...layout,palette:item.palette}
    : {...item.layout,...(layout.palette && {palette:layout.palette})})
  message.value = 'Đã áp dụng vào bản nháp. Kiểm tra trang trước khi đưa vào sử dụng.'
  checked.value = undefined
}
function download(item:Preset) {
  const link = document.createElement('a')
  link.download = 'resource.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(item,null,2)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
</script>

<template>
  <UiDisclosure summary="Giao diện từ Kho mẫu và trình sửa JSON" class="border-y border-ash py-3">
<div class="space-y-3">
    <p class="text-small text-steel">Mở mẫu hoặc sửa JSON. Màu và hướng dẫn chỉ áp dụng cho trang xếp lớp.</p>
    <div class="flex flex-wrap gap-2">
      <input ref="picker" hidden type="file" accept=".zip,.json" @change="pick">
      <UiButton :disabled="busy" @click="picker?.click()">Mở tệp từ Kho mẫu</UiButton>
      <UiButton :disabled="busy" variant="quiet" @click="sample(false)">Mẫu hướng dẫn</UiButton>
      <UiButton :disabled="busy" variant="quiet" @click="sample(true)">Mẫu màu</UiButton>
    </div>
    <textarea id="studio-json" v-model="source" :disabled="busy" aria-label="Mã JSON giao diện" rows="6" maxlength="16384" :class="textarea" spellcheck="false" @input="reset"></textarea>
    <UiButton :disabled="busy || !source.trim()" @click="preview()">Kiểm tra mẫu</UiButton>
    <p v-if="error" class="text-body text-red-deep" role="alert">{{ error }}</p>
    <p v-if="message" role="status" class="text-body">{{ message }}</p>
    <div v-if="checked" class="space-y-2">
      <p class="text-body font-semibold wrap-anywhere">{{ checked.title }} · {{ checked.version }}</p>
      <p v-if="checked.kind==='theme'" :data-accent="checked.palette" class="p-2 text-body">Màu nhấn · {{ names[checked.palette] }}</p>
      <p v-else class="text-body">Thay bố cục và hướng dẫn hiện có bằng {{ checked.layout.columns }} cột và {{ checked.layout.notes.length }} hướng dẫn.</p>
      <div class="flex flex-wrap gap-2">
        <UiButton @click="apply(checked)">Áp dụng vào bản nháp</UiButton>
        <UiButton variant="quiet" @click="download(checked)">Tải resource.json</UiButton>
      </div>
    </div>
  </div>
</UiDisclosure>
</template>
