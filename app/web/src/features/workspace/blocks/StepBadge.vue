<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import UiBadge from '../../../ui/UiBadge.vue'
import { standsAt } from '../../../ui/status.ts'
import { AUTO } from '../view.ts'

// Who has the case now. A step of the reader's own is named instead: that is what they do next. brief: the row says by itself that it waits
// for them.
defineProps<{ row: RecordRow; brief?: boolean }>()
</script>

<template>
  <UiBadge v-if="row.outcome !== 'open'" :tone="{ approved: 'good', rejected: 'bad', cancelled: 'neutral', withdrawn: 'neutral' }[row.outcome]">{{ row.ending }}</UiBadge>
  <UiBadge v-else :tone="!row.step || row.step.id === AUTO ? 'system' : row.taskId ? 'wait' : 'current'"><template v-if="!row.step">Đang xử lý tự động</template><template v-else-if="row.taskId || row.step.id === AUTO">{{ row.step.name }}<template v-if="row.taskId && !brief"> · chờ bạn</template></template><template v-else>{{ standsAt(row.step.name, row.holder) }}</template></UiBadge>
</template>
