<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Tài khoản và mật khẩu": who the organization knows this person as, a new password, and the fingerprint or face that confirms a
     decision. Both happen on Keycloak's own pages (kc_action), which come back here. -->
<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import type { PasskeyStatusResponse } from '../../../../server/requests/types.ts'
import { takeAction } from '../../core/account-action.ts'
import { api, kc } from '../../core/api.ts'
import { personName, type PersonClaims } from '../../core/format.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'

const PASSWORD = 'UPDATE_PASSWORD'
const PASSKEY = 'webauthn-register-passwordless'
const me = kc.tokenParsed as (NonNullable<PersonClaims> & { email?: string }) | undefined
const facts = [['Họ tên', personName(me ?? {})], ['Tên đăng nhập', me?.preferred_username], ['Email', me?.email]].filter(([, value]) => value)
const consoleUrl = `${kc.authServerUrl ?? ''}/realms/${kc.realm}/account/`

const ended = takeAction(globalThis.location?.hash ?? '')
const result = computed(() => {
  if (!ended) return null
  const password = ended.action === PASSWORD
  if (ended.status === 'success') return { tone: 'good', text: password ? 'Đã đổi mật khẩu. Lần sau hãy đăng nhập bằng mật khẩu mới.' : 'Đã đăng ký. Khi một bước duyệt hỏi, hãy dùng vân tay hoặc khuôn mặt trên thiết bị này.' }
  if (ended.status === 'cancelled') return { tone: 'info', text: password ? 'Bạn đã dừng giữa chừng. Mật khẩu cũ vẫn dùng được.' : 'Bạn đã dừng giữa chừng. Thiết bị này chưa được đăng ký.' }
  return { tone: 'error', text: password ? 'Chưa đổi được mật khẩu. Mật khẩu cũ vẫn dùng được, hãy thử lại.' : 'Chưa đăng ký được thiết bị này, hãy thử lại.' }
})

const registered = ref<boolean | null>(null)
const error = ref(false)
async function check() {
  error.value = false
  try { registered.value = (await api<PasskeyStatusResponse>('/me/passkey')).registered === true } catch { error.value = true }
}
onMounted(check)
const start = (action: string) => kc.login({ action, redirectUri: globalThis.location.href })
</script>

<template>
  <div class="flex max-w-2xl flex-col gap-4">
    <UiAlert v-if="result" :tone="result.tone">{{ result.text }}</UiAlert>
    <UiPanel title="Thông tin của bạn">
      <dl class="grid gap-3 sm:grid-cols-3">
        <div v-for="[label, value] in facts" :key="label" class="min-w-0">
          <dt class="text-small text-fog">{{ label }}</dt>
          <dd class="font-medium wrap-anywhere">{{ value }}</dd>
        </div>
      </dl>
      <p class="mt-3 text-small text-fog">Chỉ người quản trị sửa được họ tên và email. Nếu thấy sai, hãy báo cho họ.</p>
    </UiPanel>
    <UiPanel title="Mật khẩu">
      <p class="mb-3">Trang đăng nhập sẽ mở ra để bạn đặt mật khẩu mới, rồi đưa bạn về lại đây. Có thể bạn phải nhập mật khẩu đang dùng trước. Mật khẩu mới cần ít nhất 8 ký tự.</p>
      <UiButton id="change-password" variant="primary" @click="start(PASSWORD)">Đổi mật khẩu</UiButton>
    </UiPanel>
    <UiPanel title="Xác nhận bằng vân tay hoặc khuôn mặt">
      <template v-if="registered !== null && !error" #actions>
        <UiBadge :tone="registered ? 'good' : 'neutral'">{{ registered ? 'Đã đăng ký' : 'Chưa đăng ký' }}</UiBadge>
      </template>
      <p class="mb-3">Một số bước duyệt quan trọng hỏi thêm vân tay, khuôn mặt hoặc mã PIN của thiết bị để chắc chắn là bạn. Bạn chỉ cần đăng ký khi có bước hỏi tới, trên thiết bị bạn dùng để duyệt.</p>
      <div v-if="error" class="flex flex-col items-start gap-3">
        <UiAlert tone="error">Chưa kiểm tra được bạn đã đăng ký hay chưa.</UiAlert>
        <UiButton @click="check">Thử lại</UiButton>
      </div>
      <p v-else-if="registered === null" class="text-fog">Đang kiểm tra…</p>
      <UiButton v-else id="register-passkey" @click="start(PASSKEY)">{{ registered ? 'Đăng ký thêm thiết bị' : 'Đăng ký thiết bị này' }}</UiButton>
    </UiPanel>
    <p class="text-small text-fog">
      Cần gỡ một thiết bị đã đăng ký, đăng xuất ở máy khác hoặc ngắt trợ lý AI đã kết nối?
      <a :href="consoleUrl" target="_blank" rel="noopener" class="text-blue underline">Mở trang quản lý đăng nhập (tiếng Anh, mở thẻ mới)</a>
    </p>
  </div>
</template>
