<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Tài khoản và mật khẩu": who the organization knows this person as, a new password, and the fingerprint or face that confirms a
     decision. Both happen on Keycloak's own pages (kc_action), which come back here. -->
<script setup lang="ts">
import { computed, ref, onMounted, type PropType } from 'vue'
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
  if (ended.status === 'success') return { tone: 'good', text: password ? 'Đã đổi mật khẩu. Lần sau hãy đăng nhập bằng mật khẩu mới.' : 'Đã cài đặt trên máy này. Khi một bước hỏi, hãy chạm vân tay hoặc nhìn vào máy.' }
  if (ended.status === 'cancelled') return { tone: 'info', text: password ? 'Bạn đã dừng giữa chừng. Mật khẩu cũ vẫn dùng được.' : 'Bạn đã dừng giữa chừng. Máy này chưa được cài đặt.' }
  return { tone: 'error', text: password ? 'Chưa đổi được mật khẩu. Mật khẩu cũ vẫn dùng được, hãy thử lại.' : 'Chưa cài đặt được trên máy này, hãy thử lại.' }
})

const props = defineProps({ callApi: { type: Function as PropType<(path: string) => Promise<unknown>>, default: api } })
const registered = ref<boolean | null>(null)
const error = ref(false)
async function check() {
  error.value = false
  try { registered.value = (await props.callApi('/me/passkey') as PasskeyStatusResponse).registered === true } catch { error.value = true }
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
        <UiBadge :tone="registered ? 'good' : 'neutral'">{{ registered ? 'Đã sẵn sàng' : 'Chưa cài đặt' }}</UiBadge>
      </template>
      <p>Một vài bước quan trọng cần chắc chắn là chính bạn. Khi đó, thay vì gõ mật khẩu, bạn chạm vân tay, nhìn vào máy hoặc nhập mã PIN của máy. Vân tay và khuôn mặt không rời khỏi máy của bạn.</p>
      <UiAlert v-if="error" tone="error" class="mt-3">Chưa kiểm tra được thiết bị nào đã đăng ký.<template #action><UiButton size="sm" @click="check">Thử lại</UiButton></template></UiAlert>
      <p v-else-if="registered === null" role="status" class="mt-3 text-fog">Đang kiểm tra…</p>
      <template v-else>
        <p class="mt-2 mb-3 text-steel">{{ registered ? 'Bạn chỉ cần thêm khi dùng máy hoặc điện thoại khác.' : 'Nếu chưa gặp bước nào hỏi, bạn chưa cần cài đặt. Khi cần, PlacetFlow sẽ nhắc.' }}</p>
        <UiButton id="passkey-add" @click="start(PASSKEY)">{{ registered ? 'Thêm thiết bị khác' : 'Cài đặt trên máy này' }}</UiButton>
      </template>
    </UiPanel>
    <p class="text-small text-fog">
      Cần gỡ một thiết bị đã đăng ký, đăng xuất ở máy khác hoặc ngắt trợ lý AI đã kết nối?
      <a :href="consoleUrl" target="_blank" rel="noopener" class="text-blue underline">Mở trang quản lý đăng nhập (tiếng Anh, mở thẻ mới)</a>
    </p>
  </div>
</template>
