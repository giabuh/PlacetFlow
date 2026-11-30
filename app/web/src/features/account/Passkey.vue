<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Passkey của tôi": whether this person has a passkey, and the way to register one (Keycloak's own page, then back here). -->
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import type { PasskeyStatusResponse } from '../../../../server/requests/types.ts'
import { api, kc } from '../../core/api.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'

const registered = ref<boolean | null>(null)
const error = ref('')
async function check() {
  error.value = ''
  try { registered.value = (await api<PasskeyStatusResponse>('/me/passkey')).registered === true } catch { error.value = 'Chưa kiểm tra được passkey, thử lại sau.' }
}
onMounted(check)
const register = () => kc.login({ action: 'webauthn-register-passwordless', redirectUri: globalThis.location.href })
</script>

<template>
  <UiPanel title="Passkey của tôi">
    <div class="flex flex-col gap-3">
      <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
      <p v-else-if="registered === null" class="text-fog">Đang kiểm tra…</p>
      <p v-else class="flex items-center gap-2">
        Tài khoản của bạn: <UiBadge :tone="registered ? 'good' : 'wait'">{{ registered ? 'Đã đăng ký passkey' : 'Chưa đăng ký passkey' }}</UiBadge>
      </p>
      <p class="text-small text-fog">Vân tay và khuôn mặt không rời khỏi thiết bị; hệ thống chỉ nhận xác nhận đã ký.</p>
    </div>
    <template #footer><UiButton v-if="error" @click="check">Thử lại</UiButton>
      <UiButton v-else variant="primary" :disabled="registered === null" @click="register">{{ registered ? 'Đăng ký thêm passkey' : 'Đăng ký passkey' }}</UiButton></template>
  </UiPanel>
</template>
