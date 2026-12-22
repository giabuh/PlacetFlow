<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The start form inside its application: NewRequest as it is, with the page's labels and order, and its ways out leading back here. -->
<script setup lang="ts">
import { computed, provide } from 'vue'
import type { ResolvedBlock } from '../../../../server/studio/app.ts'
import type { ProcessCatalogItem } from '../../../../server/requests/types.ts'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import { NAVIGATE } from '../../core/run.ts'
import NewRequest from '../requests/NewRequest.vue'
import type { FormFieldView } from '../requests/Fields.vue'
import type { RecordResult } from '../../../../server/registers/cases.ts'
import type { ApiOptions } from '../../core/api.ts'
import type { CallApi } from './live.ts'
import { arrange } from './shape.ts'

type Process = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
const props = defineProps<{ app: WorkspaceView; block: ResolvedBlock; processes: Process[]; loaded: boolean; busy: string; callApi: CallApi }>()
const emit = defineEmits<{ created: [kept: RecordResult['differences']]; cancel: [] }>()
const shaped = computed(() => props.processes.map((p) => p.key === props.app.key ? { ...p, fields: arrange(p.fields, props.block.fields ?? [], p.id === props.app.definition) } : p))
// One id per form until it is accepted: sending again after a lost answer finds the case already started. Not
// crypto.randomUUID, which a page served over plain HTTP does not have.
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
let requestId = newId()
let kept: RecordResult['differences'] = []
const send = async <T,>(path: string, opts?: ApiOptions): Promise<T> => {
  if (path !== '/requests' || opts?.method !== 'POST') return props.callApi<T>(path, opts)
  const answer = await props.callApi<T>(path, { ...opts, body: { ...opts.body as object, requestId } })
  requestId = newId()
  kept = (answer as { record?: RecordResult } | null)?.record?.differences ?? []
  return answer
}
// The form goes to the sender's own list once the case is sent, anywhere else when the person leaves it.
provide(NAVIGATE, (name) => { if (name === 'mine') emit('created', kept); else emit('cancel') })
</script>

<template>
  <NewRequest :process-key="app.key" :processes="shaped" :loaded="loaded" :busy="busy" :call-api="send" />
</template>
