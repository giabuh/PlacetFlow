<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The one button: primary once per surface, secondary for the rest, danger for destructive steps. -->
<script lang="ts">
const OLD_VARIANT: Record<string, string> = {
  primary: 'border-blue bg-blue text-canvas shadow-subtle hover:border-blue-deep hover:bg-blue-deep',
  secondary: 'border-smoke bg-canvas text-charcoal hover:bg-paper',
  danger: 'border-red bg-red text-canvas hover:bg-red-deep',
  link: 'border-transparent bg-transparent text-blue hover:underline',
  'link-danger': 'border-transparent bg-transparent text-red hover:underline',
}
const NEW_VARIANT: Record<string, string> = {
  primary: 'border-blue bg-blue text-canvas shadow-press hover:bg-blue-deep',
  secondary: 'border-2 border-ash bg-canvas text-charcoal shadow-press-neutral hover:bg-paper',
  danger: 'border-red bg-red text-canvas shadow-press-danger hover:bg-red-deep',
  link: 'border-transparent bg-transparent text-blue hover:underline',
  'link-danger': 'border-transparent bg-transparent text-red hover:underline',
}
const OLD_BASE = 'inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button border text-body font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55'
const NEW_BASE = 'inline-flex max-w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border text-body font-semibold transition disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0'
// Pressing a new-look button (not a link) sinks it onto its bottom edge.
const NEW_PRESS = ' active:translate-y-0.75 active:shadow-none'
const SIZE: Record<string, string> = { md: 'h-9 px-3.5', sm: 'h-8 px-3' }
</script>

<script setup lang="ts">
import { inject, type PropType } from 'vue'

defineProps({
  variant: { type: String, default: 'secondary' },
  size: { type: String, default: 'md' },
  type: { type: String as PropType<'button' | 'submit' | 'reset'>, default: 'button' },
  disabled: Boolean,
  wrap: Boolean,
})
const legacy = inject('legacyTheme', false)
const VARIANT = legacy ? OLD_VARIANT : NEW_VARIANT
const BASE = legacy ? OLD_BASE : NEW_BASE
const PRESS = legacy ? '' : NEW_PRESS
</script>

<template>
  <button :type="type" :disabled="disabled"
    :class="[BASE, VARIANT[variant], variant.startsWith('link') ? 'h-auto p-0 text-left'
      : (wrap ? (size === 'sm' ? 'min-h-8 h-auto px-3 py-1.5 rounded-card text-left whitespace-normal leading-snug' : 'min-h-9 h-auto px-3.5 py-1.5 rounded-card text-left whitespace-normal leading-snug')
        : SIZE[size] + ' whitespace-nowrap') + PRESS]">
    <!-- A word longer than the screen is cut with an ellipsis, not pushed past the edge. -->
    <slot v-if="variant.startsWith('link')" />
    <span v-else :class="wrap ? 'min-w-0 wrap-anywhere' : 'min-w-0 truncate'"><slot /></span>
  </button>
</template>
