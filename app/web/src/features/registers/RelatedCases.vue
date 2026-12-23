<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases that belong to one row. Reading the register does not open a case: the server leaves out what this person may not see. -->
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import type { LinkedCase } from '../../../../server/registers/cases.ts'
import { api } from '../../core/api.ts'
import { date } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import type { Tone } from '../../ui/status.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'

const props = defineProps<{ book: string; row: { id: string; code: string } }>()
const emit = defineEmits<{ close: [] }>()
const open = ref(true)
// The dialog gives focus back to the row's code when it closes, so it closes before this component goes away.
async function close() {
  open.value = false
  await nextTick()
  emit('close')
}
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
  <UiDialog :open="open" info :title="T('hoSo') + ' liên quan · ' + row.code" @close="close">
    <UiAlert v-if="error" tone="error">
      <p>{{ error }}</p>
      <UiButton variant="quiet" class="mt-1" @click="load">Thử lại</UiButton>
    </UiAlert>
    <p v-else-if="!answer" role="status" class="text-body text-steel">Đang tải {{ t('hoSo') }}…</p>
    <p v-else-if="!answer.cases.length" class="text-body text-steel">Chưa có {{ t('hoSo') }} nào dùng mã này. {{ T('hoSo') }} mới gửi với mã {{ row.code }} sẽ hiện ở đây.</p>
    <template v-else>
      <ul class="divide-y divide-ash border-t border-ash">
        <li v-for="(c,i) in answer.cases" :key="i" class="space-y-1 py-3 text-body wrap-anywhere">
          <template v-if="c.process">
            <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
              <span class="min-w-0 font-semibold">{{ c.title || c.process }}</span>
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
  </UiDialog>
</template>
