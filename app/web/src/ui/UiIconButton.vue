<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A button that is only an icon. `label` is its name for a screen reader and the tip on hover, so it cannot be left out. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './UiIcon.vue'

const props = withDefaults(defineProps<{
  icon: string
  label: string
  variant?: 'quiet' | 'secondary' | 'primary' | 'danger'
  size?: 'md' | 'sm'
  href?: string
  loading?: boolean
  disabled?: boolean
}>(), { variant: 'quiet', size: 'md' })
const LOOK = {
  quiet: 'border-transparent bg-transparent text-steel hover:bg-paper hover:text-charcoal',
  secondary: 'border-field bg-canvas text-slate hover:border-steel hover:bg-paper hover:text-charcoal',
  primary: 'border-blue bg-blue text-canvas hover:border-blue-deep hover:bg-blue-deep',
  danger: 'border-transparent bg-transparent text-steel hover:bg-red-tint hover:text-red-deep',
}
const off = computed(() => props.disabled || props.loading)
const attrs = computed(() => (props.href === undefined
  ? { type: 'button' as const, disabled: off.value }
  : { href: off.value ? undefined : props.href, role: off.value ? 'link' : undefined, 'aria-disabled': off.value || undefined }))
</script>

<template>
  <component :is="href === undefined ? 'button' : 'a'" v-bind="attrs" :aria-label="label" :title="label" :aria-busy="loading || undefined"
    class="inline-grid shrink-0 cursor-pointer place-items-center rounded-button border transition-colors active:bg-ash active:text-charcoal disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
    :class="[LOOK[variant], size === 'sm' ? 'size-8 pointer-coarse:size-10' : 'size-10']">
    <UiIcon :name="loading ? 'loader-circle' : icon" :class="loading && 'animate-spin'" />
  </component>
</template>
