<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import UiBadge from '../../../ui/UiBadge.vue'
import { AUTO } from '../view.ts'

// brief: the row says by itself that it waits for the reader.
defineProps<{ row: RecordRow; brief?: boolean }>()
</script>

<template>
  <UiBadge v-if="row.outcome !== 'open'" :tone="{ approved: 'good', rejected: 'bad', cancelled: 'neutral', withdrawn: 'neutral' }[row.outcome]">{{ row.ending }}</UiBadge>
  <UiBadge v-else :tone="!row.step || row.step.id === AUTO ? 'system' : row.taskId ? 'wait' : 'current'">{{ row.step?.name ?? 'Đang xử lý tự động' }}<template v-if="row.taskId && !brief"> · chờ bạn</template></UiBadge>
</template>
