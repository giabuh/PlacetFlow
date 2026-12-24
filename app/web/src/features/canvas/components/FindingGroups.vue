<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The remarks of a release check by kind; a remark with a place opens it. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import type { AppFinding } from '../model/app-release.ts'
import { isLinkProblem } from '../model/record-link.ts'

defineProps({
  groups: { type: Array as PropType<{ id: string; title: string; tone: string; rows: { f: AppFinding; text: string }[] }[]>, required: true },
  busy: Boolean,
})
const emit = defineEmits<{ focus: [AppFinding] }>()
// A remark about the workflow as a whole has nothing to open.
const opens = (f: AppFinding) => !!(f.level === 'block' || f.page || f.node || f.edge || f.field || f.code.startsWith('group-'))
const action = (f: AppFinding) => (isLinkProblem(f) ? 'Mở thiết lập' : f.page ? 'Mở trang' : f.node || f.edge ? 'Mở bước' : f.code === 'slug' || f.code === 'version' ? 'Mở gói' : 'Mở thông tin')
</script>

<template>
  <section v-for="g in groups" :key="g.id" :data-impact="g.id">
    <h4 class="border-b border-ash pb-1.5 text-body font-semibold" :class="g.tone">{{ g.title }} ({{ g.rows.length }})</h4>
    <ul class="divide-y divide-ash">
      <li v-for="({ f, text }, i) in g.rows" :key="i" class="flex items-start justify-between gap-4 py-2 text-body">
        <span class="min-w-0 wrap-anywhere">{{ text }}</span>
        <UiButton v-if="opens(f)" variant="quiet" :data-finding="f.code" :disabled="busy" :aria-label="`${action(f)}: ${text}`" @click="emit('focus', f)">{{ action(f) }}</UiButton>
      </li>
    </ul>
  </section>
</template>
