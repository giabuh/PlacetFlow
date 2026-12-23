<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The chain of what approving pulls along (spec giao diện gọn): one row per link, icon · name · before ➜ after, joined by ↓.
     A row with evidence is a button; pressing it opens "Căn cứ" right under it and tells the parent (to light the graph). -->
<script setup lang="ts">
import { ref, watch, type PropType } from 'vue'
import UiIcon from './UiIcon.vue'
import { pathText } from '../features/ekg/impact.ts'

type ChuoiCanCu = { node?: string; label?: string; edge?: string; fact?: string }
type ChuoiLink = {
  ma: string
  muc: string
  icon: string
  nhan: string
  phu?: string
  truoc?: string
  sau: string
  day?: string
  canCu: ChuoiCanCu[]
  related?: string[]
}

const props = defineProps({ mat: { type: Array as PropType<ChuoiLink[]>, required: true } })
const emit = defineEmits(['chon'])
const TONE: Record<string, string> = {
  chan: 'border-red bg-red-tint', 'luu-y': 'border-amber bg-amber-tint', ok: 'border-green bg-green-tint',
  'chua-kiem-tra': 'border-ash bg-canvas', 'trung-tinh': 'border-ash bg-canvas',
}
const VALUE: Record<string, string> = { chan: 'text-red-deep', 'luu-y': 'text-amber', ok: 'text-green' }
const ICON: Record<string, string[]> = {
  'ho-so': ['M6 2.5h6l3.5 3.5v11.5h-9.5z', 'M12 2.5V6h3.5'],
  tien: ['M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M10 6.5v7', 'M12.2 8.2c-.4-.6-1.2-1-2.2-1c-1.3 0-2.2.7-2.2 1.5s.9 1.3 2.2 1.5s2.2.7 2.2 1.5s-.9 1.5-2.2 1.5c-1 0-1.8-.4-2.2-1'],
  cho: ['M6 3h8', 'M6 17h8', 'M7 3c0 4 6 4 6 7s-6 3-6 7', 'M13 3c0 4-6 4-6 7s6 3 6 7'],
  lich: ['M4 5h12v11H4z', 'M4 8.5h12', 'M7.5 3v3', 'M12.5 3v3'],
  lap: ['M4.5 10a5.5 5.5 0 0 1 9.6-3.6L16 8', 'M16 4v4h-4', 'M15.5 10a5.5 5.5 0 0 1-9.6 3.6L4 12', 'M4 16v-4h4'],
}
const open = ref<string | null>(null)
// A new chain closes the open row and tells the parent, so the graph does not stay lit for a row that is gone.
watch(() => props.mat, () => { if (open.value) emit('chon', null); open.value = null })
function toggle(m: ChuoiLink) {
  open.value = open.value === m.ma ? null : m.ma
  emit('chon', open.value ? m : null)
}
</script>

<template>
  <ol class="flex flex-col" aria-label="Nếu duyệt">
    <li v-for="(m, i) in mat" :key="m.ma" class="flex flex-col">
      <span v-if="i" aria-hidden="true" class="py-0.5 pl-3.5 text-fog"><UiIcon name="arrow-down" class="size-4" /></span>
      <component :is="m.canCu.length ? 'button' : 'div'" :id="`chuoi-${m.ma}`" :type="m.canCu.length ? 'button' : undefined"
        :aria-expanded="m.canCu.length ? open === m.ma : undefined" :title="m.day || undefined"
        class="flex w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-button border px-3 py-2 text-left"
        :class="[TONE[m.muc] ?? TONE['trung-tinh'], open === m.ma && '']" @click="m.canCu.length && toggle(m)">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-5 shrink-0 text-steel">
          <path v-for="d in ICON[m.icon] ?? []" :key="d" :d="d" />
        </svg>
        <span class="min-w-0 flex-1 basis-40 wrap-anywhere">{{ m.nhan }}<span v-if="m.phu" class="ml-1 text-small text-fog">{{ m.phu }}</span></span>
        <span class="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <template v-if="m.truoc"><span class="sr-only">trước </span><s class="text-small text-fog">{{ m.truoc }}</s><UiIcon name="arrow-right" class="size-4 text-fog" /><span class="sr-only">, sau khi duyệt </span></template>
          <b class="font-semibold" :class="VALUE[m.muc]">{{ m.sau }}</b>
        </span>
      </component>
      <p v-if="open === m.ma" role="note" class="mt-1 rounded-md border border-ash bg-paper-soft px-3 py-2 text-small text-steel wrap-anywhere">
        <span class="font-semibold text-charcoal">Căn cứ: </span>{{ pathText(m.canCu) }}
      </p>
    </li>
  </ol>
</template>
