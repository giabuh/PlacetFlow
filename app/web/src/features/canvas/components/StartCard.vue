<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The ways to start. Templates come first; drawing, describing and what comes from a file stand after them. -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import type { CanvasTemplateItem } from '../../../../../server/canvas/types.ts'
import { applicationTemplates as apps } from '../../../../../server/studio/templates.ts'
import UiButton from '../../../ui/UiButton.vue'
import { area } from '../../../ui/classes.ts'
import { config, t } from '../../../core/terms.ts'
import { cleanText } from '../model/text.ts'

const emit = defineEmits(['describe', 'blank', 'files', 'template', 'app', 'install'])
defineProps({ templates: { type: Array as PropType<CanvasTemplateItem[]>, default: () => [] }, canInstall: Boolean })
const text = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const length = computed(() => text.value.trim().length)
const ready = computed(() => length.value >= 20 && length.value <= 4000)
const describe = () => ready.value && emit('describe', cleanText(text.value).trim())
const files = (list: FileList | File[] | null | undefined) => list?.length && emit('files', [...list])
// Clear the pick so choosing the same file again fires change.
const pick = (e: Event) => { files((e.target as HTMLInputElement).files); (e.target as HTMLInputElement).value = '' }
const openPicker = () => fileInput.value?.click?.()
const onDropKey = (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    openPicker()
  }
}
const tile = 'flex h-full flex-col gap-3 rounded-card border border-smoke bg-canvas p-4'
</script>

<template>
  <!-- display:contents: the cards are cells of the grid in Canvas.vue. -->
  <div class="contents">
    <section class="col-span-full flex flex-col gap-3 rounded-card border border-smoke bg-canvas p-4" aria-labelledby="start-apps">
      <div class="min-w-0">
        <h3 id="start-apps" class="text-title font-semibold">Tạo ứng dụng từ mẫu</h3>
        <p class="text-small text-slate">Chọn mẫu gần với công việc của bạn rồi giao nhóm phụ trách. Mọi bước, mục nhập và trang đều sửa được sau đó.</p>
      </div>
      <ul class="grid grid-cols-1 gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3">
        <li v-for="m in apps" :key="m.id">
          <button :id="`start-app-${m.id}`" type="button"
            class="flex h-full w-full cursor-pointer flex-col items-start gap-1 rounded-card border border-smoke bg-canvas p-3 text-left hover:border-blue hover:bg-paper-soft"
            @click="emit('app', m.id)">
            <span class="text-body font-semibold">{{ m.name }}</span>
            <span class="text-small text-slate">Theo dõi: {{ m.subject }}</span>
            <span class="text-small text-fog">{{ m.steps.map((s) => s.name).join(' → ') }}</span>
          </button>
        </li>
      </ul>
      <template v-if="templates.length">
        <h4 class="mt-1 text-body font-semibold">Mở {{ t('quyTrinh') }} mẫu</h4>
        <ul class="grid grid-cols-1 gap-2 @2xl:grid-cols-2 @4xl:grid-cols-3">
          <li v-for="m in templates" :key="m.id">
            <button :id="`start-template-${m.id}`" type="button"
              class="flex h-full w-full cursor-pointer flex-col items-start gap-0.5 rounded-card border border-smoke bg-canvas p-3 text-left hover:border-blue hover:bg-paper-soft"
              @click="emit('template', m.id)">
              <span class="text-body font-medium">{{ m.name }}</span>
              <span v-if="m.description" class="text-small text-slate">{{ m.description }}</span>
            </button>
          </li>
        </ul>
      </template>
    </section>
    <section :class="[tile, config.ai.forms ? '@4xl:col-span-2' : 'col-span-full']">
      <h3 class="text-title font-semibold">Bắt đầu từ trống</h3>
      <p class="text-body text-slate">Bắt đầu với một khung trống và kéo các khối vào.</p>
      <UiButton id="start-blank" class="mt-auto w-full" @click="emit('blank')">Bắt đầu vẽ</UiButton>
    </section>
    <section v-if="config.ai.forms" :class="[tile, '@4xl:col-span-2']">
      <h3 class="text-title font-semibold">Mô tả bằng lời, AI vẽ giúp</h3>
      <label for="start-describe" class="text-small text-slate">Mô tả {{ t('quyTrinh') }} bạn muốn (20 đến 4000 ký tự)</label>
      <textarea id="start-describe" :value="text" @input="text = ($event.target as HTMLTextAreaElement).value" :class="[area, 'flex-1']" rows="3" maxlength="4000"></textarea>
      <UiButton id="start-describe-go" class="mt-auto w-full" :disabled="!ready" @click="describe">Vẽ giúp tôi</UiButton>
    </section>
    <details class="col-span-full rounded-card border border-smoke bg-canvas">
      <summary id="start-import" class="cursor-pointer rounded-card p-4 text-title font-semibold hover:bg-paper-soft">Nhập từ tệp</summary>
      <div class="grid gap-4 px-4 pb-4 @2xl:grid-cols-2">
        <div v-if="canInstall" class="flex flex-col gap-3">
          <h4 class="text-body font-semibold">Gói ứng dụng</h4>
          <p class="text-small text-slate">Cài một ứng dụng đã đóng gói, gồm các bước, trang và sổ cần có.</p>
          <UiButton id="start-install" class="mt-auto w-full" @click="emit('install')">Cài từ gói ứng dụng</UiButton>
        </div>
        <div class="flex flex-col gap-3">
          <h4 class="text-body font-semibold">Gói hoặc tệp {{ t('quyTrinh') }}</h4>
          <div id="start-drop" role="button" tabindex="0"
            class="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-card border border-dashed border-smoke bg-paper-soft p-4 text-center hover:bg-paper"
            @click="openPicker" @keydown="onDropKey" @dragover.prevent @drop.prevent="files($event.dataTransfer?.files)">
            <span class="text-body font-medium text-slate">Kéo tệp vào đây</span>
            <span class="text-micro text-fog">.zip, .bpmn20.xml, .dmn</span>
          </div>
          <input id="start-files" ref="fileInput" class="sr-only" type="file" multiple accept=".zip,.xml,.dmn" aria-label="Chọn tệp" tabindex="-1" @change="pick" />
          <UiButton id="start-pick" class="mt-auto w-full" @click="openPicker">Chọn tệp từ máy</UiButton>
        </div>
      </div>
    </details>
  </div>
</template>
