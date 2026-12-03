<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The side panel of a selected collapsed group (spec 2026-11-11 nhom-khoi §1.4): its members (click one to open the group and select
     it) and the buttons "Mở nhóm", "Đổi tên" (manual groups) and "Bỏ nhóm". Props and events only; the screen turns them into ops. -->
<script setup lang="ts">
import { computed, nextTick, ref, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { titleOf } from '../model/blocks.ts'
import { control } from '../../../ui/classes.ts'
import type { CanvasGraph, CanvasGroup, CanvasNode } from '../model/types.ts'

const props = defineProps({
  group: { type: Object as PropType<CanvasGroup>, required: true }, // { id, name, auto, nodes }
  graph: { type: Object as PropType<CanvasGraph>, required: true },
})
const emit = defineEmits(['open', 'rename', 'ungroup', 'pick', 'close'])
const members = computed(() => (props.group.nodes.map((id) => props.graph.nodes.find((n) => n.id === id)).filter(Boolean) as CanvasNode[])
  .map((n) => ({ id: n.id, name: n.name?.trim() ? n.name : titleOf(n.kind), kind: titleOf(n.kind) })))
const renaming = ref(false)
const box = ref<HTMLInputElement | null>(null)
async function editName() {
  renaming.value = true
  await nextTick()
  box.value?.focus?.()
}
// Focus goes back to the button that opened the field.
async function stopRenaming() {
  renaming.value = false
  await nextTick()
  document.getElementById('gp-rename')?.focus?.()
}
function rename(value: string) {
  if (value.trim() && value.trim() !== props.group.name) emit('rename', value.trim())
  stopRenaming()
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" :aria-label="`Nhóm ${group.name}`" @keydown.esc="emit('close')">
    <header class="flex items-start gap-2.5">
      <span class="grid size-9 flex-none place-items-center rounded-lg bg-blue-tint text-heading font-bold text-blue" aria-hidden="true">{{ group.auto ? '↻' : '▣' }}</span>
      <div class="min-w-0 flex-1">
        <UiField v-if="renaming" id="gp-name-input" label="Tên nhóm">
          <input id="gp-name-input" ref="box" :class="control" maxlength="200" :value="group.name"  @change="rename(($event.target as HTMLInputElement).value)"
            @keydown.enter.prevent="rename(($event.target as HTMLInputElement).value)" @keydown.esc.stop="stopRenaming" @blur="renaming = false" />
        </UiField>
        <template v-else>
          <h2 id="gp-name" class="min-w-0 text-title font-semibold text-charcoal line-clamp-2 wrap-anywhere">{{ group.name }}</h2>
          <p class="mt-0.5 text-micro text-fog">{{ group.auto ? 'Nhóm tự nhận ra: các bước kiểm tra lại' : 'Nhóm tự gom' }} · {{ members.length }} khối</p>
        </template>
      </div>
      <UiButton id="gp-close" size="sm" aria-label="Đóng bảng nhóm" @click="emit('close')">×</UiButton>
    </header>
    <div class="flex flex-wrap gap-2">
      <UiButton id="gp-open" variant="primary" @click="emit('open')">Mở nhóm</UiButton>
      <UiButton v-if="!group.auto" id="gp-rename" @click="editName">Đổi tên</UiButton>
      <UiButton id="gp-ungroup" variant="danger" @click="emit('ungroup')">Bỏ nhóm</UiButton>
    </div>
    <section class="flex flex-col gap-1">
      <h3 class="text-label font-semibold uppercase tracking-wider text-fog">Các khối trong nhóm</h3>
      <ol class="flex flex-col gap-1">
        <li v-for="(m, i) in members" :key="m.id">
          <button :id="`gp-member-${m.id}`" type="button" class="flex w-full cursor-pointer items-center gap-2 rounded-md border border-ash px-2 py-1.5 text-left text-body hover:border-blue hover:bg-blue-tint" @click="emit('pick', m.id)">
            <span class="w-5 shrink-0 text-right text-small text-fog">{{ i + 1 }}</span>
            <span class="min-w-0 flex-1 truncate font-medium">{{ m.name }}</span>
            <span class="shrink-0 text-micro text-fog">{{ m.kind }}</span>
          </button>
        </li>
      </ol>
    </section>
  </section>
</template>
