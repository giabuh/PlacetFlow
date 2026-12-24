<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Where a request stands, for its sender, with what fits the state: open the paper, correct and send again, take it back. The plain page of
     a request and the case page of an application show the same. -->
<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { ProcessCatalogItem, RequestTimelineResponse } from '../../../../server/requests/types.ts'
import type { CallApi } from '../workspace/live.ts'
import { NAVIGATE, ROUTE, RUN } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import { pdfFilename, saveBlob } from '../documents/pdf.ts'
import { useApplications } from './applications.ts'
import CaseState from './CaseState.vue'
import type { FormFieldView } from './Fields.vue'
import { sendAgain } from './start.ts'
import type { RequestState } from './state.ts'
import WithdrawRequest from './WithdrawRequest.vue'

export type Startable = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type TimelineView = Pick<RequestTimelineResponse, 'status' | 'processKey' | 'documentId' | 'paper' | 'events' | 'resend' | 'canWithdraw'> & { title?: unknown; process?: string | null }
// processes: those the person may start.
const props = defineProps<{ id: string; timeline: TimelineView; state: RequestState; processes: Startable[]; busy?: string; callApi: CallApi }>()
const emit = defineEmits<{ withdrawn: [] }>()
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const route = inject(ROUTE, null)
const apps = useApplications()
const title = computed(() => String(props.timeline.title || props.timeline.process || T('deNghi')))

// The holder's paper opens or downloads here: the Văn bản page is for the groups that issue papers.
const { blocked, open } = useOpenFile()
const revoked = computed(() => !!props.timeline.paper?.revoked)
const issuedAt = () => props.timeline.events?.findLast?.((e) => e.text?.startsWith('Đã cấp'))?.at ?? props.timeline.events?.at(-1)?.at
const pdf = () => props.callApi<Blob>(`/documents/${props.timeline.documentId}/pdf`)
const name = () => pdfFilename(props.timeline.documentId!, issuedAt(), revoked.value)
const openPaper = () => run('Đang mở PDF…', () => open(props.timeline.documentId!, name(), pdf))
const downloadPaper = () => run('Đang tải PDF…', async () => { saveBlob(await pdf(), name()) })

// The form of a refused or withdrawn request, filled as it was sent, when the person may still start the process.
const startable = computed(() => props.processes.find((p) => p.key === props.timeline.resend?.definition.split(':')[0]))
function correct() {
  const p = startable.value!
  sendAgain(p, { id: props.id, title: title.value, form: props.timeline.resend! }, route?.value ?? { name: 'track', params: { id: props.id }, query: {} })
  if (apps.value.get(p.key)?.open) navigate('appPage', { key: p.key, page: 'create' })
  else navigate('start', { key: p.key })
}
// Taking back and sending again is how a sent request is corrected; a public case starts at the ticket page only.
const correctable = computed(() => props.timeline.canWithdraw && props.processes.some((p) => p.key === props.timeline.processKey && !p.congKhai))
const panel = ref<InstanceType<typeof CaseState> | null>(null)
defineExpose({ arrive: () => panel.value?.arrive() })
</script>

<template>
  <CaseState ref="panel" :state="state">
    <template v-if="timeline.documentId || startable || timeline.canWithdraw" #footer>
      <template v-if="timeline.documentId">
        <UiButton id="open-paper" :variant="revoked ? 'secondary' : 'primary'" :disabled="!!busy" @click="openPaper">{{ revoked ? 'Xem bản đã thu hồi' : `Xem ${t('vanBan')}` }}</UiButton>
        <UiButton :disabled="!!busy" icon="download" @click="downloadPaper">{{ revoked ? 'Tải bản đã thu hồi' : 'Tải PDF' }}</UiButton>
        <BlockedTab v-if="blocked?.id === timeline.documentId" :url="blocked.url" />
      </template>
      <UiButton v-if="startable" id="send-again" variant="primary" :disabled="!!busy" @click="correct">{{ timeline.status === 'Từ chối' || revoked ? 'Sửa và gửi lại' : apps.get(startable.key)?.create ?? `Tạo ${t('deNghi')} mới` }}</UiButton>
      <WithdrawRequest v-if="timeline.canWithdraw" :id="id" :title="title" :disabled="!!busy" :call-api="callApi" @changed="emit('withdrawn')" />
      <p v-if="correctable" id="correct-hint" class="min-w-0 text-small text-steel wrap-anywhere">Muốn sửa? Rút lại rồi gửi lại, nội dung được điền sẵn.</p>
    </template>
  </CaseState>
</template>
