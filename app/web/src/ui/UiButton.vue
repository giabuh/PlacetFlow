<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The one button. primary: the one main action of a screen; secondary: the others; quiet: a light action inside a row or a text;
     danger: a step that destroys something, quiet-danger the light one. With `href` it is a link that looks the same. `loading`
     keeps the button in place, turning and locked, while its action runs. `wrap` lets a long label take several lines. -->
<script lang="ts">
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger' | 'quiet-danger'
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-blue bg-blue text-canvas hover:border-blue-deep hover:bg-blue-deep active:brightness-90',
  secondary: 'border-field bg-canvas text-charcoal hover:border-steel hover:bg-paper active:bg-ash',
  quiet: 'border-transparent bg-transparent text-blue hover:bg-blue-tint hover:text-blue-deep active:bg-ash',
  danger: 'border-red bg-red text-canvas hover:border-red-deep hover:bg-red-deep active:brightness-90',
  'quiet-danger': 'border-transparent bg-transparent text-red hover:bg-red-tint hover:text-red-deep active:bg-ash',
}
const BASE = 'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55'
const FIXED = { md: 'max-w-full h-10 px-4 whitespace-nowrap', sm: 'max-w-full h-8 px-3 whitespace-nowrap pointer-coarse:h-10' }
const WRAP = { md: 'max-w-full min-h-10 px-4 py-2 text-left', sm: 'max-w-full min-h-8 px-3 py-1 text-left pointer-coarse:min-h-10' }
// The tint of a quiet button reaches past its text, so the text itself stays in line with what is above and below it.
const QUIET = '-mx-1.75 max-w-quiet min-h-8 px-1.5 py-1 text-left wrap-anywhere pointer-coarse:min-h-10'
</script>

<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './UiIcon.vue'

const props = withDefaults(defineProps<{
  variant?: ButtonVariant
  size?: 'md' | 'sm'
  type?: 'button' | 'submit' | 'reset'
  href?: string
  icon?: string
  loading?: boolean
  disabled?: boolean
  wrap?: boolean
}>(), { variant: 'secondary', size: 'md', type: 'button' })
const quiet = computed(() => props.variant.startsWith('quiet'))
const off = computed(() => props.disabled || props.loading)
const attrs = computed(() => (props.href === undefined
  ? { type: props.type, disabled: off.value }
  : { href: off.value ? undefined : props.href, role: off.value ? 'link' : undefined, 'aria-disabled': off.value || undefined }))
</script>

<template>
  <component :is="href === undefined ? 'button' : 'a'" v-bind="attrs" :aria-busy="loading || undefined"
    :class="[BASE, size === 'sm' ? 'text-small' : 'text-body', VARIANT[variant], quiet ? QUIET : (wrap ? WRAP : FIXED)[size]]">
    <UiIcon v-if="loading || icon" :name="loading ? 'loader-circle' : icon!" :class="loading && 'animate-spin'" />
    <!-- A word longer than the screen is cut with an ellipsis, not pushed past the edge. -->
    <slot v-if="quiet" />
    <span v-else :class="wrap ? 'min-w-0 wrap-anywhere' : 'min-w-0 truncate'"><slot /></span>
  </component>
</template>
