<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- An amount of money: thousands stand apart while it is typed, and the caret stays behind the digit it was behind. An amount in words
     (80 triệu) becomes its digits when the person is done; what is no amount is said then, in the UiField around it. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watchEffect } from 'vue'
import { input } from '../../ui/classes.ts'
import { FIELD_ERROR } from '../../ui/date.ts'
import { grouped, NO_AMOUNT, readMoney, typedAmount } from './amount.ts'

const value = defineModel<string>({ default: '' })
// Values of a stored request come as plain digits.
const shown = computed({ get: () => { const v = String(value.value ?? ''); return v.endsWith(' ') ? v : grouped(v) }, set: (now) => { left.value = false; value.value = typedAmount(shown.value, now) } })
const left = ref(false)
function finish() {
  const n = readMoney(shown.value)
  if (n !== null) value.value = grouped(String(n))
  left.value = true
}
const field = inject(FIELD_ERROR, null)
if (field) {
  watchEffect(() => { field.value = left.value && shown.value.trim() && readMoney(shown.value) === null ? NO_AMOUNT : '' })
  onBeforeUnmount(() => { field.value = '' })
}
function keepCaret(e: Event) {
  const el = e.target as HTMLInputElement
  const after = el.value.slice(el.selectionEnd ?? el.value.length).replace(/\D/g, '').length
  // In a text with words the caret is where the browser put it.
  if (!/^[\d.]*$/.test(shown.value)) return
  nextTick(() => {
    // The box also holds what the change left out, such as a dot typed by hand.
    if (el.value !== shown.value) el.value = shown.value
    let at = el.value.length
    for (let left = after; left > 0 && at > 0; at--) if (/\d/.test(el.value[at - 1]!)) left--
    el.setSelectionRange(at, at)
  })
}
</script>

<template>
  <input v-model="shown" type="text" inputmode="numeric" autocomplete="off" :class="input" @input="keepCaret" @blur="finish" @keydown.enter="finish" />
</template>
