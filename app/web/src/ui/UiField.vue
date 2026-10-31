<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Label, required mark and hint around one form control (passed in the slot, styled with ui/classes.js). -->
<script setup>
defineProps({ id: { type: String, required: true }, label: { type: String, required: true }, required: Boolean, hint: String, wide: Boolean })
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5" :class="{ 'md:col-span-2': wide }">
    <label :for="id" class="text-small font-medium">
      {{ label }}<span v-if="required" class="ml-0.5 text-red" aria-label="bắt buộc">*</span>
    </label>
    <slot />
    <small v-if="hint" class="text-micro text-fog">{{ hint }}</small>
  </div>
</template>
