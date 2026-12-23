<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- An amount of money: thousands stand apart while it is typed, and the caret stays behind the digit it was behind. -->
<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { input } from '../../ui/classes.ts'
import { grouped, typedAmount } from './amount.ts'

const value = defineModel<string>({ default: '' })
// Values of a stored request come as plain digits.
const shown = computed({ get: () => grouped(String(value.value ?? '')), set: (now) => { value.value = typedAmount(shown.value, now) } })
function keepCaret(e: Event) {
  const el = e.target as HTMLInputElement
  const after = el.value.slice(el.selectionEnd ?? el.value.length).replace(/\D/g, '').length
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
  <input v-model="shown" type="text" inputmode="numeric" autocomplete="off" :class="input" @input="keepCaret" />
</template>
