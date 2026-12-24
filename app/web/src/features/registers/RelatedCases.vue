<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases that belong to one row. Reading the register does not open a case: the server leaves out what this person may not see. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { LinkedCase } from '../../../../server/registers/cases.ts'
import { api } from '../../core/api.ts'
import { date } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps<{ book: string; row: { id: string; code: string } }>()
const answer = ref<{ cases: LinkedCase[]; more: boolean }>()
const error = ref('')
async function load() {
  error.value = ''
  try { answer.value = await api('/registers/' + props.book + '/rows/' + props.row.id + '/cases') }
  catch (e) { error.value = (e as Error).message }
}
onMounted(load)
const tone = (c: LinkedCase): Tone => !c.endedAt ? 'current' : c.status === 'Đã duyệt' || c.status === 'Hoàn thành' ? 'good' : c.status === 'Từ chối' ? 'bad' : 'neutral'
</script>

<template>
  <UiAlert v-if="error" tone="error">{{ error }}<template #action><UiButton size="sm" @click="load">Thử lại</UiButton></template></UiAlert>
  <p v-else-if="!answer" role="status" class="text-small text-steel">Đang tải {{ t('hoSo') }}…</p>
  <p v-else-if="!answer.cases.length" class="text-small text-steel">Chưa có {{ t('hoSo') }} nào dùng mã này.</p>
  <template v-else>
    <ul class="divide-y divide-ash">
      <li v-for="(c, i) in answer.cases" :key="i" class="space-y-1 py-2.5 text-body wrap-anywhere">
        <template v-if="c.process">
          <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <a v-if="c.href" :href="c.href" class="min-w-0 font-semibold text-blue-deep hover:underline">{{ c.title || c.process }}</a>
            <span v-else class="min-w-0 font-semibold">{{ c.title || c.process }}</span>
            <UiBadge :tone="tone(c)">{{ c.status }}</UiBadge>
          </div>
          <p class="text-small text-steel">{{ c.title ? c.process + ' · ' : '' }}Bắt đầu {{ date(c.startedAt) }}{{ c.endedAt ? ' · Kết thúc ' + date(c.endedAt) : '' }}</p>
        </template>
        <template v-else>
          <p>{{ T('hoSo') }} bạn chưa có quyền xem</p>
          <p class="text-small text-steel">Bắt đầu {{ date(c.startedAt) }}</p>
        </template>
      </li>
    </ul>
    <p v-if="answer.more" class="text-small text-steel">Chỉ hiện {{ answer.cases.length }} {{ t('hoSo') }} mới nhất.</p>
  </template>
</template>
