<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The start of a new process. What is typed narrows one list of templates, so without a model it is called a search; with one the same
     box also takes a description. A blank process and files stand after it. -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import type { CanvasTemplateItem } from '../../../../../server/canvas/types.ts'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import UiButton from '../../../ui/UiButton.vue'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import { plain } from '../../../ui/table.ts'
import { config, t } from '../../../core/terms.ts'
import { cleanText } from '../model/text.ts'

const emit = defineEmits(['describe', 'blank', 'files', 'template', 'app', 'install'])
const props = defineProps({ templates: { type: Array as PropType<CanvasTemplateItem[]>, default: () => [] }, canInstall: Boolean })
const text = ref('')
const fileInput = ref<HTMLInputElement | null>(null)

// The two every organization asks for first stand first.
const FIRST = ['nghi phep', 'mua sam']
const rank = (name: string) => { const at = FIRST.findIndex((w) => plain(name).includes(w)); return at < 0 ? FIRST.length : at }
const all = computed(() => {
  const own = applicationTemplates.map((m) => ({ id: m.id, kind: 'app' as const, name: m.name, detail: m.steps.map((s) => s.name).join(' → '), words: plain(`${m.name} ${m.subject} ${m.summary}`) }))
  const names = new Set(own.map((m) => plain(m.name)))
  const more = props.templates.filter((m) => !names.has(plain(m.name))).map((m) => ({ id: m.id, kind: 'template' as const, name: m.name, detail: m.description ?? '', words: plain(`${m.name} ${m.description ?? ''}`) }))
  return [...own, ...more].sort((a, b) => rank(a.name) - rank(b.name))
})
// A whole sentence matches by the words it shares with a template, the closest first; "xin", "duyệt" and the like tell nothing apart.
const COMMON = new Set('toi muon can lam tao mot cho cua va hoac roi thi la xin gui duyet quy trinh don de nghi nhan vien truong phong'.split(' '))
const found = computed(() => {
  const words = plain(text.value).split(/[^a-z0-9]+/).filter((w) => w.length > 1), telling = words.filter((w) => !COMMON.has(w)), asked = telling.length ? telling : words
  if (!asked.length) return all.value
  return all.value.map((m) => ({ m, hits: asked.filter((w) => new RegExp(`\\b${w}`).test(m.words)).length })).filter((x) => x.hits).sort((a, b) => b.hits - a.hits).map((x) => x.m)
})
// The assistant takes 20 to 4000 characters; a shorter idea opens it with nothing sent.
// Enter does what the screen says: with a model it draws, without one it opens the closest template.
function enter() {
  if (config.value.ai) return describe()
  const [first] = found.value
  if (first && text.value.trim()) emit(first.kind, first.id)
}
const describe = () => { const said = cleanText(text.value).trim(); emit('describe', said.length >= 20 ? said : '') }
const files = (list: FileList | File[] | null | undefined) => list?.length && emit('files', [...list])
// Clear the pick so choosing the same file again fires change.
const pick = (e: Event) => { files((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = '' }
const openPicker = () => fileInput.value?.click?.()
</script>

<template>
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-5 py-4">
    <div class="flex flex-col gap-3">
      <h2 class="text-heading font-semibold"><label for="start-search">{{ config.ai ? `Bạn muốn làm ${t('quyTrinh')} gì?` : 'Tìm mẫu' }}</label></h2>
      <p v-if="!config.ai" class="text-body text-slate">Chọn một mẫu gần giống, rồi sửa các bước.</p>
      <input id="start-search" :value="text" type="text" autocomplete="off" maxlength="4000" :class="input" 
        :placeholder="config.ai ? 'Ví dụ: xin nghỉ phép, trưởng phòng duyệt' : 'Ví dụ: nghỉ phép'" @keydown.enter.prevent="!$event.isComposing && enter()" @input="text = ($event.target as HTMLInputElement).value" />
      <p class="sr-only" role="status">{{ text.trim() ? `${found.length} mẫu phù hợp` : '' }}</p>
    </div>
    <ul v-if="found.length" class="grid grid-cols-1 gap-2 @2xl:grid-cols-2" aria-label="Mẫu">
      <li v-for="m in found" :key="m.kind + m.id">
        <button :id="m.kind === 'app' ? `start-app-${m.id}` : `start-template-${m.id}`" type="button"
          class="flex h-full w-full cursor-pointer flex-col items-start gap-1 rounded-card border border-ash bg-canvas p-3 text-left hover:border-blue hover:bg-paper-soft"
          @click="emit(m.kind, m.id)">
          <span class="text-body font-semibold">{{ m.name }}</span>
          <span class="text-small text-slate">{{ m.detail }}</span>
        </button>
      </li>
    </ul>
    <p v-else id="start-none" class="rounded-card border border-ash bg-canvas p-4 text-body text-slate">Chưa có mẫu nào giống vậy{{ config.ai ? '' : ': thử một hai chữ ngắn hơn' }}. {{ config.ai ? 'Để AI vẽ theo lời bạn tả, hoặc tự tạo từng bước.' : 'Bạn tự tạo từng bước được, bắt đầu từ biểu mẫu.' }}</p>
    <div class="flex flex-wrap gap-3">
      <UiButton v-if="config.ai" id="start-describe-go" icon="sparkles" @click="describe">Để AI vẽ theo mô tả</UiButton>
      <UiButton id="start-blank" icon="plus" @click="emit('blank')">Tự tạo từng bước</UiButton>
    </div>
    <UiDisclosure framed>
      <template #summary><span id="start-import">Mở từ tệp</span></template>
      <div class="flex flex-col gap-3">
        <div id="start-drop" class="flex flex-col items-center gap-2 rounded-card border border-dashed border-smoke bg-paper-soft p-4 text-center"
          @dragover.prevent @drop.prevent="files($event.dataTransfer?.files)">
          <p class="text-body text-slate">Kéo tệp {{ t('quyTrinh') }} vào đây (.zip, .bpmn20.xml, .dmn)</p>
          <input id="start-files" ref="fileInput" class="sr-only" type="file" multiple accept=".zip,.xml,.dmn" aria-label="Chọn tệp" tabindex="-1" @change="pick" />
          <UiButton id="start-pick" @click="openPicker">Chọn tệp từ máy</UiButton>
        </div>
        <div v-if="canInstall" class="flex flex-wrap items-center justify-between gap-3">
          <p class="min-w-0 flex-1 basis-60 text-body text-slate">Có gói đã đóng sẵn các bước, trang và sổ?</p>
          <UiButton id="start-install" @click="emit('install')">Cài từ gói</UiButton>
        </div>
      </div>
    </UiDisclosure>
  </div>
</template>
