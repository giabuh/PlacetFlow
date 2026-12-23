<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The start form inside its application: NewRequest as it is, with the page's labels and order, and its ways out leading back here. -->
<script setup lang="ts">
import { computed, inject, provide } from 'vue'
import type { ResolvedBlock } from '../../../../server/studio/app.ts'
import type { ProcessCatalogItem } from '../../../../server/requests/types.ts'
import type { RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import { NAVIGATE } from '../../core/run.ts'
import NewRequest from '../requests/NewRequest.vue'
import type { FormFieldView } from '../requests/Fields.vue'
import type { RecordResult } from '../../../../server/registers/cases.ts'
import type { ApiOptions } from '../../core/api.ts'
import type { CallApi } from './live.ts'
import { arrange, typedValues } from './shape.ts'

type Process = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
const props = defineProps<{ app: WorkspaceView; block: ResolvedBlock; processes: Process[]; loaded: boolean; failed?: string; busy: string; callApi: CallApi }>()
const emit = defineEmits<{ created: [kept: RecordResult['differences']]; cancel: []; typed: [values: Record<string, RecordValue>] }>()
const shaped = computed(() => props.processes.map((p) => p.key === props.app.key ? { ...p, fields: arrange(p.fields, props.block.fields ?? [], p.id === props.app.definition) } : p))
const typed = (raw: Record<string, string>) => emit('typed', typedValues(shaped.value.find((p) => p.key === props.app.key)?.fields ?? [], raw))
let kept: RecordResult['differences'] = []
const send = async <T,>(path: string, opts?: ApiOptions): Promise<T> => {
  const answer = await props.callApi<T>(path, opts)
  if (path === '/requests') kept = (answer as { record?: RecordResult } | null)?.record?.differences ?? []
  return answer
}
// The form goes to the sender's own list once the case is sent, to the catalog when the person leaves it, and to the
// record it was started from when there is one.
const outside = inject(NAVIGATE)!
provide(NAVIGATE, (name, params, query) => { if (name === 'mine') emit('created', kept); else if (name === 'catalog') emit('cancel'); else outside(name, params, query) })
</script>

<template>
  <NewRequest :process-key="app.key" :processes="shaped" :loaded="loaded" :failed="failed" :busy="busy" :record="app.record" :send="app.create" :subject="app.subject" :call-api="send" @values="typed" />
</template>
