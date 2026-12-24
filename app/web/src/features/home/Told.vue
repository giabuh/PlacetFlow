<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Để bạn biết" (D62): results a group of this person is told of. Nothing to do but to read; "Đã đọc" takes one away. -->
<script setup lang="ts">
import { computed, nextTick, ref, type PropType } from 'vue'
import type { ToldCase } from '../../../../server/workspaces/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { date } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import type { SharedList } from '../../core/shared-list.ts'
import ListProblem from '../../layout/ListProblem.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiRow from '../../ui/UiRow.vue'
import { card } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'

const props = defineProps({ list: { type: Object as PropType<SharedList<ToldCase[]>>, required: true }, busy: String, callApi: { type: Function as PropType<(path: string, opts?: ApiOptions) => Promise<unknown>>, default: api } })
const ROWS = 5
const all = ref(false)
const rows = computed(() => (all.value ? props.list.value : props.list.value.slice(0, ROWS)))
const metaOf = (c: ToldCase) => [c.process !== c.title && c.process, c.sender && `${c.sender} gửi`, `xong ngày ${date(c.endedAt)}`].filter(Boolean).join(' · ')
const hrefOf = (c: ToldCase) => routeOf('appCase', { key: c.key, id: c.id }, { ve: 'home' })
const marking = ref('')
const failed = ref('')
const title = ref<HTMLElement | null>(null)
async function read(c: ToldCase) {
  if (marking.value) return
  marking.value = c.id
  failed.value = ''
  const at = rows.value.indexOf(c)
  try {
    await props.callApi(`/told/${encodeURIComponent(c.id)}/read`, { method: 'POST' })
    props.list.value = props.list.value.filter((x) => x.id !== c.id)
    await nextTick()
    const next = rows.value[Math.min(at, rows.value.length - 1)]
    ;(next ? document.getElementById(`read-${next.id}`) : title.value)?.focus()
  } catch (e) { failed.value = `Chưa đánh dấu được “${c.title}”: ${(e as Error)?.message || 'Lỗi không rõ'}` } finally { marking.value = '' }
}
</script>

<template>
  <section v-if="list.failed || list.value.length" aria-labelledby="told-title" class="flex flex-col gap-3">
    <h2 id="told-title" ref="title" tabindex="-1" class="font-display text-heading font-bold focus:outline-none">Để bạn biết</h2>
    <ListProblem v-if="list.failed" what="các kết quả báo cho bạn" :failed="list.failed" :stale="list.loaded" :busy="busy" />
    <UiAlert v-if="failed" tone="error">{{ failed }}</UiAlert>
    <ul v-if="rows.length" id="told" :class="card" class="divide-y divide-ash overflow-hidden">
      <UiRow v-for="c in rows" :key="c.id" short :title="c.title" :meta="metaOf(c)" :href="hrefOf(c)">
        <template #status><UiBadge :tone="toneOf('request', { done: true, status: c.ending })">{{ c.ending }}</UiBadge></template>
        <template #action><UiButton :id="`read-${c.id}`" size="sm" :disabled="!!marking" @click="read(c)">Đã đọc<span class="sr-only"> {{ c.title }}</span></UiButton></template>
      </UiRow>
    </ul>
    <UiButton v-if="list.value.length > ROWS" id="told-all" variant="quiet" class="self-start" :aria-expanded="all" @click="all = !all">{{ all ? 'Thu gọn' : `Xem tất cả ${list.value.length} kết quả` }}</UiButton>
  </section>
</template>
