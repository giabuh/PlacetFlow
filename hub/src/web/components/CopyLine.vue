<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import UiButton from '@core-ui/UiButton.vue'

const props = defineProps<{ text: string; label: string }>()
const said = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
async function copy() {
  try { await navigator.clipboard.writeText(props.text); said.value = 'Đã sao chép' } catch { said.value = 'Hãy chọn dòng này rồi sao chép bằng tay' }
  clearTimeout(timer)
  timer = setTimeout(() => { said.value = '' }, 3000)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <code class="min-w-0 grow basis-48 rounded-input border border-ash bg-paper-soft px-3 py-1.5 font-mono text-micro break-all select-all">{{ text }}</code>
    <UiButton size="sm" icon="copy" :aria-label="label" @click="copy">Sao chép</UiButton>
    <span role="status" class="text-micro text-fog" :class="said ? 'basis-full' : 'sr-only'">{{ said }}</span>
  </div>
</template>
