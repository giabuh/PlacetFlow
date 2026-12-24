<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { CanvasCheckResponse } from '../../../../../server/canvas/types.ts'
import type { CanvasGraph } from '../model/types.ts'
import { differences, newErrors, parseCandidate } from '../model/json-edit.ts'
import { api } from '../../../core/api.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { textarea } from '../../../ui/classes.ts'

const props = defineProps<{ graph: CanvasGraph; baseVersion: number | null }>()
const emit = defineEmits<{ apply: [CanvasGraph] }>()
const open = ref(false)
const busy = ref(false)
const source = ref('')
const given = ref('')
const leaving = ref(false) // asked before typed text is dropped
const problem = ref('')
const candidate = shallowRef<CanvasGraph>()
const base = shallowRef<CanvasGraph>()
const checkedBase = shallowRef<CanvasGraph>()
const changes = computed(() => candidate.value && checkedBase.value ? differences(checkedBase.value, candidate.value) : [])
function reset() {
  candidate.value = undefined
  problem.value = ''
}
function begin() {
  reset()
  checkedBase.value = undefined
  base.value = props.graph
  source.value = given.value = JSON.stringify(props.graph, null, 2)
  open.value = true
}
defineExpose({ begin })
const close = () => { if (source.value !== given.value) leaving.value = true; else open.value = false }
function stale() {
  // The debounced visual preview can adopt the server's normalized copy while
  // the dialog is open. Accept that copy, but never overwrite a different edit.
  if (base.value === props.graph || (base.value && !differences(base.value, props.graph).length)
    || (checkedBase.value && !differences(checkedBase.value, props.graph).length)) return false
  reset()
  problem.value = 'Sơ đồ vừa thay đổi. Sao chép phần cần giữ rồi mở lại JSON.'
  return true
}
const check = (graph: unknown) => api<CanvasCheckResponse>('/admin/canvas/check', {
  method: 'POST', body: { graph, baseVersion: props.baseVersion },
})
async function confirm() {
  if (busy.value) return
  if (candidate.value) {
    if (stale()) return
    if (changes.value.length) { emit('apply', candidate.value); open.value = false }
    return
  }
  busy.value = true
  reset()
  try {
    const input = parseCandidate(source.value)
    const [before, after] = await Promise.all([check(base.value), check(input)])
    checkedBase.value = before.graph
    if (stale()) return
    if (after.graph.viewOnly || (props.baseVersion !== null && after.graph.process.key !== before.graph.process.key)) {
      throw new Error('Giữ nguyên mã bản đang dùng và chế độ chỉnh sửa.')
    }
    const errors = newErrors(before.findings, after.findings, before.graph, after.graph)
    if (errors.length) throw new Error(errors.slice(0, 3).map((f) => f.message).join(' '))
    candidate.value = after.graph
  } catch (e) {
    const error = e as Error & { body?: { findings?: { message: string }[] } }
    problem.value = error.body?.findings?.[0]?.message || error.message
  } finally { busy.value = false }
}
</script>

<template>
  <UiDialog :open="open" wide title="Sửa JSON" :busy="busy" :confirm-disabled="!!candidate && !changes.length"
    :confirm-label="candidate ? 'Áp dụng thay đổi' : 'Kiểm tra thay đổi'" cancel-label="Hủy" @close="close" @confirm="confirm">
    <p class="text-small text-steel">Kiểm tra trước khi áp dụng. Bạn có thể hoàn tác toàn bộ lần sửa này trên sơ đồ.</p>
    <UiAlert v-if="problem" tone="error" role="alert" class="wrap-anywhere">{{ problem }}</UiAlert>
    <div class="grid min-h-0 gap-4" :class="candidate && 'lg:grid-cols-2'">
      <textarea id="graph-json" v-model="source" aria-label="JSON của bản nháp" spellcheck="false" autocomplete="off" :disabled="busy"
        :class="textarea" class="h-80 w-full resize-none whitespace-pre font-mono! text-small! tabular-nums" @input="reset" />
      <section v-if="candidate" aria-live="polite" class="max-h-80 min-w-0 overflow-auto text-small">
        <h4 class="sticky top-0 border-b border-ash bg-canvas pb-2 font-semibold">{{ changes.length ? changes.length + ' thay đổi' : 'Không có thay đổi' }}</h4>
        <div v-for="item in changes.slice(0, 100)" :key="item.path" class="space-y-1 border-b border-ash py-2 font-mono wrap-anywhere">
          <p class="font-semibold">{{ item.path }}</p>
          <del class="block text-red-deep">{{ item.before }}</del>
          <ins class="block text-green-deep">{{ item.after }}</ins>
        </div>
        <p v-if="changes.length > 100">Đang hiện 100 thay đổi đầu tiên.</p>
      </section>
    </div>
  </UiDialog>
  <UiDialog :open="leaving" title="Bỏ phần đã sửa?" description="Phần JSON vừa sửa chưa được áp dụng và sẽ mất." confirm-label="Sửa tiếp" extra-label="Bỏ phần đã sửa" @close="leaving = false" @confirm="leaving = false" @extra="(leaving = false, open = false)" />
</template>
