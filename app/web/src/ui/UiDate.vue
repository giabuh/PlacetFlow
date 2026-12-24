<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A date, typed and read as day/month/year whatever the language of the browser, with the browser's own calendar behind a button.
     v-model: YYYY-MM-DD, '' or the typed text while it is not a date (ui/date.ts). `change`: once, when the person is done (left the box,
     pressed Enter, picked a day). Its own mistake shows in the UiField around it after the box is left. min and max: YYYY-MM-DD.
     Attrs go to the text box, `class` to the root; `look` replaces ui/classes.ts input on a screen with bigger controls. -->
<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, useAttrs, watch, watchEffect } from 'vue'
import { isDay, showDay } from '../../../server/workflow/day.ts'
import { input } from './classes.ts'
import { dateError, FIELD_ERROR, readDate } from './date.ts'
import UiIcon from './UiIcon.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({ modelValue: { type: String, default: '' }, min: String, max: String, disabled: Boolean, look: { type: String, default: input } })
const emit = defineEmits<{ 'update:modelValue': [value: string]; change: [value: string] }>()
const attrs = useAttrs()
const boxAttrs = computed(() => { const { class: _, ...rest } = attrs; return rest })

const text = ref(String(showDay(props.modelValue)))
const left = ref(false)
let done = props.modelValue
watch(() => props.modelValue, (value) => {
  if (value === readDate(text.value)) return
  text.value = String(showDay(value))
  done = value
  left.value = false
})

const error = computed(() => (left.value && !props.disabled ? dateError(readDate(text.value), props) : ''))
const field = inject(FIELD_ERROR, null)
if (field) {
  watchEffect(() => { field.value = error.value })
  onBeforeUnmount(() => { field.value = '' })
}

function type(event: Event) {
  const box = event.target as HTMLInputElement
  // The number pad of a phone may have no slash: one more digit after a full day or month gets it.
  const grew = box.value.length === text.value.length + 1 && box.value.startsWith(text.value)
  text.value = grew ? box.value.replace(/^(\d\d)(\d)$/, '$1/$2').replace(/^(\d{1,2}([-/.])\d\d)(\d)$/, '$1$2$3') : box.value
  const value = readDate(text.value)
  if (!dateError(value, props)) left.value = false
  emit('update:modelValue', value)
}
function finish() {
  const value = readDate(text.value)
  text.value = String(showDay(value))
  left.value = true
  if (value === done) return
  done = value
  emit('change', value)
}

// The calendar belongs to a native date input nobody sees; without showPicker there is no button.
const calendar = ref<HTMLInputElement | null>(null)
const hasCalendar = ref(false)
onMounted(() => { hasCalendar.value = 'showPicker' in (globalThis.HTMLInputElement?.prototype ?? {}) })
function pick() {
  const value = readDate(text.value)
  calendar.value!.value = isDay(value) && !dateError(value, props) ? value : ''
  calendar.value!.showPicker()
}
function picked() {
  const { value } = calendar.value!
  calendar.value!.value = ''
  text.value = String(showDay(value))
  emit('update:modelValue', value)
  finish()
}
</script>

<template>
  <div class="relative min-w-0" :class="$attrs.class">
    <input v-bind="boxAttrs" type="text" inputmode="numeric" autocomplete="off" placeholder="ngày/tháng/năm" :value="text" :disabled="disabled" :aria-invalid="error ? 'true' : boxAttrs['aria-invalid'] as 'true' | undefined"
      :class="[look, 'pointer-coarse:h-11', hasCalendar && 'pr-11']" @input="type" @blur="finish" @keydown.enter="finish">
    <template v-if="hasCalendar">
      <!-- Its value is only right while the calendar is open: one outside min and max would stop the form around it without a word. -->
      <input ref="calendar" type="date" tabindex="-1" aria-hidden="true" :min="min" :max="max" :disabled="disabled" class="pointer-events-none absolute inset-0 size-full opacity-0" @change="picked">
      <button type="button" aria-label="Chọn ngày trên lịch" title="Chọn ngày trên lịch" :disabled="disabled"
        class="absolute inset-y-0 right-0 grid w-10 cursor-pointer place-items-center rounded-input text-steel hover:text-charcoal disabled:cursor-not-allowed disabled:opacity-55 pointer-coarse:w-11" @click="pick"><UiIcon name="calendar" /></button>
    </template>
  </div>
</template>
