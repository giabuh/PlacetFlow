<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The confirm screen of a deploy (§9.3). `inline` is for a test: it renders the body without UiDialog, because a teleport leaves
     no text in a server render. -->
<script setup>
import { t } from '../../../core/terms.js'
import UiAlert from '../../../ui/UiAlert.vue'
import UiDialog from '../../../ui/UiDialog.vue'

const props = defineProps({
  open: Boolean,
  running: { type: Number, default: 0 },
  renamed: Boolean,
  overwrites: { type: Number, default: null },
  error: { type: String, default: '' },
  warnings: { type: Array, default: () => [] },
  busy: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['close', 'confirm'])
const dialog = () => ({ open: props.open, title: `Triển khai ${t('quyTrinh')}`, confirmLabel: 'Triển khai', busy: props.busy, onClose: () => emit('close'), onConfirm: () => emit('confirm') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <div class="flex flex-col gap-2 text-body">
      <p v-if="running > 0">{{ `${running} ${t('hoSo')} đang chạy giữ ${t('quyTrinh')} cũ.` }}</p>
      <p v-if="renamed">{{ `Đổi tên: trang kiểm tra ${t('vanBan')} sẽ hiện tên mới; ${t('vanBan')} đã cấp giữ nguyên.` }}</p>
      <p v-if="overwrites !== null">Bản này sẽ thay thế phiên bản {{ overwrites }} mà người khác vừa triển khai.</p>
      <template v-if="warnings.length">
        <p>Còn {{ warnings.length }} cảnh báo:</p>
        <ul class="list-disc pl-5">
          <li v-for="(w, i) in warnings" :key="i">{{ w }}</li>
        </ul>
      </template>
      <p>Hệ thống kiểm tra lần cuối rồi triển khai.</p>
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    </div>
  </component>
</template>
