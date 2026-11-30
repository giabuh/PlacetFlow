<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import { input } from '../../../ui/classes.ts'
import { canScanLive, cleanScan } from './capture.ts'

type BarcodeDetectorCtor = new () => { detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> }

const props = defineProps({ id: String })
const value = defineModel({ type: String, default: '' })
const live = canScanLive(window)
const scanning = ref(false)
const error = ref('')
const video = ref<HTMLVideoElement | null>(null)
let stream: MediaStream | null = null
let gone = false
let stopped = false

function stop() {
  stopped = true
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  scanning.value = false
}
async function start() {
  error.value = ''
  stopped = false
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
    if (gone) { s.getTracks().forEach((t) => t.stop()); return }
    stream = s
    scanning.value = true
    await new Promise((r) => setTimeout(r)) // wait for the <video> to render
    if (!stream) return // stopped before the video rendered
    video.value!.srcObject = stream
    await video.value!.play()
    const detector = new (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector()
    while (stream) {
      const [hit] = await detector.detect(video.value!).catch(() => [])
      if (hit?.rawValue) { value.value = cleanScan(hit.rawValue); stop(); return }
      await new Promise((r) => setTimeout(r, 250))
    }
  } catch (e) {
    if (stopped) return // the user pressed stop; a cancelled play() is not an error
    stop()
    error.value = (e as Error)?.name === 'NotAllowedError' ? 'Bạn chưa cho phép dùng camera. Hãy bật quyền camera rồi thử lại, hoặc nhập mã bằng tay.' : 'Không mở được camera. Bạn có thể nhập mã bằng tay.'
  }
}
onBeforeUnmount(() => { gone = true; stop() })
</script>

<template>
  <div class="flex flex-col gap-2">
    <input :id="props.id" v-model="value" type="text" maxlength="500" :class="input" aria-label="Nhập mã" placeholder="Nhập mã" />
    <p v-if="!live" class="text-small text-fog">Trình duyệt hoặc địa chỉ này chưa hỗ trợ quét bằng camera (cần HTTPS và trình duyệt có hỗ trợ), nên bạn nhập mã bằng tay.</p>
    <div v-else><UiButton v-if="!scanning" class="min-h-11" @click="start">Quét bằng camera</UiButton><UiButton v-else class="min-h-11" @click="stop">Dừng quét</UiButton></div>
    <video v-if="scanning" ref="video" playsinline muted class="max-h-64 w-full rounded-md border border-ash bg-ink"></video>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
  </div>
</template>
