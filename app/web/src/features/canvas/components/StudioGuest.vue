<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { guestForm, shareOptions, accessModes, type GuestResult, type AccessMode, type GuestPage } from '../../../../../server/studio/enrollment/guest.ts'
import { T } from '../../../core/terms.ts'
import { api } from '../../../core/api.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiField from '../../../ui/UiField.vue'
import UiAlert from '../../../ui/UiAlert.vue'
import { input } from '../../../ui/classes.ts'

const GuestIntake = defineAsyncComponent(() => import('../../intake/GuestIntake.vue'))
const props = defineProps<{ id: string; active: number; revision: number }>()
const emit = defineEmits<{ busy: [boolean] }>()
const endpoint = '/admin/studio/' + props.id + '/guest'
const mode = ref<AccessMode>('public')
const minutes = ref<number | null>(null)
const password = ref('')
const recipient = ref('')
const secret = ref('')
const access = computed(() => shareOptions({ mode: mode.value, minutes: minutes.value, password: password.value, recipient: recipient.value.trim() }))
const expiry = computed(() => live.value?.expires ? new Date(live.value.expires) : null)
const now = ref(Date.now())
const clock = window.setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => window.clearInterval(clock))
const expired = computed(() => expiry.value && expiry.value.getTime() <= now.value)
const descriptions: Record<AccessMode,string> = {
  public: 'Bất kỳ ai có địa chỉ trang đều có thể gửi yêu cầu.',
  link: 'Ai có liên kết đầy đủ đều mở được. Hãy sao chép ngay sau khi tạo.',
  password: 'Khách cần có cả liên kết và mật khẩu. Gửi hai thông tin này qua hai kênh riêng.',
  otp: 'Mã chỉ hiện một lần. Bạn cần chuyển mã cho khách qua kênh riêng. Mỗi mã chỉ mở một lần và gửi được một yêu cầu.',
  customer: 'Chỉ người đăng nhập đúng tài khoản được chọn mới mở và gửi được biểu mẫu.',
}
function changeMode() {
  minutes.value = mode.value === 'public' ? null : mode.value === 'otp' ? 10 : 1440
  password.value = recipient.value = ''
}

