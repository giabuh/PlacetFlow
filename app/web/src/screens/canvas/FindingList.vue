<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the last check found, errors first. A row with a block leads to that block; one without leads to the process's own settings. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({ findings: { type: Array, default: () => [] } })
const emit = defineEmits(['pick', 'close'])
const rows = computed(() => [...props.findings].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1)))
</script>

<template>
  <section class="flex max-h-80 w-80 flex-col rounded-card border border-ash bg-canvas shadow-pop" aria-label="Danh sách lỗi">
    <div class="flex items-center justify-between gap-2 border-b border-ash px-3 py-2">
      <h2 class="text-title font-semibold">Danh sách lỗi</h2>
      <UiButton id="c-list-close" size="sm" aria-label="Đóng danh sách lỗi" @click="emit('close')">×</UiButton>
    </div>
    <p v-if="!rows.length" class="p-3 text-small text-fog">Không có lỗi nào.</p>
    <ul v-else class="flex flex-col overflow-auto p-1">
      <li v-for="(f, i) in rows" :key="i">
        <button :id="`c-finding-${i}`" type="button" class="w-full cursor-pointer rounded-button px-2 py-1.5 text-left text-body hover:bg-paper"
          :class="f.severity === 'error' ? 'text-red-deep' : 'text-amber'" @click="emit('pick', f)">
          {{ f.severity === 'error' ? '⚠' : '•' }} {{ f.message }}
        </button>
      </li>
    </ul>
  </section>
</template>
