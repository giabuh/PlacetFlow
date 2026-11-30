<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- An uploaded image. /api/files needs the bearer token, so the bytes are fetched and shown from an object URL. -->
<script setup lang="ts">
// @ts-nocheck
import { onBeforeUnmount, ref, watchEffect } from 'vue'
import { api } from '../../../core/api.ts'
import { fileUrl } from './capture.ts'

const props = defineProps({ fileKey: { type: String, required: true }, alt: { type: String, default: 'Ảnh đã tải lên' }, thumb: Boolean, task: { type: String, default: '' } })
const url = ref('')
const failed = ref(false)
let live = ''
let gone = false
watchEffect(async () => {
  const key = props.fileKey
  const path = fileUrl(key, props.task)
  failed.value = false
  try {
    const blob = await api(path)
    if (key !== props.fileKey || gone) return
    if (live) URL.revokeObjectURL(live)
    live = url.value = URL.createObjectURL(blob)
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => { gone = true; if (live) URL.revokeObjectURL(live) })
</script>

<template>
  <a v-if="url" :href="url" target="_blank" rel="noopener" :aria-label="`${alt} (mở ảnh đầy đủ)`">
    <img :src="url" :alt="alt" :class="thumb ? 'size-24 rounded-md border border-ash object-cover' : 'max-h-40 rounded-md border border-ash bg-canvas'" />
  </a>
  <span v-else class="text-small text-fog">{{ failed ? 'Không tải được ảnh.' : 'Đang tải ảnh…' }}</span>
</template>
