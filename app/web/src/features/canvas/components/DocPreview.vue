<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The issued document as a white page, laid out like the PDF (server/documents/documents.ts renderRecord); «» marks a value no request has yet. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { config, t } from '../../../core/terms.ts'
import type { DocPreviewData } from './types.ts'

const props = defineProps({ preview: { type: Object as PropType<DocPreviewData>, required: true } })
const org = computed(() => config.value.orgName || `«Tên ${t('donVi')}»`)
const rows = computed(() => [
  { id: 'dp-content', heading: `Nội dung ${t('hoSo')}`, list: props.preview.fields },
  { id: 'dp-trail', heading: 'Các cấp đã duyệt', list: props.preview.trail },
  { id: 'dp-dates', heading: null, list: [{ label: 'Ngày cấp', value: '«ngày cấp»' }, { label: 'Có giá trị đến hết ngày', value: '«ngày hết hạn»' }] },
])
</script>

<template>
  <div class="rounded-card bg-paper-soft p-4">
    <article id="dp-page" class="mx-auto flex max-w-xl flex-col gap-4 bg-canvas p-8 text-body text-ink shadow-overlay" :aria-label="`Xem trước ${t('vanBan')}`">
      <header v-if="config.printNationalHeader" class="text-center text-small font-bold">
        <p>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p class="border-b border-ink pb-1">Độc lập - Tự do - Hạnh phúc</p>
      </header>
      <p id="dp-org" class="font-bold">{{ org }}</p>
      <div class="text-center">
        <h4 id="dp-title" class="text-title font-bold">{{ preview.title }}</h4>
        <p id="dp-process">{{ preview.process || `«Tên ${t('quyTrinh')}»` }}</p>
      </div>
      <section v-for="s in rows" :id="s.id" :key="s.id" class="flex flex-col gap-1">
        <h5 v-if="s.heading" class="font-bold">{{ s.heading }}</h5>
        <p v-for="(r, i) in s.list" :key="i" class="flex gap-2"><span class="w-2/5 shrink-0">{{ r.label }}:</span><span class="font-bold wrap-anywhere">{{ r.value }}</span></p>
      </section>
      <div id="dp-qr" class="grid size-24 place-items-center self-end border border-ash text-small text-fog" aria-hidden="true">QR</div>
    </article>
  </div>
</template>
