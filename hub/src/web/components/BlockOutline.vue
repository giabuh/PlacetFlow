<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The outline of a page's blocks: what each one is and which fields it shows. Never live data, nothing here can be pressed. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { catalog, isContainer } from '../../../../app/web/src/features/page-builder/catalog.ts'
import type { OutlineBlock } from '../../worker/types.ts'
import type { PackageRegister } from '../../../../app/server/studio/package.ts'

defineOptions({ name: 'BlockOutline' })
defineProps({ blocks: { type: Array as PropType<OutlineBlock[]>, required: true }, registers: { type: Array as PropType<PackageRegister[]>, required: true } })
const kinds = catalog()
const views = { list: 'Danh sách', table: 'Bảng', board: 'Bảng cột', calendar: 'Lịch', gallery: 'Thẻ' }
</script>

<template>
  <ul class="m-0 grid list-none gap-2.5 p-0">
    <li v-for="b in blocks" :key="b.id" class="min-w-0" :class="isContainer(b.type) ? 'rounded-md border border-dashed border-smoke p-2.5' : b.type === 'divider' ? '' : 'rounded-input border border-ash bg-canvas px-3 py-2.5'">
      <template v-if="b.type === 'divider'"><hr class="m-0 border-0 border-t border-smoke" /><span class="sr-only">{{ kinds.divider.name }}</span></template>
      <template v-else>
        <p class="m-0 flex flex-wrap items-baseline justify-between gap-x-3 break-words">
          <span class="min-w-0 font-semibold text-ink">{{ b.title || kinds[b.type].name }}</span>
          <span class="text-micro text-fog">{{ [b.title && kinds[b.type].name, b.type === 'records' && b.view && views[b.view]].filter(Boolean).join(' · ') }}</span>
        </p>
        <p v-if="b.text" class="mb-0 mt-1 whitespace-pre-wrap break-words text-small text-slate">{{ b.text }}</p>
        <div v-if="b.type === 'form' && b.fields?.length" class="mt-2 grid gap-2 sm:grid-cols-2">
          <div v-for="(f, i) in b.fields" :key="i" class="min-w-0">
            <span class="block break-words text-small text-slate">{{ f.name }}<span v-if="f.required" class="text-fog"> (bắt buộc)</span></span>
            <span class="mt-1 block h-7 rounded-input border border-smoke bg-paper-soft" aria-hidden="true"></span>
          </div>
        </div>
        <p v-else-if="b.type === 'form'" class="mb-0 mt-1 text-small text-slate">Quyết định và ý kiến của người xử lý.</p>
        <p v-else-if="b.fields?.length" class="mb-0 mt-1 break-words text-small text-slate">{{ b.fields.map((f) => f.name).join(' · ') }}</p>
        <p v-if="b.more" class="mb-0 mt-1 text-small text-fog">và {{ b.more }} mục nữa</p>
        <p v-if="b.type === 'register'" class="mb-0 mt-1 break-words text-small text-slate">{{ registers.find((r) => r.id === b.register)?.name }}</p>
        <BlockOutline v-if="b.children?.length" class="mt-2.5" :class="b.type === 'columns' ? 'sm:grid-cols-2' : ''" :blocks="b.children" :registers="registers" />
      </template>
    </li>
  </ul>
</template>
