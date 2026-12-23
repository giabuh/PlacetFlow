<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Test parent of the register link section: it owns the graph and applies each change through the Canvas's store. -->
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { Workspace } from '../../../../../server/studio/workspace.ts'
import AppRecordLink from '../components/AppRecordLink.vue'
import { workspaceOps } from '../model/app-workspace.ts'
import { createGraphState } from '../model/graph-state.ts'
import type { LinkBook } from '../model/record-link.ts'
import type { CanvasGraph } from '../model/types.ts'

const props = defineProps<{ graph: CanvasGraph; books: LinkBook[]; error?: string; loading?: boolean; readonly?: boolean; log: (Workspace | undefined)[] }>()
const store = createGraphState({ graph: props.graph })
const now = shallowRef(props.graph)
function change(patch: Partial<Workspace>) {
  store.dispatch(workspaceOps(now.value, patch)!)
  now.value = store.get().graph
  props.log.push(now.value.process.workspace)
}
</script>

<template>
  <AppRecordLink :graph="now" :registers="{ items: books, error: error ?? '', loading: !!loading }" :readonly="readonly" @change="change" />
</template>
