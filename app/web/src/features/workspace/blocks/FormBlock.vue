<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How the form will look. The working form comes from the page (PageView's form slot). -->
<script setup lang="ts">
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import { input } from '../../../ui/classes.ts'
import { usePage } from '../context.ts'
import BlockCard from './BlockCard.vue'

defineProps<{ block: ResolvedBlock }>()
const page = usePage()
</script>

<template>
  <BlockCard :block="block" title="Biểu mẫu">
    <div class="grid gap-4" :class="page.device !== 'phone' && 'grid-cols-2'">
      <UiField v-for="f in block.fields" :id="`mau-${block.id}-${f.id}`" :key="f.id" :label="f.name" :required="f.required"><input :id="`mau-${block.id}-${f.id}`" disabled :class="input"></UiField>
    </div>
    <p v-if="!block.fields?.length" class="text-body text-steel">Bước này không có mục cần điền.</p>
    <UiButton variant="primary" class="mt-4" disabled>{{ page.page.kind === 'create' ? page.app.create : 'Hoàn thành' }}</UiButton>
  </BlockCard>
</template>
