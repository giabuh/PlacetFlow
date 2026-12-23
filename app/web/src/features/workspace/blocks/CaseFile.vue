<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a field holds when it is a file: photos and a signature are shown, any other file opens by its name.
     brief: one line of a table, where the pictures wait behind a button. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import BlockedTab from '../../documents/BlockedTab.vue'
import { useOpenFile } from '../../documents/open-file.ts'
import { usePage } from '../context.ts'
import { showValue } from '../view.ts'
import CasePhoto from './CasePhoto.vue'

const props = defineProps<{ row: Pick<RecordRow, 'id' | 'title' | 'values'>; field: FlowField; brief?: boolean }>()
const page = usePage()
const value = computed(() => props.row.values[props.field.id])
const text = computed(() => showValue(props.field.type, value.value))
const has = computed(() => !!page.value.data.file && !!value.value)
const photos = computed(() => {
  const many = props.field.type === 'photo' ? Number(value.value) || 0 : 1
  return Array.from({ length: many }, (_, at) => ({ at, name: many > 1 ? `${props.field.name} ${at + 1}` : props.field.name }))
})
const shown = ref(false)
const state = ref<'' | 'busy' | 'failed'>('')
const { blocked, open } = useOpenFile()
async function openFile() {
  if (state.value === 'busy') return
  state.value = 'busy'
  try {
    await open(props.field.id, text.value, () => page.value.data.file!(props.row.id, props.field.id))
    state.value = ''
  } catch {
    state.value = 'failed'
  }
}
</script>

<template>
  <template v-if="!has">{{ text }}</template>
  <template v-else-if="field.type === 'file'">
    <UiButton variant="quiet" class="min-h-6 wrap-anywhere" :aria-label="`Mở ${field.name}: ${text}`" :aria-busy="state === 'busy'" @click="openFile">{{ text }}</UiButton>
    <span v-if="state === 'busy'" role="status" class="block text-small font-normal text-steel">Đang mở…</span>
    <span v-else-if="state === 'failed'" role="alert" class="block text-small font-normal text-red">Chưa mở được tệp. Bấm vào tên để thử lại.</span>
    <BlockedTab v-else-if="blocked" :url="blocked.url" />
  </template>
  <template v-else-if="brief">
    <UiButton variant="quiet" class="min-h-6" :aria-label="`Xem ${field.name} của ${row.title}`" @click="shown = true">{{ text }}</UiButton>
    <UiDialog :open="shown" :title="`${field.name}: ${row.title}`" info @close="shown = false">
      <CasePhoto v-for="p in photos" :id="row.id" :key="p.at" :field="field.id" :at="p.at" :name="p.name" size="full" />
    </UiDialog>
  </template>
  <span v-else class="flex flex-wrap gap-2"><CasePhoto v-for="p in photos" :id="row.id" :key="p.at" :field="field.id" :at="p.at" :name="p.name" :size="field.type === 'signature' ? 'ink' : 'thumb'" /></span>
</template>
