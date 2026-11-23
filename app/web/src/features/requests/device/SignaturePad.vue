<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { onMounted, ref } from 'vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import { api } from '../../../core/api.js'
import FileImage from './FileImage.vue'

const props = defineProps({ id: String })
const value = defineModel({ type: String, default: '' })
const canvas = ref(null)
const drawn = ref(false)
const busy = ref(false)
const error = ref('')
let ctx = null
let last = null

function reset() {
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.value.width, canvas.value.height)
  ctx.strokeStyle = '#111'
  ctx.lineWidth = 3
  ctx.lineCap = ctx.lineJoin = 'round'
  drawn.value = false
}
onMounted(() => {
  ctx = canvas.value.getContext('2d')
  reset()
})
const at = (e) => {
  const r = canvas.value.getBoundingClientRect()
  return [((e.clientX - r.left) * canvas.value.width) / r.width, ((e.clientY - r.top) * canvas.value.height) / r.height]
}
function down(e) {
  canvas.value.setPointerCapture(e.pointerId)
  last = at(e)
  ctx.beginPath()
  ctx.arc(...last, 1.5, 0, 7)
  ctx.fill()
}
function move(e) {
  if (!last) return
  const p = at(e)
  ctx.beginPath()
  ctx.moveTo(...last)
  ctx.lineTo(...p)
  ctx.stroke()
  last = p
  drawn.value = true
}
const up = () => { last = null }

async function save() {
  error.value = ''
  if (!drawn.value) { error.value = 'Bạn chưa ký. Hãy ký vào khung rồi bấm Lưu.'; return }
  busy.value = true
  try {
    const blob = await new Promise((ok) => canvas.value.toBlob(ok, 'image/png'))
    const { key } = await api('/files', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/png', 'X-File-Name': 'ky-tay.png' } })
    value.value = key
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
function clear() {
  reset()
  value.value = ''
  error.value = ''
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <canvas v-show="!value" :id="props.id" ref="canvas" width="600" height="240" role="img" aria-label="Khung ký tay: dùng ngón tay hoặc bút để ký"
      class="h-40 w-full touch-none rounded-md border border-ash bg-canvas" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up"></canvas>
    <FileImage v-if="value" :file-key="value" alt="Chữ ký tay đã lưu" />
    <p v-else class="text-small text-fog">Đây là bằng chứng xác nhận bằng nét ký tay, không phải chữ ký số.</p>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <div class="flex flex-wrap gap-2">
      <UiButton v-if="!value" variant="primary" :disabled="busy" class="min-h-11" @click="save">{{ busy ? 'Đang lưu…' : 'Lưu chữ ký' }}</UiButton>
      <UiButton :disabled="busy" class="min-h-11" @click="clear">{{ value ? 'Ký lại' : 'Xóa nét ký' }}</UiButton>
    </div>
  </div>
</template>
