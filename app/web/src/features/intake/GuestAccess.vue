<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { guestForm, type GuestForm, type AccessMode } from '../../../../server/studio/enrollment/guest.ts'
import { LOI, NEN, NHAN, NUT, O, PHU, TIEU_DE, TRANG } from '../dich-vu/lop.ts'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import { publicOrg } from '../front/org.ts'
import GuestIntake from './GuestIntake.vue'
import OrgLine from './OrgLine.vue'

const props = defineProps<{ transport: (body?: unknown, session?: string, account?: boolean) => Promise<unknown> }>()
const form = ref<GuestForm>()
const mode = ref<AccessMode>()
const error = ref('')
const closed = ref(false)
const pending = ref(false)
const field = ref<HTMLInputElement>()
const secret = ref('')
let session: string | undefined
const fromLink = new URLSearchParams(location.hash.slice(1)).get('key')
if (fromLink) history.replaceState(null, '', location.pathname + location.search)
async function send(body?: unknown) {
  if (!body) return form.value
  return props.transport(body,session,mode.value === 'customer')
}
async function open() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    if (!mode.value) {
      const result = await props.transport() as { mode?: AccessMode }
      if (result.mode) {
        mode.value = result.mode
        if (result.mode !== 'link') return
      } else {
        const released = guestForm(result)
        if (!released) throw new Error()
        form.value = released
        return
      }
    }
    if (mode.value === 'customer') {
      const released = guestForm(await props.transport(undefined,undefined,true))
      if (!released) throw new Error()
      form.value = released
    } else {
      if (mode.value === 'link' && !fromLink) { closed.value = true; return }
      const result = await props.transport({ secret: fromLink && mode.value === 'link' ? fromLink : secret.value }) as { form: GuestForm; session: string }
      const released = guestForm(result.form)
      if (!released || !result.session) throw new Error()
      session = result.session
      form.value = released
    }
  } catch (e) {
    const status = (e as { status?: number }).status
    if (status === 404 || (status === 403 && mode.value === 'link')) closed.value = true
    else if (status === 429) error.value = 'Đã thử nhiều lần. Hãy đợi 5 phút rồi thử lại.'
    else if (status === 403) error.value = mode.value === 'customer' ? 'Tài khoản này chưa được cấp quyền. Hãy liên hệ nơi gửi liên kết.' :
      mode.value === 'otp' ? 'Mã chưa đúng. Hãy kiểm tra lại 8 chữ số.' : 'Mật khẩu chưa đúng. Hãy nhập lại.'
    else error.value = 'Chưa tải được biểu mẫu. Hãy thử lại.'
  } finally {
    pending.value = false
    secret.value = ''
    await nextTick()
    field.value?.focus()
  }
}
// undefined: still asked, and the form waits for it so that nothing moves under a finger. null: no answer, the form works without a name.
const org = ref<PublicOrgResponse | null>()
onMounted(async () => {
  void open()
  org.value = await publicOrg()
})
</script>

<template>
  <GuestIntake v-if="form && org !== undefined" :send="send" :org="org" />
  <div v-else :class="NEN">
    <main :class="TRANG" class="wrap-anywhere">
      <OrgLine v-if="org" :org="org" />
      <template v-if="closed">
        <h1 :class="TIEU_DE">Đã đóng đăng ký</h1>
        <p>Liên kết không còn hiệu lực hoặc thiếu mã truy cập. {{ org?.phone ? `Hãy gọi ${org.phone} để được hướng dẫn.` : 'Hãy liên hệ nơi gửi để xin liên kết mới.' }}</p>
      </template>
      <template v-else-if="mode === 'customer'">
        <h1 :class="TIEU_DE">Đăng nhập để đăng ký</h1>
        <p>Dùng tài khoản đã được cấp quyền mở biểu mẫu này.</p>
        <p v-if="error" role="alert" :class="LOI">{{ error }}</p>
        <button :class="NUT" :disabled="pending" @click="open">Đăng nhập</button>
      </template>
      <form v-else-if="mode === 'password' || mode === 'otp'" class="flex flex-col gap-5" @submit.prevent="open">
        <h1 :class="TIEU_DE">Mở biểu mẫu đăng ký</h1>
        <p :class="PHU">{{ mode === 'otp' ? 'Nhập mã 8 chữ số do nơi tiếp nhận cung cấp. Mã chỉ mở được một lần. Hãy gửi trước khi mã hết hạn.' : 'Nhập mật khẩu do nơi tiếp nhận cung cấp.' }}</p>
        <label :class="NHAN">{{ mode === 'otp' ? 'Mã dùng một lần' : 'Mật khẩu' }}
          <input ref="field" v-model="secret" class="mt-2 font-normal" :class="O" required :disabled="pending"
            :type="mode === 'otp' ? 'text' : 'password'" :maxlength="mode === 'otp' ? 8 : 128"
            :inputmode="mode === 'otp' ? 'numeric' : 'text'" :autocomplete="mode === 'otp' ? 'one-time-code' : 'current-password'"
            :aria-describedby="error ? 'access-error' : undefined" />
        </label>
        <p v-if="error" id="access-error" role="alert" :class="LOI">{{ error }}</p>
        <button :class="NUT" :disabled="pending">{{ pending ? 'Đang kiểm tra…' : 'Mở biểu mẫu' }}</button>
      </form>
      <template v-else-if="error">
        <p role="alert" :class="LOI">{{ error }}</p>
        <button :class="NUT" @click="open">Thử lại</button>
      </template>
      <p v-else role="status">Đang tải biểu mẫu…</p>
    </main>
  </div>
</template>
