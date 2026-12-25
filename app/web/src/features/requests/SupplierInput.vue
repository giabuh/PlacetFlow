<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A supplier, found by name or number while the person types (spec D61). v-model holds the tax code, which the process looks up; the box
     shows the name. A number that is not in the list stays, and the person is told; a name that was not chosen is no answer.
     nameable: the sender may say that theirs is not in the list (@unlisted, with what was typed). -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import type { SuppliersResponse } from '../../../../server/requests/types.ts'
import type { ApiOptions } from '../../core/api.ts'
import { debounce } from '../../core/debounce.ts'
import { FIELD_ERROR } from '../../ui/date.ts'
import UiButton from '../../ui/UiButton.vue'
import UiCombobox, { type ComboOption } from '../../ui/UiCombobox.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ field: string; definition: string; nameable?: boolean; callApi: <T = unknown>(path: string, opts?: ApiOptions) => Promise<T> }>()
const number = defineModel<string>({ default: '' })
const emit = defineEmits<{ unlisted: [typed: string] }>()
type Supplier = SuppliersResponse[number]
const digitsOf = (s: string) => (/^[\d\s.-]+$/.test(s.trim()) ? s.replace(/\D/g, '') : '')

const text = ref(number.value)
const found = ref<Supplier[]>([])
const chosen = ref<Supplier | null>(null)
const asked = ref('') // the text the matches answer
const failed = ref(false)
const left = ref(false)

async function ask() {
  const q = text.value.trim()
  if (q.length < 2 || chosen.value) return
  try {
    const rows = await props.callApi<SuppliersResponse>(`/requests/suppliers?${new URLSearchParams({ processId: props.definition, field: props.field, q })}`)
    if (q !== text.value.trim()) return
    found.value = rows
    asked.value = q
    failed.value = false
    const same = digitsOf(q) && rows.find((r) => digitsOf(r.number) === digitsOf(q))
    // A whole number names its supplier; the box keeps the number while the person is in it.
    if (same) { chosen.value = same; if (left.value) text.value = same.name }
  } catch { if (q === text.value.trim()) failed.value = true }
}
const later = debounce(ask, 250)
onBeforeUnmount(later.cancel)

// Another value from outside: a kept draft, the request it was made from, the assistant.
watch(number, (now) => {
  if (now === (chosen.value?.number ?? digitsOf(text.value))) return
  chosen.value = null
  found.value = []
  asked.value = ''
  text.value = now
  left.value = true
  void ask()
})
onMounted(() => { if (number.value) { left.value = true; void ask() } })

function type(now: string) {
  text.value = now
  chosen.value = null
  left.value = false
  if (now.trim().length < 2) { found.value = []; asked.value = '' }
  number.value = digitsOf(now)
  later.schedule()
}
const UNLISTED = 'unlisted'
const missing = computed(() => !!asked.value && asked.value === text.value.trim() && !found.value.length)
const options = computed<ComboOption[]>(() => (chosen.value && !digitsOf(text.value)) || !found.value.length ? [] : [
  ...found.value.map((s) => ({ value: s.number, label: s.name, note: `Mã số thuế ${s.number}` })),
  ...(props.nameable ? [{ value: UNLISTED, label: 'Chưa chọn, hoặc không thấy trong danh sách', aside: true }] : [])])
function pick(value: string) {
  later.cancel()
  if (value === UNLISTED) return unlisted()
  const s = found.value.find((x) => x.number === value)!
  chosen.value = s
  text.value = s.name
  number.value = s.number
}
function unlisted() {
  later.cancel()
  emit('unlisted', digitsOf(text.value) || chosen.value ? '' : text.value.trim())
}
function leave() {
  left.value = true
  if (chosen.value) text.value = chosen.value.name
}
function retry() {
  failed.value = false
  void ask()
}

// A name nobody chose would be lost without a word.
const loose = computed(() => (left.value && !chosen.value && text.value.trim() && !digitsOf(text.value)
  ? `Chưa chọn nhà cung cấp. Chọn một tên trong danh sách${props.nameable ? ', hoặc bấm “Chưa chọn, hoặc không thấy trong danh sách”' : ', hoặc gõ mã số thuế'}.` : ''))
const problem = inject(FIELD_ERROR, null)
if (problem) {
  watchEffect(() => { problem.value = loose.value })
  onBeforeUnmount(() => { problem.value = '' })
}
</script>

<template>
  <UiCombobox v-bind="$attrs" :model-value="text" :options="options" label="Nhà cung cấp tìm thấy" @update:model-value="type" @pick="pick" @leave="leave" />
  <div role="status" class="text-small text-steel wrap-anywhere empty:hidden">
    <p v-if="chosen && !digitsOf(text)" class="tabular-nums">Mã số thuế {{ chosen.number }}</p>
    <p v-else-if="chosen">{{ chosen.name }}</p>
    <p v-else-if="failed">Chưa tải được danh sách. Bạn gõ mã số thuế vào ô trên, hoặc thử lại.</p>
    <p v-else-if="missing">{{ digitsOf(text) ? 'Không có nhà cung cấp nào mang mã số này trong danh sách.' : 'Không có tên nào khớp. Thử gõ một phần của tên.' }}</p>
  </div>
  <div class="flex flex-wrap gap-2 empty:hidden">
    <UiButton v-if="failed" size="sm" @click="retry">Thử lại</UiButton>
    <UiButton v-if="nameable && !chosen" size="sm" variant="quiet" @click="unlisted">Chưa chọn, hoặc không thấy trong danh sách</UiButton>
  </div>
</template>
