<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The side panel of a selected collapsed group (spec 2026-11-11 nhom-khoi §1.4): its members (click one to open the group and select
     it) and the buttons "Mở nhóm", "Đổi tên" (manual groups) and "Bỏ nhóm". Props and events only; the screen turns them into ops. -->
<script setup lang="ts">
import { computed, nextTick, ref, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { childBlocks, extractChild } from '../../../../../server/canvas/child.ts'
import { setClipboard } from '../model/clipboard.ts'
import { titleOf } from '../model/blocks.ts'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiIconButton from '../../../ui/UiIconButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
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
const version = ref('1.0.0')
const inputs = ref<string[]>([])
const outputs = ref<string[]>([])
const status = ref('')
const available = computed(() => props.graph.nodes.find(n => n.kind === 'start')?.props.fields.filter(f =>
  !f.personal && !f.hint && !f.meaning && (f.type === 'string' || f.type === 'long')) ?? [])
const snapshot = computed(() => {
  try { return { child:extractChild(props.graph,props.group,version.value,inputs.value,outputs.value) } }
  catch (err) { return { error:(err as Error).message } }
})
function copyNode() {
  if (!snapshot.value.child) return
  setClipboard(childBlocks(snapshot.value.child))
  status.value = 'Đã sao chép các bước. Dán vào khung vẽ rồi chọn nhóm phụ trách từng bước.'
}
function download() {
  if (!snapshot.value.child) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot.value.child,null,2)],{type:'application/json'}))
  link.download = 'child-' + version.value + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
}
</script>

<template>
  <section class="flex min-w-0 flex-col gap-3" :aria-label="`Nhóm ${group.name}`" @keydown.esc="emit('close')">
    <header class="flex items-start gap-2.5">
      <span class="grid size-9 flex-none place-items-center rounded-lg bg-blue-tint text-heading font-bold text-blue" aria-hidden="true"><UiIcon :name="group.auto ? 'rotate-ccw' : 'package'" class="size-5" /></span>
      <div class="min-w-0 flex-1">
        <UiField v-if="renaming" id="gp-name-input" label="Tên nhóm">
          <input id="gp-name-input" ref="box" :class="input" maxlength="200" :value="group.name"  @change="rename(($event.target as HTMLInputElement).value)"
            @keydown.enter.prevent="rename(($event.target as HTMLInputElement).value)" @keydown.esc.stop="stopRenaming" @blur="renaming = false" />
        </UiField>
        <template v-else>
          <h2 id="gp-name" class="min-w-0 text-title font-semibold text-charcoal line-clamp-2 wrap-anywhere">{{ group.name }}</h2>
          <p class="mt-0.5 text-micro text-fog">{{ group.auto ? 'Nhóm tự nhận ra: các bước kiểm tra lại' : 'Nhóm tự gom' }} · {{ members.length }} khối</p>
        </template>
      </div>
      <UiIconButton id="gp-close" icon="x" size="sm" label="Đóng bảng nhóm" @click="emit('close')" />
    </header>
    <div class="flex flex-wrap gap-2">
      <UiButton id="gp-open" variant="primary" @click="emit('open')">Mở nhóm</UiButton>
      <UiButton v-if="!group.auto" id="gp-rename" @click="editName">Đổi tên</UiButton>
      <UiButton id="gp-ungroup" variant="danger" @click="emit('ungroup')">Bỏ nhóm</UiButton>
    </div>
    <UiDisclosure v-if="!group.auto" class="border-y border-ash py-3">
      <template #summary><span id="gp-reuse">Tạo khối dùng lại</span></template>
<div class="space-y-3">
      <p class="text-small text-steel">Sao chép nhóm dưới dạng khối thu gọn, không kèm quyền. Khi dán, bạn có thể chỉnh từng bước độc lập.</p>
      <UiField id="gp-version" label="Phiên bản">
        <input id="gp-version" v-model="version" @input="status = ''" :class="input" maxlength="24">
      </UiField>
      <p v-if="snapshot.error" role="alert" class="text-small text-red-deep">{{ snapshot.error }}</p>
      <template v-if="snapshot.child">
        <UiButton id="gp-copy" @click="copyNode">Sao chép khối</UiButton>
        <p v-if="status" role="status" class="text-small">{{ status }}</p>
        <UiDisclosure summary="Khai báo dữ liệu cho bản nháp">
<div class="space-y-3">
          <p class="text-small text-steel">Các lựa chọn dưới đây chỉ áp dụng cho tệp JSON. Bản nháp chưa thể chạy riêng.</p>
          <fieldset v-if="available.length">
            <legend class="font-medium">Nhận từ bước bắt đầu</legend>
            <label v-for="field in available" :key="field.id" class="flex items-center gap-2 py-1">
              <input v-model="inputs" type="checkbox" :value="field.id">{{ field.name }}
            </label>
          </fieldset>
          <fieldset>
            <legend class="font-medium">Trả về sau khi hoàn thành</legend>
            <label v-for="field in snapshot.child.steps.flatMap(s => s.fields)" :key="field.id" class="flex items-center gap-2 py-1">
              <input v-model="outputs" type="checkbox" :value="field.id">{{ field.name }}
            </label>
          </fieldset>
          <UiButton id="gp-download" @click="download">Tải bản nháp JSON</UiButton>
        </div>
</UiDisclosure>
      </template>
    </div>
</UiDisclosure>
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
