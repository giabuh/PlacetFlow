<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { UploadFileResponse } from '../../../../../server/requests/types.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import { api } from '../../../core/api.ts'
import FileImage from './FileImage.vue'

const props = defineProps({ id: String, task: { type: String, default: '' } })
const value = defineModel({ type: String, default: '' })
const canvas = ref<HTMLCanvasElement | null>(null)
const drawn = ref(false)
const busy = ref(false)
const error = ref('')
let ctx: CanvasRenderingContext2D | null = null
let last: [number, number] | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let strokes = 0

// The stored PNG is evidence: paper and ink stay the same whatever theme the signer uses.
const PAPER = 'white'
const INK = 'black'
function reset() {
  ctx!.fillStyle = PAPER
  ctx!.fillRect(0, 0, canvas.value!.width, canvas.value!.height)
  ctx!.strokeStyle = INK
  ctx!.lineWidth = 3
  ctx!.lineCap = ctx!.lineJoin = 'round'
  drawn.value = false
}
onBeforeUnmount(() => clearTimeout(timer!))
onMounted(() => {
  ctx = canvas.value!.getContext('2d')
  reset()
})
const at = (e: PointerEvent): [number, number] => {
  const r = canvas.value!.getBoundingClientRect()
  return [((e.clientX - r.left) * canvas.value!.width) / r.width, ((e.clientY - r.top) * canvas.value!.height) / r.height]
}
function down(e: PointerEvent) {
  canvas.value!.setPointerCapture(e.pointerId)
  last = at(e)
  ctx!.beginPath()
  ctx!.fillStyle = INK
  ctx!.arc(...last, 1.5, 0, 7)
  ctx!.fill()
  drawn.value = true
}
function move(e: PointerEvent) {
  if (!last) return
  const p = at(e)
  ctx!.beginPath()
  ctx!.moveTo(...last)
  ctx!.lineTo(...p)
  ctx!.stroke()
  last = p
  drawn.value = true
}
const up = () => {
  if (!last) return
  last = null
  strokes++
  clearTimeout(timer!)
  timer = setTimeout(save, 600) // upload when the stroke settles, so the value is always current
}

async function save() {
  if (!drawn.value || busy.value) return
  error.value = ''
  busy.value = true
  const seen = strokes
  try {
    const blob = await new Promise<Blob | null>((ok) => canvas.value!.toBlob(ok, 'image/png'))
    const { key } = await api<UploadFileResponse>('/files', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/png', 'X-File-Name': 'ky-tay.png' } })
    value.value = key
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
  if (strokes !== seen && !error.value) save() // drawn during the upload: send the newer picture
}
function clear() {
  strokes++
  clearTimeout(timer!)
  reset()
  value.value = ''
  error.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- The line to sign on lies over the paper, so it is not part of the picture that is kept. -->
    <div v-show="!value" class="relative max-w-sheet">
      <canvas :id="props.id" ref="canvas" width="600" height="240" aria-label="Khung ký tay: dùng ngón tay hoặc bút để ký"
        class="block aspect-5/2 w-full touch-none rounded-md border border-field bg-canvas" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up"></canvas>
      <div class="pointer-events-none absolute inset-x-6 bottom-6 border-t border-dashed border-field pt-1 text-center text-small text-fog" aria-hidden="true"><span :class="drawn && 'invisible'">Ký vào đây</span></div>
    </div>
    <FileImage v-if="value" :file-key="value" :task="task" alt="Chữ ký tay đã lưu" />
    <p v-if="busy" class="text-small text-fog" role="status">Đang lưu chữ ký…</p>
    <p v-else-if="!value" class="text-small text-fog">Đây là bằng chứng xác nhận bằng nét ký tay, không phải chữ ký số.</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <div class="flex flex-wrap gap-2">
      <UiButton v-if="error && drawn && !value" :disabled="busy" class="min-h-11" @click="save">Lưu lại chữ ký</UiButton>
      <UiButton :disabled="busy" class="min-h-11" @click="clear">{{ value ? 'Ký lại' : 'Xóa nét ký' }}</UiButton>
    </div>
  </div>
</template>
