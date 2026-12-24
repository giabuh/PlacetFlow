<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A process in use that would be refused today and that the canvas can only show: why, and the way to send its corrected file. The
     server checks the file first and says what it replaces; only then can it be sent. `ask(path, body)` does the call, `read(path)` fetches a file. -->
<script setup lang="ts">
import { ref, type PropType } from 'vue'
import type { DeployProcessResponse, PreviewProcessResponse } from '../../../../server/workflow/types.ts'
import { t, T } from '../../core/terms.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { saveBlob } from '../documents/pdf.ts'
import { readPicked, type PickedFile } from '../canvas/model/zip-read.ts'
import { processTitle } from '../../layout/nav.ts'
import type { AdminRow } from './admin-apps.ts'

const props = defineProps({ row: { type: Object as PropType<AdminRow>, required: true }, ask: { type: Function as PropType<(path: string, body: unknown) => Promise<unknown>>, required: true },
  read: { type: Function as PropType<(path: string) => Promise<Blob>>, required: true } })
const emit = defineEmits<{ close: []; sent: [] }>()

type Checked = { names: string; files: { name: string; content: string }[]; replaces: { version: number; running: number } | null; warnings: string[] }
const input = ref<HTMLInputElement | null>(null)
const checked = ref<Checked | null>(null)
const problems = ref<string[]>([])
const busy = ref('')

async function work(label: string, fn: () => Promise<void>) {
  busy.value = label
  problems.value = []
  try { await fn() } catch (e) { problems.value = [(e as Error).message] } finally { busy.value = '' }
}
const pick = (e: Event) => {
  const target = e.target as HTMLInputElement
  const picked = Array.from(target.files ?? [])
  target.value = '' // the same file, corrected once more, is a new choice
  if (!picked.length) return
  checked.value = null
  return work('Đang kiểm tra tệp…', async () => {
    const files = await readPicked(picked as unknown as PickedFile[]) as Checked['files']
    const answer = await props.ask('/admin/processes/preview', { files }) as PreviewProcessResponse
    if (!answer.ok) { problems.value = answer.problems; return }
    if (answer.key !== props.row.key) { problems.value = [`Tệp này là của ${t('quyTrinh')} mã ${answer.key}, không phải ${props.row.key}`]; return }
    checked.value = { names: picked.map((f) => f.name).join(', '), files, replaces: answer.replaces, warnings: answer.warnings }
  })
}
const download = () => work('Đang tải tệp về…', async () => {
  saveBlob(await props.read(`/admin/processes/${encodeURIComponent(props.row.key)}/file`), `${props.row.key}.zip`)
})
const send = () => work('Đang tải lên…', async () => {
  await props.ask('/admin/processes', { files: checked.value!.files }) as DeployProcessResponse
  emit('sent')
})
</script>

<template>
  <UiDialog open wide :title="`Điểm cần sửa: ${processTitle(row)}`" :description="`Bản đang dùng vẫn chạy như cũ. ${T('quyTrinh')} này chỉ xem được trên web, nên hãy sửa trong tệp BPMN rồi tải lên lại tại đây.`"
    confirm-label="Tải lên bản đã sửa" cancel-label="Đóng" :confirm-disabled="!checked || !!busy" :busy="!!busy" @close="emit('close')" @confirm="send">
    <ul class="flex flex-col gap-2">
      <li v-for="why in row.refusals" :key="why" class="rounded-card border border-ash p-3 text-small wrap-anywhere">{{ why }}</li>
    </ul>
    <input id="fix-file" ref="input" type="file" accept=".zip,.xml,.dmn" multiple tabindex="-1" aria-hidden="true" class="sr-only" @change="pick" />
    <div class="flex flex-wrap items-center gap-3">
      <UiButton id="fix-download" @click="!busy && download()">Tải tệp hiện tại về</UiButton>
      <!-- Not disabled while it works: that would drop the keyboard focus out of the dialog. -->
      <UiButton id="fix-pick" @click="!busy && input?.click()">{{ checked ? 'Chọn tệp khác' : 'Chọn tệp đã sửa' }}</UiButton>
      <p class="min-w-0 text-small text-fog wrap-anywhere" role="status">{{ busy || checked?.names || 'Tệp .bpmn20.xml cùng các tệp .dmn của nó, hoặc một tệp .zip' }}</p>
    </div>
    <UiAlert v-if="problems.length" tone="error"><ul class="flex flex-col gap-1"><li v-for="p in problems" :key="p" class="wrap-anywhere">{{ p }}</li></ul></UiAlert>
    <UiAlert v-if="checked" tone="info">
      Tệp đã qua kiểm tra.
      <template v-if="checked.replaces">Tải lên sẽ thay bản {{ checked.replaces.version }}. {{ checked.replaces.running ? `${checked.replaces.running} ${t('hoSo')} đang xử lý tiếp tục theo bản cũ.` : `Không có ${t('hoSo')} nào đang xử lý.` }}</template>
    </UiAlert>
    <UiAlert v-if="checked?.warnings.length" tone="wait"><ul class="flex flex-col gap-1"><li v-for="w in checked.warnings" :key="w" class="wrap-anywhere">{{ w }}</li></ul></UiAlert>
  </UiDialog>
</template>
