<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hỏi đáp (spec 9, D5): ask in plain words, read the answer with its sources; a chip opens the node it cites in a dialog.
     `initial` is an answer to show before any question (the render tests feed it; the page itself starts empty).
     `compact`: the box on Tổng quan, with no empty-answer card. -->
<script setup>
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { api } from '../../core/api.js'
import { t } from '../../core/terms.js'
import { textarea } from '../../ui/classes.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiField from '../../ui/UiField.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { BADGE, EXAMPLES, MAX, SEARCH_NOTE, canAsk, errorText, stepText } from './hoi-dap.js'

// cau: a question handed in by a bulletin card ({ text, at }); it fills the box, the reader still presses "Hỏi".
const props = defineProps({ initial: Object, busy: String, initialNodeError: String, compact: Boolean, cau: Object })
// Buttons that wrap their text (UiButton cuts it with an ellipsis): examples and chips can be long at 390 px.
const WRAP = 'max-w-full cursor-pointer rounded-full border-2 border-ash bg-canvas px-3 py-1.5 text-left text-small font-semibold text-charcoal shadow-press-neutral transition hover:bg-paper active:translate-y-0.75 active:shadow-none disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0'
const id = useId()
const question = ref('')
watch(() => props.cau, (c) => { if (c?.text) question.value = String(c.text).slice(0, MAX) })
const answer = ref(props.initial ?? null)
const loading = ref(false)
const error = ref('')
// The nodes opened in the dialog, the last one shown; "Quay lại" pops it.
const stack = ref([])
const nodeError = ref(props.initialNodeError ?? '')
const node = computed(() => stack.value.at(-1))
// The dialog opens only in a browser (its modal helper needs `document`; the render tests run without one).
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const nodeLoading = ref(false)
const top = ref(null)

async function ask() {
  if (!canAsk(question.value, loading.value)) return
  loading.value = true
  error.value = ''
  close()
  try {
    answer.value = await api('/tro-ly', { method: 'POST', body: { cauHoi: question.value.trim() } })
  } catch (e) {
    answer.value = null
    error.value = errorText(e)
  } finally {
    loading.value = false
  }
}

// Loads a node into the dialog on top of the ones already opened.
async function open(key) {
  if (nodeLoading.value) return
  nodeLoading.value = true
  nodeError.value = ''
  const first = !stack.value.length
  try {
    const card = await api(`/hoi-dap/nut/${encodeURIComponent(key)}`)
    stack.value = [...stack.value, card]
    if (!first) { await nextTick(); top.value?.focus() }
  } catch (e) {
    // The answer card stays; the message shows in the dialog.
    nodeError.value = errorText(e)
  } finally {
    nodeLoading.value = false
  }
}
const back = async () => { nodeError.value = ''; stack.value = stack.value.slice(0, -1); await nextTick(); top.value?.focus() }
const close = () => { stack.value = []; nodeError.value = '' }
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="compact ? 'Hỏi về số liệu' : `Hỏi về chi tiêu, ngân sách và ${t('deNghi')}`" description="Chỉ trả lời từ dữ liệu bạn được xem; mọi con số đều dẫn về nguồn.">
      <form class="flex flex-col gap-3" @submit.prevent="ask">
        <UiField :id="`${id}-q`" label="Câu hỏi">
          <textarea :id="`${id}-q`" v-model="question" :class="textarea" :rows="compact ? 2 : 3" :maxlength="MAX" placeholder="Ví dụ: Ngân sách năm nay còn bao nhiêu?"></textarea>
          <small class="self-end text-micro text-fog">{{ question.length }}/{{ MAX }}</small>
        </UiField>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton type="submit" variant="primary" :disabled="!canAsk(question, loading || !!busy)">Hỏi</UiButton>
          <button v-for="e in EXAMPLES" :key="e" type="button" :class="WRAP" :disabled="loading || !!busy" :title="e" @click="question = e">{{ e }}</button>
        </div>
      </form>
    </UiPanel>

    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <p v-else-if="loading" class="text-body text-fog" role="status">Đang tra cứu và soạn câu trả lời…</p>

    <UiPanel v-else-if="answer" title="Câu trả lời">
      <template #actions>
        <UiBadge :tone="answer.answer.by === 'ai' ? 'current' : 'system'">{{ BADGE[answer.answer.by] }}</UiBadge>
        <UiBadge v-if="SEARCH_NOTE[answer.search]" tone="neutral">{{ SEARCH_NOTE[answer.search] }}</UiBadge>
      </template>
      <div class="flex flex-col gap-4">
        <p class="whitespace-pre-line wrap-anywhere">{{ answer.answer.text }}</p>
        <section v-if="answer.citations.length" aria-labelledby="h-hd-cite">
          <h4 id="h-hd-cite" class="text-small font-medium">Căn cứ</h4>
          <ul class="mt-1.5 flex flex-wrap gap-2">
            <li v-for="c in answer.citations" :key="c.key" class="min-w-0 max-w-full">
              <button v-if="c.open" type="button" :class="WRAP" :disabled="nodeLoading" :title="`${c.kindLabel}: ${c.label}. ${c.line}`" @click="open(c.key)">{{ c.kindLabel }}: {{ c.label }}</button>
              <UiBadge v-else tone="neutral" :title="`${c.kindLabel}: ${c.label}. ${c.line}`">{{ c.kindLabel }}: {{ c.label }}</UiBadge>
            </li>
          </ul>
        </section>
        <section v-if="answer.steps.length" aria-labelledby="h-hd-steps">
          <h4 id="h-hd-steps" class="text-small font-medium">Đã tra cứu</h4>
          <ul class="mt-1.5 list-disc pl-5 text-small text-steel">
            <li v-for="(s, k) in answer.steps" :key="k" class="wrap-anywhere">{{ stepText(s) }}</li>
          </ul>
        </section>
      </div>
    </UiPanel>
    <UiPanel v-else-if="!compact"><p class="text-body text-fog">Chưa có câu hỏi nào. Hãy gõ câu hỏi ở trên hoặc chọn một câu hỏi mẫu.</p></UiPanel>

    <UiDialog :open="mounted && (stack.length > 0 || !!nodeError)" :title="node ? `${node.kindLabel}: ${node.label}` : 'Không mở được'" info @close="close">
      <UiAlert v-if="nodeError" tone="error">{{ nodeError }}</UiAlert>
      <template v-if="node">
        <div ref="top" tabindex="-1" class="sr-only">{{ node.kindLabel }}: {{ node.label }}</div>
        <dl class="flex flex-col gap-1 text-small">
          <div v-for="f in node.facts" :key="f.name" class="flex gap-3">
            <dt class="w-2/5 shrink-0 text-fog wrap-anywhere">{{ f.name }}</dt>
            <dd class="min-w-0 wrap-anywhere">{{ f.value }}</dd>
          </div>
        </dl>
        <section v-if="node.links.length" aria-labelledby="h-hd-links">
          <h4 id="h-hd-links" class="text-small font-medium">Liên quan</h4>
          <ul class="mt-1.5 flex flex-col gap-1.5">
            <li v-for="(l, k) in node.links" :key="`${l.edge}-${l.key}-${k}`">
              <button type="button" :class="WRAP" :disabled="nodeLoading" :title="`${l.edgeLabel}: ${l.kindLabel} ${l.label}`" @click="open(l.key)">{{ l.edgeLabel }}: {{ l.kindLabel }} {{ l.label }}</button>
            </li>
          </ul>
        </section>
        <div v-if="stack.length > 1"><UiButton size="sm" @click="back">Quay lại</UiButton></div>
      </template>
    </UiDialog>
  </div>
</template>
