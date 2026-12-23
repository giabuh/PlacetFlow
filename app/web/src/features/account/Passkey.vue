<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Confirming with a fingerprint or a face (#/passkey): what it is for, whether this person has it, and the way to set it up (Keycloak's own
     page, then back here). -->
<script setup lang="ts">
import { ref, onMounted, type PropType } from 'vue'
import type { PasskeyStatusResponse } from '../../../../server/requests/types.ts'
import { api, kc } from '../../core/api.ts'
import { routeOf } from '../../core/router.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'

const props = defineProps({ callApi: { type: Function as PropType<(path: string) => Promise<unknown>>, default: api } })
const registered = ref<boolean | null>(null)
const error = ref(false)
async function check() {
  error.value = false
  try { registered.value = (await props.callApi('/me/passkey') as PasskeyStatusResponse).registered === true } catch { error.value = true }
}
onMounted(check)
const register = () => kc.login({ action: 'webauthn-register-passwordless', redirectUri: globalThis.location.href })
</script>

<template>
  <UiPanel class="max-w-2xl">
    <div class="flex flex-col gap-3">
      <UiAlert v-if="error" tone="error">Chưa kiểm tra được thiết bị nào đã đăng ký.<template #action><UiButton size="sm" @click="check">Thử lại</UiButton></template></UiAlert>
      <p v-else-if="registered === null" role="status" class="text-fog">Đang kiểm tra…</p>
      <p v-else><UiBadge :tone="registered ? 'good' : 'neutral'">{{ registered ? 'Đã sẵn sàng' : 'Chưa cài đặt' }}</UiBadge></p>
      <p>Một vài bước quan trọng cần chắc chắn là chính bạn. Khi đó, thay vì gõ mật khẩu, bạn chạm vân tay, nhìn vào máy hoặc nhập mã PIN của máy.</p>
      <p class="text-steel">{{ registered ? 'Bạn chỉ cần thêm khi dùng máy hoặc điện thoại khác.' : 'Nếu chưa gặp bước nào hỏi, bạn chưa cần cài đặt. Khi cần, PlacetFlow sẽ nhắc.' }} Vân tay và khuôn mặt không rời khỏi máy của bạn.</p>
    </div>
    <template v-if="!error && registered !== null" #footer>
      <UiButton v-if="registered" :href="routeOf('home')">Về trang chính</UiButton>
      <UiButton id="passkey-add" :variant="registered ? 'secondary' : 'primary'" @click="register">{{ registered ? 'Thêm thiết bị khác' : 'Cài đặt trên máy này' }}</UiButton>
    </template>
  </UiPanel>
</template>
