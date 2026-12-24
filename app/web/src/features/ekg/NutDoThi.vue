<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The source a Hỏi đáp answer cites, opened in a dialog: its facts and the nodes it links to, which open on top
     ("Quay lại" pops one). Shared by the Hỏi đáp page and the assistant panel: call open(key) through a ref. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import type { HoiDapNodeResponse } from '../../../../server/ekg/types.ts'
import { api } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import { errorText, nodeName } from './hoi-dap.ts'

const props = defineProps({ initialError: String })
const WRAP = 'max-w-full cursor-pointer rounded-full border border-ash bg-canvas px-3 py-1.5 text-left text-small font-semibold text-charcoal transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-55'
const stack = ref<HoiDapNodeResponse[]>([])
const error = ref(props.initialError ?? '')
const node = computed(() => stack.value.at(-1))
// The dialog opens only in a browser (its modal helper needs `document`; the render tests run without one).
const mounted = ref(false)
onMounted(() => { mounted.value = true })
const busy = ref(false)
const top = ref<HTMLElement | null>(null)

async function open(key: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const first = !stack.value.length
  try {
    const card = await api<HoiDapNodeResponse>(`/hoi-dap/nut/${encodeURIComponent(key)}`)
    stack.value = [...stack.value, card]
    if (!first) { await nextTick(); top.value?.focus() }
  } catch (e) {
    // The answer stays; the message shows in the dialog.
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
const back = async () => { error.value = ''; stack.value = stack.value.slice(0, -1); await nextTick(); top.value?.focus() }
const close = () => { stack.value = []; error.value = '' }
defineExpose({ open, close, busy })
</script>

<template>
  <UiDialog :open="mounted && (stack.length > 0 || !!error)" :title="node ? nodeName(node.kindLabel, node.label) : 'Không mở được'" info @close="close">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <template v-if="node">
      <div ref="top" tabindex="-1" class="sr-only">{{ nodeName(node.kindLabel, node.label) }}</div>
      <!-- What the departments' data say about a supplier: a hint to look, in words, first of all. -->
      <UiAlert v-if="node.dataCheck?.points.length" tone="wait">
        <p class="font-medium">{{ node.dataCheck.points.length }} điều nên kiểm tra</p>
        <ul class="mt-1 flex list-disc flex-col gap-1 pl-5"><li v-for="p in node.dataCheck.points" :key="p">{{ p }}</li></ul>
        <p class="mt-1.5 text-small">{{ node.dataCheck.note }}</p>
      </UiAlert>
      <p v-else-if="node.dataCheck" class="text-body">{{ node.dataCheck.note }}</p>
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
            <button type="button" :class="WRAP" :disabled="busy" @click="open(l.key)">{{ l.edgeLabel }}: {{ nodeName(l.kindLabel, l.label, ' ', l.edgeLabel) }}</button>
          </li>
        </ul>
      </section>
      <div v-if="stack.length > 1"><UiButton size="sm" @click="back">Quay lại</UiButton></div>
    </template>
  </UiDialog>
</template>
