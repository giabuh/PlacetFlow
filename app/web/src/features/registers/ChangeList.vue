<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What was done, by whom and when: with the register, or with one row of it. For the owner. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { Change } from '../../../../server/registers/routes.ts'
import type { Field, Team } from '../../../../server/registers/model.ts'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import { changeWords } from './history.ts'

const props = defineProps<{ book: string; row?: string; fields: Field[]; teams: Team[] }>()
const list = ref<Change[]>()
const failed = ref('')
async function load() {
  failed.value = ''
  try { list.value = await api<Change[]>(`/registers/${props.book}/history${props.row ? `?row=${props.row}` : ''}`) } catch (e) { failed.value = (e as Error).message }
}
onMounted(load)
</script>

<template>
  <UiAlert v-if="failed" tone="error">Chưa tải được lịch sử: {{ failed }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
  <p v-else-if="!list" role="status" class="text-small text-steel">Đang tải…</p>
  <p v-else-if="!list.length" class="text-small text-steel">Chưa có thay đổi nào.</p>
  <ol v-else class="divide-y divide-ash">
    <li v-for="(c, i) in list" :key="i" class="py-2.5 wrap-anywhere">
      <p class="text-body">{{ changeWords(c, fields, teams) }}</p>
      <p class="text-small text-steel">{{ c.me ? 'Bạn' : c.by ?? 'Tài khoản đã xóa' }} · <time :datetime="c.at">{{ dateTime(c.at) }}</time></p>
    </li>
  </ol>
</template>
