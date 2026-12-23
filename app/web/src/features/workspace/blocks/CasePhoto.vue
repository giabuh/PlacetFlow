<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One picture of a case. The address needs the bearer token, so the bytes are fetched and shown from an object URL.
     ink: a signature, never cropped.
     cover: the top of a card, which is a button itself, so nothing in it can be pressed; asked for when it is about to be seen. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { useFile } from '../records.ts'

const props = defineProps<{ id: string; field: string; at: number; name: string; size: 'thumb' | 'ink' | 'full' | 'cover' }>()
const box = ref<HTMLElement | null>(null)
const near = ref(props.size !== 'cover' || typeof IntersectionObserver !== 'function')
let sight: IntersectionObserver | undefined
onMounted(() => {
  if (near.value) return
  sight = new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) { near.value = true; sight!.disconnect() } }, { rootMargin: '200px' })
  sight.observe(box.value!)
})
const { found, error, loading, load } = useFile(() => near.value ? { id: props.id, field: props.field, at: props.at } : null)
const url = ref('')
const broken = ref(false)
const drop = () => { if (url.value) URL.revokeObjectURL(url.value); url.value = '' }
watch(found, (blob) => { drop(); broken.value = false; if (blob) url.value = URL.createObjectURL(blob) }, { immediate: true })
onBeforeUnmount(() => { sight?.disconnect(); drop() })
const SHAPE = { thumb: 'size-28 object-cover', ink: 'max-h-28 max-w-full object-contain', full: 'max-h-80 max-w-full object-contain', cover: 'h-36 w-full object-cover' }
const BOX = { thumb: 'size-28', ink: 'size-28', full: 'h-36 w-full', cover: 'h-36 w-full' }
</script>

<template>
  <span ref="box" class="block" :class="size === 'cover' && 'w-full'">
    <img v-if="url && !error && !broken && size === 'cover'" :src="url" :alt="name" class="block rounded-md border border-ash bg-paper" :class="SHAPE.cover" @error="broken = true">
    <a v-else-if="url && !error && !broken" :href="url" target="_blank" rel="noopener" class="block w-fit rounded-md" :aria-label="`${name} (mở ảnh đầy đủ)`">
      <img :src="url" :alt="name" class="block rounded-md border border-ash bg-paper hover:border-blue" :class="SHAPE[size]" @error="broken = true">
    </a>
    <span v-else class="flex flex-col items-center justify-center gap-1 rounded-md border border-ash bg-paper p-2 text-center text-small font-normal text-steel" :class="BOX[size]" :role="size === 'cover' ? undefined : 'status'">
      <template v-if="(error || broken) && !loading">
        Không tải được ảnh.
        <UiButton v-if="size !== 'cover'" variant="quiet" :aria-label="`Thử lại: ${name}`" class="min-h-6" @click="load">Thử lại</UiButton>
      </template>
      <template v-else>Đang tải ảnh…</template>
    </span>
  </span>
</template>
