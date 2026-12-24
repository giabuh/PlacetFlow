<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { CanvasTryResponse, TryFrame, TryTrace } from '../../../../../server/canvas/types.ts'
import type { CanvasGraph } from '../model/types.ts'
import { PORT_LABEL, titleOf } from '../model/blocks.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import { input } from '../../../ui/classes.ts'

const props = defineProps<{
  graph: CanvasGraph
  answer: CanvasTryResponse & { trace: TryTrace }
  busy: boolean
  failure: string
}>()
const emit = defineEmits<{
  close: []
  replay: [index: number, mode: 'step' | 'continue', port?: string]
  send: [index: number]
}>()
const frames = computed(() => props.answer.trace.frames)
const index = ref(0)
const active = computed(() => frames.value[index.value])
const option = ref('')
const confirm = ref(false)
const find = (f: TryFrame) => props.graph.nodes.find(n => n.id === f.node)
function title(f: TryFrame) {
  const node = find(f)
  return node?.name?.trim() || (node ? titleOf(node.kind) : f.node)
}
function route(f: TryFrame) {
  const node = find(f)
  if (node?.kind === 'end') return 'Kết thúc'
  return f.options?.find(o => o.id === f.port)?.label || (node && f.port && PORT_LABEL(node)[f.port]) || f.why || 'Đi tiếp'
}
const showValue = (value: string | boolean | number) => typeof value === 'boolean' ? value ? 'Đúng' : 'Sai' : String(value) || 'Để trống'
watch(active, f => {
  confirm.value = false
  option.value = f.options?.find(o => o.id === f.port)?.id
    ?? f.options?.find(o => f.output.some(d => d.value === o.id))?.id ?? ''
}, { immediate: true })
const dataGroups = computed(() => {
  const f = active.value
  const output = f.output.map(row => ({
    label: row.label, value: find(f)?.kind.startsWith('approval') ? f.options?.find(o => o.id === row.value)?.label ?? row.value : row.value,
  }))
  if (f.port && f.port !== 'out' && !find(f)?.kind.startsWith('approval')) output.push({ label: 'Trường hợp đã chọn', value: route(f) })
  return [{ name: 'Bước này đọc', rows: f.input, none: 'Không cần dữ liệu nào.' }, { name: 'Bước này ghi thêm', rows: output, none: 'Không ghi thêm dữ liệu.' }]
})
const status = computed(() => props.answer.trace.paused ? 'Đã chạy riêng bước đã chọn'
  : props.answer.stoppedAt ? props.answer.stoppedAt.message : 'Đã đến bước “' + title(frames.value.at(-1)!) + '”')
</script>

<template>
  <UiDialog open wide info :busy="busy" title="Xem từng bước" close-label="Về bản nháp" @close="emit('close')">
    <p class="text-body text-steel" role="status">{{ status }} · Mô phỏng bằng dữ liệu mẫu</p>
    <UiAlert v-if="failure" tone="error" role="alert">{{ failure }}</UiAlert>
    <fieldset :disabled="busy" class="grid min-w-0 gap-5 border-t border-ash pt-4 md:grid-cols-3">
      <nav aria-label="Các bước đã chạy" class="hidden max-h-inspector min-w-0 overflow-auto md:block">
        <button v-for="(f, i) in frames" :id="'try-visit-' + i" :key="i" type="button" :aria-current="index === i ? 'step' : undefined"
          class="flex w-full cursor-pointer items-baseline gap-3 rounded-input px-3 py-2.5 text-left text-body hover:bg-paper"
          :class="index === i && 'bg-blue-tint font-semibold text-blue-deep'" @click="index = i">
          <span class="tabular-nums">{{ i + 1 }}</span>
          <span class="min-w-0 wrap-anywhere">{{ title(f) }}{{ f.visit > 1 ? ' · Lần ' + f.visit : '' }}
            <span class="block text-small font-normal text-steel">{{ route(f) }}</span>
          </span>
        </button>
      </nav>
      <UiField id="try-visit" class="md:hidden" label="Bước đã chạy">
        <select id="try-visit" :value="index" @change="index = Number(($event.target as HTMLSelectElement).value)" :class="input">
          <option v-for="(f, i) in frames" :key="i" :value="i">{{ i + 1 }}. {{ title(f) }}{{ f.visit > 1 ? ' · Lần ' + f.visit : '' }}</option>
        </select>
      </UiField>
      <section class="min-w-0 space-y-4 wrap-anywhere md:col-span-2">
        <div>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h4 class="text-title font-semibold">{{ title(active) }}</h4>
            <span class="text-small text-steel tabular-nums">Bước {{ index + 1 }} / {{ frames.length }}</span>
          </div>
          <p v-if="active.why && !active.options?.length" class="text-body text-steel">{{ active.why }}</p>
        </div>
        <div v-for="group in dataGroups" :key="group.name">
          <h5 class="mb-1 border-b border-ash pb-1 text-body font-semibold">{{ group.name }}</h5>
          <dl v-if="group.rows.length" class="divide-y divide-ash">
            <div v-for="(row, i) in group.rows" :key="i" class="grid grid-cols-2 gap-3 py-1.5 text-body">
              <dt class="text-steel">{{ row.label }}</dt>
              <dd class="font-medium">{{ showValue(row.value) }}</dd>
            </div>
          </dl>
          <p v-else class="text-body text-steel">{{ group.none }}</p>
        </div>
        <UiField v-if="active.options?.length" id="try-option" label="Kết quả khi chạy lại">
          <select id="try-option" :value="option" @change="option = ($event.target as HTMLSelectElement).value" :class="input">
            <option v-for="o in active.options" :key="o.id" :value="o.id">{{ o.label }}</option>
          </select>
        </UiField>
        <div class="flex flex-wrap gap-2">
          <UiButton id="try-step" @click="emit('replay', index, 'step', option || undefined)">Chạy riêng bước này</UiButton>
          <UiButton id="try-continue" @click="emit('replay', index, 'continue', option || undefined)">Chạy từ đây</UiButton>
        </div>
        <div v-if="find(active)?.kind === 'plugin'" class="space-y-2 border-t border-ash pt-3 text-body">
          <p v-if="!active.test" class="text-steel">Tiện ích dùng kết quả mẫu. Cần quyền và kết nối thử riêng để gửi.</p>
          <p v-else-if="active.test.status" role="status">{{ active.test.status === 'sent' ? 'Đã gửi đến ' + active.test.label : 'Kiểm tra lần gửi ở bên nhận trước khi thử lại.' }}</p>
          <UiButton v-else-if="!confirm" id="try-test" variant="quiet" @click="confirm = true">Kiểm tra kết nối thử</UiButton>
          <template v-else>
            <p class="font-semibold">Gửi dữ liệu mẫu đến {{ active.test.label }}?</p>
            <p v-for="(row, i) in active.test.inputs" :key="i">{{ row.label }} · {{ showValue(row.value) }}</p>
            <p class="text-steel">Thao tác này gửi một yêu cầu thật đến hệ thống thử.</p>
            <div class="flex flex-wrap gap-3">
              <UiButton @click="confirm = false">Hủy</UiButton>
              <UiButton id="try-send" @click="emit('send', index)">Xác nhận gửi thử</UiButton>
            </div>
          </template>
        </div>
      </section>
    </fieldset>
  </UiDialog>
</template>
