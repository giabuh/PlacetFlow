<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import UiBadge from '../../../ui/UiBadge.vue'
import { standsAt, waitsForSender } from '../../../ui/status.ts'
import { usePage } from '../context.ts'
import { AUTO } from '../view.ts'

// Who has the case now. A step of the reader's own is named instead: that is what they do next. brief: the row says by itself that it waits
// for them.
const props = defineProps<{ row: RecordRow; brief?: boolean }>()
const page = usePage()
const back = computed(() => !props.row.taskId && page.value.app.steps.find((s) => s.id === props.row.step?.id)?.kind === 'revise')
</script>

<template>
  <UiBadge v-if="row.outcome !== 'open'" :tone="{ approved: 'good', rejected: 'bad', cancelled: 'neutral', withdrawn: 'neutral' }[row.outcome]">{{ row.ending }}</UiBadge>
  <UiBadge v-else :tone="!row.step || row.step.id === AUTO ? 'system' : row.taskId || back ? 'wait' : 'current'"><template v-if="!row.step">Đang xử lý tự động</template><template v-else-if="row.taskId || row.step.id === AUTO">{{ row.step.name }}<template v-if="row.taskId && !brief"> · chờ bạn</template></template><template v-else-if="back">{{ waitsForSender() }}</template><template v-else>{{ standsAt(row.step.name, row.holder) }}</template></UiBadge>
</template>