const live = ref<GuestPage | null>()
const heading = ref('Đăng ký khóa học')
const courses = ref('')
const confirm = ref<'open' | 'close'>()
const error = ref('')
const status = ref('')
const link = computed(() => {
  const page = live.value
  if (!page || expired.value || page.used || (page.mode === 'link' && !secret.value)) return ''
  return location.origin + '/ghi-danh/' + page.id + (page.mode === 'link' ? '#key=' + secret.value : '')
})
const draft = computed(() => guestForm({ heading: heading.value, courses: courses.value.split('\n').map(row => row.trim()).filter(Boolean) }))
const changed = computed(() => !live.value || live.value.mode !== mode.value || mode.value !== 'public' || minutes.value !== null || !!live.value.expires || draft.value?.heading !== live.value.heading || JSON.stringify(draft.value.courses) !== JSON.stringify(live.value.courses))
async function update(action: 'open' | 'close' | 'load') {
  if (action === 'open' && (!draft.value || !access.value)) return
  error.value = status.value = ''
  emit('busy', true)
  try {
    const result = await api<GuestResult>(endpoint, action === 'load' ? {} : {
      method: 'POST', body: { access: action === 'open' ? access.value : undefined, previous: live.value?.id ?? null, page: action === 'open' ? draft.value : null, revision: props.revision, base: props.active },
    })
    if (result.active !== props.active) throw new Error('Phiên bản đã thay đổi. Mở lại ứng dụng trong Studio.')
    live.value = result.page
    secret.value = result.secret ?? ''
    password.value = ''
    if (result.page) {
      mode.value = result.page.mode ?? 'public'
      changeMode()
      recipient.value = result.page.recipient ?? ''
    }
    const saved = result.page ?? result.preset
    if (saved) {
      heading.value = saved.heading
      courses.value = saved.courses.join('\n')
    }
    if (action !== 'load') status.value = result.page ? 'Đã mở đăng ký. Bạn có thể chia sẻ liên kết bên dưới.' : 'Đã đóng đăng ký. Nhân viên vẫn xử lý được yêu cầu đã nhận.'
  } catch (e) {
    live.value = undefined
    error.value = (e as { status?: number }).status === 409 ? 'Trang đã thay đổi. Tải lại để kiểm tra liên kết đang dùng.' : (e as Error).message
  } finally { confirm.value = undefined; emit('busy', false) }
}
async function copy() {
  if (!link.value) return
  try { await navigator.clipboard.writeText(link.value); status.value = 'Đã sao chép liên kết.' }
  catch { status.value = 'Chọn và sao chép địa chỉ bên dưới.' }
}
onMounted(() => update('load'))
</script>
<template>
  <section class="space-y-4" aria-label="Đăng ký công khai">
    <UiAlert v-if="error" tone="error">{{ error }} <UiButton size="sm" @click="update('load')">Tải lại</UiButton></UiAlert>
    <template v-else-if="live !== undefined">
      <header class="space-y-1">
        <h3 class="text-title font-semibold">{{ expired ? 'Đã hết hạn' : live?.used ? 'Mã đã được sử dụng' : live ? 'Đang nhận đăng ký' : 'Chưa mở đăng ký' }}</h3>
        <p class="text-body">Khách gửi họ tên, điện thoại và khóa học. Nhóm ghi danh đối chiếu học viên và nhập học phí trong {{ T('hopViec') }}.</p>
        <p class="text-small text-steel">Trang dùng bản {{ active }}. Đưa bản khác vào sử dụng hoặc khôi phục bản cũ sẽ đóng liên kết này.</p>
      </header>
      <p v-if="status" class="text-body font-semibold text-blue-deep" role="status">{{ status }}</p>
      <div v-if="live" class="space-y-2">
        <p class="text-body font-semibold">{{ accessModes[live.mode ?? 'public'] }} · {{ expiry ? 'Hạn đến ' + expiry.toLocaleString('vi-VN') : 'Không thời hạn' }}</p>
        <p v-if="live.mode === 'otp' && secret && !expired && !live.used" class="text-body">Mã dùng một lần <strong class="text-title tabular-nums">{{ secret }}</strong>. Sao chép ngay trước khi rời trang.</p>
        <p v-else-if="!link || (live.mode === 'otp' && !secret)" class="text-small text-steel">Cập nhật trang để tạo quyền truy cập mới.</p>
        <a v-if="link" :href="link" id="studio-guest-link" class="block text-body text-blue-deep underline wrap-anywhere" target="_blank" rel="noopener noreferrer">{{ link }}</a>
        <div class="flex flex-wrap gap-2">
          <UiButton v-if="link" @click="copy">Sao chép liên kết</UiButton>
          <UiButton variant="quiet-danger" @click="confirm = 'close'">Đóng đăng ký</UiButton>
        </div>
      </div>
      <div v-if="!confirm" class="grid gap-4 border-t border-ash pt-4 sm:grid-cols-2">
        <UiField id="guest-heading" label="Tiêu đề trang cho khách" hint="Dùng tối đa 96 ký tự. Không nhập địa chỉ web hoặc số điện thoại.">
          <input id="guest-heading" @keydown.enter.prevent v-model="heading" maxlength="96" :class="input" />
        </UiField>
        <UiField id="guest-courses" label="Danh sách khóa học" hint="Mỗi dòng một khóa học, tối đa 10 khóa.">
          <textarea id="guest-courses" v-model="courses" rows="3" maxlength="1000" :class="input" class="h-auto!" />
        </UiField>
        <UiField id="guest-mode" label="Ai được đăng ký?" :hint="descriptions[mode]">
          <select id="guest-mode" v-model="mode" :class="input" @change="changeMode">
            <option v-for="(name,key) in accessModes" :key="key" :value="key">{{ name }}</option>
          </select>
        </UiField>
        <UiField id="guest-duration" label="Hiệu lực từ lúc xác nhận">
          <select id="guest-duration" v-model="minutes" :class="input">
            <option v-if="mode === 'public'" :value="null">Không thời hạn</option>
            <option :value="10">10 phút</option>
            <template v-if="mode !== 'otp'">
              <option :value="60">1 giờ</option><option :value="1440">1 ngày</option><option :value="10080">7 ngày</option>
            </template>
          </select>
        </UiField>
        <UiField v-if="mode === 'password'" id="guest-password" label="Mật khẩu mới" hint="Dùng từ 12 đến 128 ký tự.">
          <input id="guest-password" v-model="password" type="password" autocomplete="new-password" maxlength="128" :class="input" @keydown.enter.prevent />
        </UiField>
        <UiField v-if="mode === 'customer'" id="guest-recipient" label="Mã tài khoản khách" hint="Khách có thể sao chép mã trong mục đăng ký của họ.">
          <input id="guest-recipient" v-model="recipient" maxlength="36" :class="input" @keydown.enter.prevent />
        </UiField>
        <p v-if="courses.trim() && !draft" class="text-red-deep sm:col-span-2" role="alert">Kiểm tra tiêu đề và tên khóa học. Mỗi tên phải khác nhau và không quá 96 ký tự.</p>
        <div class="sm:col-span-2"><UiButton variant="primary" :disabled="!draft || !access || !changed" @click="confirm = 'open'">{{ live ? 'Cập nhật trang' : 'Mở đăng ký' }}</UiButton></div>
      </div>
      <div v-else class="grid gap-4 border-t border-ash pt-4" :class="confirm === 'open' && 'sm:grid-cols-2'">
        <div class="space-y-3">
          <template v-if="confirm === 'open'">
            <h4 class="font-semibold">Xem trước trang cho khách</h4>
            <p>{{ descriptions[mode] }} {{ live ? 'Liên kết cũ sẽ ngừng hoạt động.' : '' }}</p>
            <p class="text-body font-semibold">{{ accessModes[mode] }} · {{ minutes ? minutes / 1440 >= 1 ? minutes / 1440 + ' ngày' : minutes + ' phút' : 'Không thời hạn' }}</p>
            <p v-if="mode === 'customer'" class="wrap-anywhere">{{ recipient }}</p>
            <p class="text-small text-steel">Các ô trong bản xem trước chỉ để xem.</p>
          </template>
          <p v-else>Liên kết sẽ ngừng nhận yêu cầu ngay. Các yêu cầu đã gửi vẫn còn trong {{ T('hopViec') }}.</p>
          <div class="flex flex-wrap gap-2">
            <UiButton :variant="confirm === 'open' ? 'primary' : 'danger'" @click="update(confirm)">{{ confirm === 'open' ? mode === 'public' ? 'Xác nhận công khai' : 'Tạo liên kết' : 'Xác nhận đóng' }}</UiButton>
            <UiButton @click="confirm = undefined">Quay lại</UiButton>
          </div>
        </div>
        <GuestIntake v-if="confirm === 'open' && draft" :preview="draft" />
      </div>
    </template>
    <p v-else role="status">Đang kiểm tra liên kết…</p>
  </section>
</template>
