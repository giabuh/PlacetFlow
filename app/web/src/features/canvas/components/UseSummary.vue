<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a person reads before a process is put into use: the whole of it in sentences the first time, afterwards only the sentences
     that changed, then where every case of the dry run ends. `steps` false: only pages change, so there is nothing of this to say. -->
<script setup lang="ts">
import { computed, ref, shallowRef, watch, type PropType } from 'vue'
import { sentencesOf, waysText, withOnly, type SentenceChange } from '../../../../../server/canvas/sentences.ts'
import { t, words } from '../../../core/terms.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiBadge from '../../../ui/UiBadge.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import SentenceChanges from './SentenceChanges.vue'
import type { DryRun } from '../model/dry-run.ts'
import { labelCtx } from '../model/label-ctx.ts'
import type { CanvasCatalog, CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  first: Boolean,
  steps: { type: Boolean, default: true },
  changes: { type: Array as PropType<SentenceChange[] | null>, default: null }, // null: could not be worked out
  tryAll: { type: Function as PropType<() => Promise<DryRun>>, required: true },
})
const sentences = computed(() => sentencesOf(props.graph, labelCtx(props.catalog))
  .filter((s) => s.kind !== 'end' || s.detail) // an end says who will be told
 .map((s) => ({ ...s, text: withOnly(s), ways: waysText(s) })))
const whole = computed(() => props.first || !props.changes)
const answer = shallowRef<DryRun | null>(null)
const failure = ref('')
async function tryNow() {
  failure.value = ''
  answer.value = null
  try { answer.value = await props.tryAll() } catch (e) { failure.value = (e as Error)?.message || 'Lỗi không rõ' }
}
watch(() => props.steps, (on) => { if (on && !answer.value) tryNow() }, { immediate: true })
const good = computed(() => answer.value?.rows.every((r) => r.tone !== 'bad' && r.tone !== 'wait'))
</script>

<template>
  <p v-if="!steps" class="text-body">Chỉ các trang của ứng dụng thay đổi. Các bước và người xử lý giữ nguyên.</p>
  <template v-else>
    <section aria-labelledby="use-sentences" class="flex flex-col gap-2">
      <h4 id="use-sentences" class="text-body font-semibold">{{ whole ? `${words.T('quyTrinh')} sẽ chạy như sau` : changes!.length ? 'Khác với bản đang dùng' : 'Các bước giống bản đang dùng' }}</h4>
      <ol v-if="whole" class="divide-y divide-ash rounded-card border border-ash">
        <li v-for="s in sentences" :key="s.id" class="flex flex-col gap-0.5 p-3 text-body wrap-anywhere">
          <p class="font-medium">{{ s.text }}</p>
          <p v-if="s.ways" class="text-steel">{{ s.ways }}.</p>
          <p v-if="s.detail" class="text-small text-fog">{{ s.detail }}.</p>
          <ul v-if="s.rules.length" class="flex list-disc flex-col gap-0.5 pl-4 text-small text-fog"><li v-for="(r, k) in s.rules" :key="k">{{ r }}</li></ul>
        </li>
      </ol>
      <template v-else>
        <SentenceChanges v-if="changes!.length" :changes="changes!" />
        <UiDisclosure :summary="`Xem cả ${t('quyTrinh')}`">
          <ol class="flex flex-col gap-2 text-body wrap-anywhere"><li v-for="s in sentences" :key="s.id">{{ s.text }} <span v-if="s.ways" class="text-steel">{{ s.ways }}.</span></li></ol>
        </UiDisclosure>
      </template>
    </section>

    <section aria-labelledby="use-try" class="flex flex-col gap-2">
      <h4 id="use-try" class="text-body font-semibold">Kết quả chạy thử</h4>
      <div role="status">
        <p v-if="!answer && !failure" class="text-body text-fog">Đang chạy thử…</p>
        <p v-else-if="answer && !answer.rows.length" class="text-body">Chưa có trường hợp nào chạy thử tự động được.</p>
        <p v-else-if="answer" class="text-body">{{ good ? `Đã thử ${answer.rows.length} trường hợp, tất cả đều đi tới kết quả.` : `Đã thử ${answer.rows.length} trường hợp. Xem lại các trường hợp được đánh dấu.` }}</p>
      </div>
      <UiAlert v-if="failure" tone="wait"><div class="flex flex-wrap items-center gap-3">Chưa chạy thử được: {{ failure }} <UiButton size="sm" @click="tryNow">Thử lại</UiButton></div></UiAlert>
      <ul v-if="answer?.rows.length" class="divide-y divide-ash rounded-card border border-ash">
        <li v-for="(r, i) in answer.rows" :key="i" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-body">
          <span class="min-w-0 flex-1 basis-60 wrap-anywhere">{{ r.name }}<span v-if="r.tip" class="block text-small text-fog">{{ r.tip }}</span></span><UiBadge :tone="r.tone">{{ r.text }}</UiBadge>
        </li>
      </ul>
      <p v-if="answer?.left" class="text-small text-fog">{{ answer.left }} trường hợp cần bạn điền giá trị: đóng hộp này rồi bấm Chạy thử.</p>
    </section>
  </template>
</template>
