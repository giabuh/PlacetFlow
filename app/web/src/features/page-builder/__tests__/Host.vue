<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Test parent of the page builder: it owns the workspace, as the Canvas does. -->
<script setup lang="ts">
import { shallowRef } from 'vue'
import type { CanvasGraph } from '../../../../../server/canvas/types.ts'
import type { Workspace } from '../../../../../server/studio/workspace.ts'
import PageBuilder from '../PageBuilder.vue'

const props = defineProps<{ start: Workspace; graph: CanvasGraph; log: Workspace[]; onRepaired?: () => void; readonly?: boolean; focus?: { page: string; block?: string } }>()
const now = shallowRef(props.start)
const take = (next: Workspace) => { props.log.push(next); now.value = next }
const roles = [{ ma: 'kho', ten: 'Thủ kho' }, { ma: 'quan-ly', ten: 'Quản lý' }]
const registers = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Kho hàng' }]
const workflows = [{ key: 'giao-hang', name: 'Giao hàng', fields: [{ id: 'title', name: 'Đơn giao' }] }]
</script>

<template>
  <PageBuilder :graph="graph" :workspace="now" :roles="roles" :registers="registers" :workflows="workflows" :readonly="readonly" :focus="focus" @update:workspace="take" @repair="onRepaired?.()" />
</template>
