<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The data map: every variable, searchable, and for the picked one the blocks that make it and the blocks that read it. -->
<script setup>
import { computed, ref } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { control } from '../../../ui/classes.js'
import { labelOf, variablesOf } from '../model/data-view.js'

const props = defineProps({
  dataMap: { type: Object, default: () => ({}) },
  graph: { type: Object, required: true },
  catalog: { type: Object, default: () => ({ sources: [] }) },
  variable: { type: String, default: null },
})
const emit = defineEmits(['pick', 'close'])
const q = ref('')
const rows = computed(() => variablesOf(props.dataMap).map((v) => ({ ...v, label: labelOf(props.graph, props.catalog, v.name) }))
  .filter((v) => `${v.name} ${v.label}`.toLowerCase().includes(q.value.trim().toLowerCase())))
const nameOf = (id) => props.graph.nodes.find((n) => n.id === id)?.name || id
const picked = computed(() => props.dataMap[props.variable] ?? null)
</script>

<template>
  <section class="flex max-h-80 w-80 flex-col gap-2 rounded-card border border-ash bg-canvas p-3 shadow-pop" aria-label="Bản đồ dữ liệu">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-title font-semibold">Bản đồ dữ liệu</h2>
      <UiButton id="d-close" size="sm" aria-label="Đóng bản đồ dữ liệu" @click="emit('close')">×</UiButton>
    </div>
    <input id="d-search" :class="[control, 'shrink-0']" type="search" maxlength="200" placeholder="Tìm biến" aria-label="Tìm biến" :value="q" @input="q = $event.target.value" />
    <p class="flex gap-3 text-small"><span class="text-green">● Tạo ra</span><span class="text-blue">● Dùng</span></p>
    <ul class="flex flex-col overflow-auto">
      <li v-for="(v, i) in rows" :key="v.name">
        <button :id="`d-var-${i}`" type="button" class="w-full cursor-pointer rounded-button px-2 py-1 text-left text-body hover:bg-paper"
          :class="v.name === variable ? 'bg-blue-tint text-blue-deep' : ''" :aria-pressed="v.name === variable" @click="emit('pick', v.name === variable ? null : v.name)">
          {{ v.label }}<span v-if="v.personal" class="ml-1" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân">🔒</span>
          <span v-if="v.label !== v.name" class="block text-small text-fog">{{ v.name }}</span>
        </button>
      </li>
      <li v-if="!rows.length" class="px-2 text-small text-fog">Không có biến nào.</li>
    </ul>
    <div v-if="picked" id="d-detail" class="border-t border-ash pt-2 text-small">
      <p class="text-green">Tạo ra: <template v-if="picked.producers.length">{{ picked.producers.map(nameOf).join(', ') }}</template><template v-else>chưa khối nào</template></p>
      <p class="text-blue">Dùng: <template v-if="picked.users.length">{{ picked.users.map(nameOf).join(', ') }}</template><template v-else>chưa khối nào</template></p>
    </div>
  </section>
</template>
