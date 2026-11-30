<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
const props = defineProps({ text: { type: String, required: true }, label: { type: String, default: 'Chép dòng này' } })
const done = ref(false)
const failed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
async function copy() {
  try { await navigator.clipboard.writeText(props.text); done.value = true; failed.value = false } catch { failed.value = true; done.value = false }
  clearTimeout(timer)
  timer = setTimeout(() => { done.value = false; failed.value = false }, 2000)
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="my-1.5 flex items-center gap-2 rounded-input bg-ink px-2.5 py-2 text-slate-200">
    <code class="min-w-0 flex-1 break-all font-mono text-small text-[#e2e8f0]">{{ text }}</code>
    <button type="button" :aria-label="label" class="shrink-0 cursor-pointer rounded-button border border-[#334155] bg-[#1e293b] px-2.5 py-1 text-small text-[#e2e8f0] hover:bg-[#334155]" @click="copy">
      {{ done ? 'Đã chép' : failed ? 'Không chép được' : 'Chép' }}
    </button>
  </div>
</template>
