<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The position comes only from the device: there is deliberately no way to type it. -->
<script setup lang="ts">
// @ts-nocheck
import { ref } from 'vue'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import DeviceValue from './DeviceValue.vue'
import { locationError } from './capture.ts'

const props = defineProps({ id: String })
const value = defineModel({ type: String, default: '' })
const busy = ref(false)
const error = ref('')

function get() {
  error.value = ''
  if (!window.isSecureContext || !navigator.geolocation) { error.value = locationError({ insecure: true }); return }
  busy.value = true
  navigator.geolocation.getCurrentPosition(
    (p) => {
      value.value = JSON.stringify({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: new Date(p.timestamp).toISOString() })
      busy.value = false
    },
    (err) => { error.value = locationError(err); busy.value = false },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  )
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div><UiButton :id="props.id" :disabled="busy" class="min-h-11" @click="get">{{ busy ? 'Đang lấy vị trí…' : value ? 'Lấy lại vị trí' : 'Lấy vị trí hiện tại' }}</UiButton></div>
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <DeviceValue v-if="value" kind="location" :value="value" />
  </div>
</template>
