<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The data map: every variable, searchable, and for the picked one the blocks that make it and the blocks that read it. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiIconButton from '../../../ui/UiIconButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
import { nodeLabel } from '../model/labels.ts'
import { labelCtx } from '../model/label-ctx.ts'
import { isSystem, labelOf, variablesOf } from '../model/data-view.ts'
import type { CanvasCatalog, CanvasDataMap, CanvasGraph } from '../model/types.ts'

type DataRow = { name: string; personal: boolean; label: string; system: boolean }

const props = defineProps({
  dataMap: { type: Object as PropType<CanvasDataMap>, default: () => ({}) },
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, default: () => ({ sources: [] }) },
  variable: { type: String as PropType<string | null>, default: null },
})
const emit = defineEmits(['pick', 'close'])
const q = ref('')
const rows = computed((): DataRow[] => variablesOf(props.dataMap).map((v) => ({ ...v, label: labelOf(props.graph, props.catalog, v.name), system: isSystem(props.graph, v.name) }))
  .sort((a: DataRow, b: DataRow) => (a.system as unknown as number) - (b.system as unknown as number))
  .filter((v: DataRow) => v.label.toLowerCase().includes(q.value.trim().toLowerCase())))
// One running index across both groups keeps the d-var-N ids unique: user variables first, then the system ones.
const mine = computed(() => rows.value.filter((v) => !v.system))
const system = computed(() => rows.value.filter((v) => v.system))
const indexOf = (v: DataRow) => rows.value.indexOf(v)
const pickedSystem = computed(() => rows.value.some((v) => v.system && v.name === props.variable))
const openSystem = ref(false)
// A search or a picked system item opens the group by itself; only the person's own toggle is remembered, so clearing the search closes it again.
const forcedOpen = computed(() => pickedSystem.value || (q.value.trim() !== '' && system.value.length > 0))
const systemOpen = computed(() => openSystem.value || forcedOpen.value)
const onToggle = (e: Event) => { if ((e.target as HTMLDetailsElement).open !== forcedOpen.value) openSystem.value = (e.target as HTMLDetailsElement).open }
const nameOf = (id: string) => nodeLabel(props.graph, labelCtx(props.catalog), id)
const picked = computed(() => props.dataMap[props.variable!] ?? null)
</script>

<template>
  <section class="flex max-h-80 w-80 flex-col gap-2 rounded-card border border-ash bg-canvas p-3 shadow-overlay" aria-label="Bản đồ dữ liệu">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-title font-semibold">Bản đồ dữ liệu</h2>
      <UiIconButton id="d-close" icon="x" size="sm" label="Đóng bản đồ dữ liệu" @click="emit('close')" />
    </div>
    <input id="d-search" :class="[input, 'shrink-0']" type="search" maxlength="200" placeholder="Tìm dữ liệu" aria-label="Tìm dữ liệu" :value="q" @input="q = ($event.target as HTMLInputElement).value" />
    <p class="flex gap-3 text-small"><span class="text-green">● Tạo ra</span><span class="text-blue">● Dùng</span></p>
    <div class="flex flex-col overflow-auto">
      <ul class="flex flex-col">
        <li v-for="v in mine" :key="v.name">
          <button :id="`d-var-${indexOf(v)}`" type="button" class="w-full cursor-pointer rounded-button px-2 py-1 text-left text-body hover:bg-paper"
            :class="v.name === variable ? 'bg-blue-tint text-blue-deep' : ''" :aria-pressed="v.name === variable" @click="emit('pick', v.name === variable ? null : v.name)">
            {{ v.label }}<span v-if="v.personal" role="img" class="ml-1 inline-block align-middle" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân"><UiIcon name="lock" class="size-3.5" /></span>
          </button>
        </li>
        <li v-if="!rows.length" class="px-2 text-small text-fog">Chưa có dữ liệu nào.</li>
      </ul>
      <UiDisclosure v-if="system.length" id="d-system" :open="systemOpen" @toggle="onToggle" class="mt-1">
        <template #summary>Hệ thống tự ghi ({{ system.length }})</template>
        <ul class="flex flex-col">
          <li v-for="v in system" :key="v.name">
            <button :id="`d-var-${indexOf(v)}`" type="button" class="w-full cursor-pointer rounded-button px-2 py-1 text-left text-body hover:bg-paper"
              :class="v.name === variable ? 'bg-blue-tint text-blue-deep' : ''" :aria-pressed="v.name === variable" @click="emit('pick', v.name === variable ? null : v.name)">
              {{ v.label }}<span v-if="v.personal" role="img" class="ml-1 inline-block align-middle" title="Dữ liệu cá nhân" aria-label="Dữ liệu cá nhân"><UiIcon name="lock" class="size-3.5" /></span>
            </button>
          </li>
        </ul>
      </UiDisclosure>
    </div>
    <div v-if="picked" id="d-detail" class="border-t border-ash pt-2 text-small">
      <p class="text-green">Tạo ra: <template v-if="picked.producers.length">{{ picked.producers.map(nameOf).join(', ') }}</template><template v-else>chưa khối nào</template></p>
      <p class="text-blue">Dùng: <template v-if="picked.users.length">{{ picked.users.map(nameOf).join(', ') }}</template><template v-else>chưa khối nào</template></p>
    </div>
  </section>
</template>
