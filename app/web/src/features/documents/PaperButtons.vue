<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Opens or saves the paper of a request, on the page of that request: for its sender, and for whoever decided and may open it. -->
<script setup lang="ts">
import { inject } from 'vue'
import type { CallApi } from '../workspace/live.ts'
import { RUN } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import BlockedTab from './BlockedTab.vue'
import { useOpenFile } from './open-file.ts'
import { pdfFilename, saveBlob } from './pdf.ts'

// kind: what the paper is called, as the form promised it.
const props = defineProps<{ id: string; kind?: string | null; issuedAt?: string; revoked: boolean; busy?: string; callApi: CallApi }>()
const run = inject(RUN)!
const { blocked, open } = useOpenFile()
const pdf = () => props.callApi<Blob>(`/documents/${props.id}/pdf`)
const name = () => pdfFilename(props.id, props.issuedAt, props.revoked)
const show = () => run('Đang mở PDF…', () => open(props.id, name(), pdf))
const save = () => run('Đang tải PDF…', async () => { saveBlob(await pdf(), name()) })
</script>

<template>
  <UiButton id="open-paper" :variant="revoked ? 'secondary' : 'primary'" :disabled="!!busy" @click="show">{{ revoked ? 'Xem bản đã thu hồi' : `Xem ${kind || t('vanBan')}` }}</UiButton>
  <UiButton :disabled="!!busy" icon="download" @click="save">{{ revoked ? 'Tải bản đã thu hồi' : 'Tải PDF' }}</UiButton>
  <BlockedTab v-if="blocked?.id === id" :url="blocked.url" />
</template>
