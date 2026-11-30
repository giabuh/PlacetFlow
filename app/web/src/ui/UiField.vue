<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Label, required mark, hint and error around one form control (passed in the slot, styled with ui/classes.ts). With an
     error, a consumer binds the slot prop on its control: <UiField v-slot="{ attrs }"><input v-bind="attrs" /></UiField>. -->
<script setup lang="ts">
// @ts-nocheck
import { computed, inject } from 'vue'

const props = defineProps({ id: { type: String, required: true }, label: { type: String, required: true }, required: Boolean, hint: String, error: String, wide: Boolean })
const legacy = inject('legacyTheme', false)
const attrs = computed(() => (props.error ? { 'aria-invalid': 'true', 'aria-describedby': `${props.id}-error` } : {}))
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5" :class="{ 'md:col-span-2': wide }">
    <label :for="id" class="text-small" :class="legacy ? 'font-medium' : 'font-semibold text-charcoal'">
      {{ label }}<span v-if="required" class="ml-0.5 text-red" aria-label="bắt buộc">*</span>
    </label>
    <slot :attrs="attrs" />
    <small v-if="hint" class="text-micro text-fog">{{ hint }}</small>
    <small v-if="error" :id="`${id}-error`" class="text-small text-red-deep">{{ error }}</small>
  </div>
</template>
