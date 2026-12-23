<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { UploadFileResponse } from '../../../../../server/requests/types.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import { api } from '../../../core/api.ts'
import FileImage from './FileImage.vue'
import { MAX_PHOTOS, photoKeys, toJpeg } from './capture.ts'

const props = defineProps({ id: String, task: { type: String, default: '' } })
const value = defineModel({ type: String, default: '' })
const keys = computed(() => photoKeys(value.value))
const busy = ref(false)
const error = ref('')
const camera = ref<HTMLInputElement>(null!)
const gallery = ref<HTMLInputElement>(null!)

async function pick(event: Event) {
  const files = [...(event.target as HTMLInputElement).files!]
  ;(event.target as HTMLInputElement).value = ''
  error.value = ''
  busy.value = true
  const next = [...keys.value]
  try {
    for (const file of files) {
      if (next.length >= MAX_PHOTOS) { error.value = `Mỗi mục chỉ đính kèm tối đa ${MAX_PHOTOS} ảnh.`; break }
      const blob = await toJpeg(file)
      const { key } = await api<UploadFileResponse>('/files', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg', 'X-File-Name': 'anh.jpg' } })
      next.push(key)
    }
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    value.value = next.length ? JSON.stringify(next) : ''
    busy.value = false
  }
}
const remove = (k: string) => { const rest = keys.value.filter((x) => x !== k); value.value = rest.length ? JSON.stringify(rest) : '' }
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap gap-2">
      <UiButton :disabled="busy || keys.length >= MAX_PHOTOS" class="min-h-11" @click="camera.click()">Chụp ảnh</UiButton>
      <UiButton :disabled="busy || keys.length >= MAX_PHOTOS" class="min-h-11" @click="gallery.click()">Chọn ảnh</UiButton>
    </div>
    <input :id="props.id" ref="camera" type="file" accept="image/*" capture="environment" class="sr-only" aria-label="Chụp ảnh" @change="pick" />
    <input ref="gallery" type="file" accept="image/*" multiple class="sr-only" aria-label="Chọn ảnh từ máy" @change="pick" />
    <p v-if="busy" class="text-small text-fog" role="status">Đang xử lý và tải ảnh…</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <ul v-if="keys.length" class="flex flex-wrap gap-3">
      <li v-for="k in keys" :key="k" class="flex flex-col items-start gap-1">
        <FileImage :file-key="k" :task="task" thumb />
        <UiButton variant="quiet-danger" :disabled="busy" class="min-h-11" @click="remove(k)">Bỏ ảnh</UiButton>
      </li>
    </ul>
  </div>
</template>
