<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The one button: primary once per surface, secondary for the rest, danger for destructive steps. -->
<script setup>
defineProps({
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  type: { type: String, default: 'button' },
  disabled: Boolean,
})
const VARIANT = {
  primary: 'border-blue bg-blue text-canvas shadow-subtle hover:border-blue-deep hover:bg-blue-deep',
  secondary: 'border-smoke bg-canvas text-charcoal hover:bg-paper',
  danger: 'border-red bg-red text-canvas hover:bg-red-deep',
  link: 'border-transparent bg-transparent text-blue hover:underline',
  'link-danger': 'border-transparent bg-transparent text-red hover:underline',
}
const SIZE = { md: 'h-9 px-3.5', sm: 'h-8 px-3' }
</script>

<template>
  <button :type="type" :disabled="disabled"
    class="inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button border text-body font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55"
    :class="[VARIANT[variant], variant.startsWith('link') ? 'h-auto p-0 text-left' : SIZE[size] + ' whitespace-nowrap']">
    <!-- A word longer than the screen is cut with an ellipsis, not pushed past the edge. -->
    <slot v-if="variant.startsWith('link')" />
    <span v-else class="min-w-0 truncate"><slot /></span>
  </button>
</template>
