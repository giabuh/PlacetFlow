<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A process has just been put into use: who can send it now, and the three things people do next. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { sendersOf } from '../../../../../server/canvas/sentences.ts'
import { routeOf } from '../../../core/router.ts'
import { t, T, words } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import { input } from '../../../ui/classes.ts'
import type { CanvasCatalog, CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  processKey: { type: String, required: true },
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  later: Boolean, // it was in use before
  inline: Boolean, // for a test
})
const emit = defineEmits(['close', 'send'])
const name = computed(() => props.graph.process.name)
const senders = computed(() => sendersOf(props.graph, { roles: props.catalog.roles ?? null, sources: {}, words }))
const mine = computed(() => !props.graph.process.starters || props.graph.process.starters.some((g) => props.userRoles.includes(g)))
const link = computed(() => location.origin + location.pathname + routeOf('start', { key: props.processKey }))
const copied = ref<boolean | null>(null)
// A blocked clipboard: the address stays on screen to select by hand.
async function copy() { try { await navigator.clipboard.writeText(link.value); copied.value = true } catch { copied.value = false } }
// Somebody who may not send has only "Xong".
const dialog = () => ({ open: true, info: !mine.value, title: 'Đã đưa vào sử dụng', closeLabel: 'Xong', cancelLabel: 'Xong', confirmLabel: 'Gửi thử một đơn', onClose: () => emit('close'), onConfirm: () => emit('send') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <p class="text-body wrap-anywhere">{{ `${senders} gửi được “${name}” từ bây giờ.` }}<template v-if="later"> {{ `${T('hoSo')} đang mở vẫn theo bản cũ.` }}</template></p>
    <div class="flex flex-wrap gap-2">
      <UiButton v-if="graph.process.workspace" id="in-use-app" :href="routeOf('app', { key: processKey })">Mở ứng dụng</UiButton>
      <UiButton id="in-use-copy" icon="copy" @click="copy">Sao chép liên kết</UiButton>
    </div>
    <p class="text-small text-steel">{{ mine ? `Đơn gửi thử là ${t('hoSo')} thật: người xử lý sẽ nhận được việc.` : 'Bạn không thuộc nhóm được gửi, nên hãy chuyển liên kết cho người trong nhóm đó để gửi thử.' }}</p>
    <p v-if="copied" class="text-small text-green" role="status">Đã sao chép liên kết.</p>
    <label v-else-if="copied === false" class="flex flex-col gap-1 text-small" role="status">Trình duyệt không cho sao chép. Hãy chọn và chép địa chỉ này:<input :value="link" readonly :class="input" /></label>
  </component>
</template>
