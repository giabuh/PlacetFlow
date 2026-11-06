<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The three ways to start a process: describe it to the assistant, draw it, or load a package. -->
<script setup>
import { ref, computed } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { area } from '../../../ui/classes.js'
import { t } from '../../../core/terms.js'
import { cleanText } from '../model/text.js'

const emit = defineEmits(['describe', 'blank', 'files'])
const text = ref('')
const length = computed(() => text.value.trim().length)
const ready = computed(() => length.value >= 20 && length.value <= 4000)
const describe = () => ready.value && emit('describe', cleanText(text.value).trim())
const files = (list) => list?.length && emit('files', [...list])
// Clear the pick so choosing the same file again fires change.
const pick = (e) => { files(e.target.files); e.target.value = '' }
const tile = 'flex flex-col gap-3 rounded-card border border-smoke bg-canvas p-4'
</script>

<template>
  <div class="grid gap-4 md:grid-cols-3">
    <section :class="tile">
      <h3 class="text-title font-semibold">✦ Mô tả bằng lời, AI vẽ giúp</h3>
      <label for="start-describe" class="text-small text-slate">Mô tả {{ t('quyTrinh') }} bạn muốn (20 đến 4000 ký tự)</label>
      <textarea id="start-describe" :value="text" @input="text = $event.target.value" :class="area" rows="5" maxlength="4000"></textarea>
      <UiButton id="start-describe-go" variant="primary" :disabled="!ready" @click="describe">Vẽ giúp tôi</UiButton>
    </section>
    <section :class="tile">
      <h3 class="text-title font-semibold">▷ Tự vẽ từ đầu</h3>
      <p class="text-body text-slate">Bắt đầu với một khung trống và kéo các khối vào.</p>
      <UiButton id="start-blank" @click="emit('blank')">Bắt đầu vẽ</UiButton>
    </section>
    <section :class="tile">
      <h3 class="text-title font-semibold">⇧ Nạp gói có sẵn</h3>
      <div id="start-drop" class="rounded-card border border-dashed border-silver p-4 text-center text-body text-slate"
        @dragover.prevent @drop.prevent="files($event.dataTransfer?.files)">
        Kéo tệp vào đây
      </div>
      <input id="start-files" class="w-full text-small file:mr-3 file:h-9 file:cursor-pointer file:rounded-button file:border file:border-ash file:bg-canvas file:px-3.5 file:text-body file:font-medium hover:file:bg-paper" type="file" multiple accept=".zip,.xml,.dmn" aria-label="Chọn tệp" @change="pick" />
    </section>
  </div>
</template>
