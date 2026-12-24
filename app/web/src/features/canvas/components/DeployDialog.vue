<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The last look before an ordinary process is put into use (§9.3). `inline` is for a test: it renders the body without UiDialog,
     because a teleport leaves no text in a server render. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import type { ThayDoiImpactResponse } from '../../../../../server/ekg/types.ts'
import { t, T } from '../../../core/terms.ts'
import TacDong from '../../thay-doi/TacDong.vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UseSummary from './UseSummary.vue'
import type { DryRun } from '../model/dry-run.ts'
import type { CanvasCatalog, CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  tryAll: { type: Function as PropType<() => Promise<DryRun>>, required: true },
  first: Boolean,
  running: { type: Number, default: 0 },
  stopped: Boolean, // the version in use takes no new case; this one will
  renamed: Boolean,
  overwrites: { type: Number as PropType<number | null>, default: null },
  error: { type: String, default: '' },
  warnings: { type: Array as PropType<string[]>, default: () => [] },
  // What the draft changes against the running version, or why it could not be worked out.
  impact: { type: Object as PropType<ThayDoiImpactResponse | null>, default: null },
  impactError: { type: String, default: '' },
  busy: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['close', 'confirm'])
const dialog = () => ({ open: true, wide: true, title: `Đưa vào sử dụng: ${props.graph.process.name}`, confirmLabel: 'Đưa vào sử dụng', busy: props.busy, onClose: () => emit('close'), onConfirm: () => emit('confirm') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <UiAlert v-if="overwrites !== null" tone="wait">Bản này sẽ thay thế phiên bản {{ overwrites }} mà người khác vừa đưa vào sử dụng.</UiAlert>
    <UiAlert v-if="impactError" tone="wait">Chưa so sánh được với bản đang dùng ({{ impactError }}). Vẫn đưa vào sử dụng được.</UiAlert>
    <UseSummary :graph="graph" :catalog="catalog" :first="first" :changes="impact?.cau ?? null" :try-all="tryAll" />
    <section v-if="warnings.length" aria-labelledby="use-warn" class="flex flex-col gap-1 text-body">
      <h4 id="use-warn" class="font-semibold text-amber">Cần lưu ý ({{ warnings.length }})</h4>
      <ul class="list-disc pl-5">
        <li v-for="(w, i) in warnings" :key="i">{{ w }}</li>
      </ul>
    </section>
    <UiDisclosure v-if="impact" summary="Chi tiết"><TacDong class="mt-3" :result="impact" :sentence="false" /></UiDisclosure>
    <div class="flex flex-col gap-1 text-small text-slate">
      <p v-if="running > 0">{{ `${running} ${t('hoSo')} đang mở vẫn theo bản cũ. ${T('hoSo')} mới theo bản này.` }}</p>
      <p v-if="stopped">{{ `${T('quyTrinh')} đang ngừng nhận ${t('hoSo')} mới. Sau khi đưa vào sử dụng sẽ nhận trở lại.` }}</p>
      <p v-if="renamed">{{ `Đổi tên: trang kiểm tra ${t('vanBan')} sẽ hiện tên mới; ${t('vanBan')} đã cấp giữ nguyên.` }}</p>
    </div>
  </component>
</template>
