<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The one button: primary once per surface, secondary for the rest, danger for destructive steps. -->
<script setup>
import { inject } from 'vue'

defineProps({
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  type: { type: String, default: 'button' },
  disabled: Boolean,
})
const legacy = inject('legacyTheme', false)
const OLD_VARIANT = {
  primary: 'border-blue bg-blue text-canvas shadow-subtle hover:border-blue-deep hover:bg-blue-deep',
  secondary: 'border-smoke bg-canvas text-charcoal hover:bg-paper',
  danger: 'border-red bg-red text-canvas hover:bg-red-deep',
  link: 'border-transparent bg-transparent text-blue hover:underline',
  'link-danger': 'border-transparent bg-transparent text-red hover:underline',
}
const NEW_VARIANT = {
  primary: 'border-blue bg-blue text-canvas shadow-press hover:bg-blue-deep active:translate-y-0.75 active:shadow-none',
  secondary: 'border-2 border-ash bg-canvas text-charcoal shadow-press-neutral hover:bg-paper active:translate-y-0.75 active:shadow-none',
  danger: 'border-red bg-red text-canvas shadow-press-danger hover:bg-red-deep active:translate-y-0.75 active:shadow-none',
  link: 'border-transparent bg-transparent text-blue hover:underline',
  'link-danger': 'border-transparent bg-transparent text-red hover:underline',
}
const VARIANT = legacy ? OLD_VARIANT : NEW_VARIANT
const BASE = legacy
  ? 'inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button border text-body font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55'
  : 'inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border text-body font-semibold transition disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0'
const SIZE = { md: 'h-9 px-3.5', sm: 'h-8 px-3' }
</script>

<template>
  <button :type="type" :disabled="disabled"
    :class="[BASE, VARIANT[variant], variant.startsWith('link') ? 'h-auto p-0 text-left' : SIZE[size] + ' whitespace-nowrap']">
    <!-- A word longer than the screen is cut with an ellipsis, not pushed past the edge. -->
    <slot v-if="variant.startsWith('link')" />
    <span v-else class="min-w-0 truncate"><slot /></span>
  </button>
</template>
