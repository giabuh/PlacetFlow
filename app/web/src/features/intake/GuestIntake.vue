<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import type { GuestForm } from '../../../../server/studio/enrollment/guest.ts'
import { guestForm, guestInput, validGuestName } from '../../../../server/studio/enrollment/guest.ts'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import { BAO, CHON, LOI, NEN, NHAN, NUT, O, PHU, TIEU_DE, TRANG } from '../dich-vu/lop.ts'
import OrgLine from './OrgLine.vue'

const props = defineProps<{ send?: (body?: unknown) => Promise<unknown>; preview?: GuestForm; org?: PublicOrgResponse | null }>()
const form = ref<GuestForm>()
const course = ref('')
const name = ref('')
const phone = ref('')
const state = ref<'loading' | 'ready' | 'sending' | 'done' | 'closed' | 'failed'>('loading')
const error = ref('')
const wrong = ref<{ course?: string; name?: string; phone?: string }>({})
const called = ref('') // the number that was sent, for the sender to check
const title = ref<HTMLElement>()
const request = props.preview ? '' : crypto.randomUUID()
async function focusTitle() {
  await nextTick()
  title.value?.focus?.()
}
async function load() {
  if (props.preview) {
    form.value = props.preview
    if (props.preview.courses.length === 1) course.value = props.preview.courses[0]
    state.value = 'ready'
    return
  }
  if (!props.send) { state.value = 'failed'; return }
  state.value = 'loading'
  try {
    const result = guestForm(await props.send())
    if (!result) throw new Error()
    form.value = result
    document.title = result.heading
    if (result.courses.length === 1) course.value = result.courses[0]
    state.value = 'ready'
  } catch (e) {
    state.value = (e as { status?: number }).status === 404 ? 'closed' : 'failed'
    await focusTitle()
  }
}
onMounted(load)
function resetError(event: Event) {
  error.value = ''
  delete wrong.value[(event.target as HTMLElement).id === 'guest-name' ? 'name' : (event.target as HTMLElement).id === 'guest-phone' ? 'phone' : 'course']
}
async function submit() {
  if (!props.send || props.preview || state.value !== 'ready') return
  error.value = ''
  const body = guestInput({ name: name.value, phone: phone.value, course: course.value, request })
  if (!body) {
    // Every field that is wrong says so at once; the first one gets the keyboard.
    wrong.value = {
      ...(!course.value && { course: 'Chọn khóa học bạn muốn đăng ký.' }),
      ...(!validGuestName(name.value) && { name: String(name.value).trim() ? 'Họ tên chỉ gồm chữ, tối đa 120 ký tự.' : 'Nhập họ và tên.' }),
      ...(!/^\+?[0-9]{8,15}$/.test(phone.value.replace(/[ .-]/g, '')) && { phone: phone.value.trim() ? 'Số điện thoại cần có từ 8 đến 15 chữ số.' : 'Nhập số điện thoại.' }),
    }
    await nextTick()
    document.getElementById('guest-' + Object.keys(wrong.value)[0])?.focus()
    return
  }
  wrong.value = {}
  state.value = 'sending'
  try {
    const result = await props.send(body) as { received?: boolean }
    if (result?.received !== true) throw new Error()
    called.value = phone.value.trim()
    state.value = 'done'
    name.value = phone.value = ''
    await focusTitle()
  } catch (e) {
    const status = (e as { status?: number }).status
    if (status === 404 || status === 403) { state.value = 'closed'; await focusTitle(); return }
    state.value = 'ready'
    error.value = status === 429 ? 'Đang có nhiều yêu cầu. Vui lòng thử lại sau.' : 'Chưa xác nhận được yêu cầu. Kiểm tra kết nối rồi gửi lại.'
  }
}
</script>

<template>
  <div :class="preview ? 'rounded-card border border-ash bg-canvas font-sans text-cd-body text-ink' : NEN">
    <component :is="preview ? 'section' : 'main'" :class="TRANG" class="wrap-anywhere">
      <OrgLine v-if="org" :org="org" />
      <p v-if="state === 'loading'" role="status">Đang tải biểu mẫu…</p>
      <template v-else-if="state === 'closed' || state === 'failed'">
        <h1 ref="title" tabindex="-1" :class="TIEU_DE">{{ state === 'closed' ? 'Đã đóng đăng ký' : 'Chưa tải được biểu mẫu' }}</h1>
        <p v-if="state === 'closed'">Liên kết này không còn nhận yêu cầu. {{ org?.phone ? `Hãy gọi ${org.phone} để được hướng dẫn.` : 'Hãy liên hệ nơi gửi để xin liên kết mới.' }}</p>
        <button v-else :class="NUT" @click="load">Thử lại</button>
      </template>
      <template v-else-if="state === 'done'">
        <h1 ref="title" tabindex="-1" :class="TIEU_DE">Đã nhận yêu cầu</h1>
        <p>Khóa học <strong>{{ course }}</strong></p>
        <p>Nhân viên sẽ gọi số <strong class="whitespace-nowrap">{{ called }}</strong> để xác nhận trước khi ghi danh. Bạn có thể đóng trang này.</p>
        <p v-if="org?.phone" :class="PHU">Nếu số này sai, hãy gọi <span class="whitespace-nowrap">{{ org.phone }}</span>.</p>
      </template>
      <template v-else-if="form">
        <header class="space-y-2">
          <component :is="preview ? 'h4' : 'h1'" :class="TIEU_DE">{{ form.heading }}</component>
          <p :class="PHU">Nhân viên sẽ gọi cho bạn để xác nhận khóa học và học phí trước khi ghi danh.</p>
        </header>
        <component :is="preview ? 'div' : 'form'" novalidate @submit.prevent="submit" @input="resetError">
          <fieldset class="flex min-w-0 flex-col gap-5" :disabled="!!preview || state === 'sending'">
            <p v-if="form.courses.length === 1" :class="NHAN">Khóa học <strong class="block">{{ course }}</strong></p>
            <fieldset v-else-if="form.courses.length <= 4" class="flex min-w-0 flex-col gap-2" :aria-describedby="wrong.course && 'guest-course-error'">
              <legend :class="NHAN" class="mb-2">Chọn một khóa học</legend>
              <label v-for="(item, index) in form.courses" :key="item" :class="CHON">
                <input :id="index === 0 ? 'guest-course' : undefined" v-model="course" class="size-5 shrink-0" type="radio" name="course" :value="item" required />
                <span>{{ item }}</span>
              </label>
              <p v-if="wrong.course" id="guest-course-error" :class="LOI">{{ wrong.course }}</p>
            </fieldset>
            <div v-else class="flex flex-col gap-2">
              <label for="guest-course" :class="NHAN">Khóa học</label>
              <select id="guest-course" v-model="course" required :class="O" :aria-invalid="!!wrong.course" :aria-describedby="wrong.course && 'guest-course-error'">
                <option value="">Chọn khóa học</option>
                <option v-for="item in form.courses" :key="item">{{ item }}</option>
              </select>
              <p v-if="wrong.course" id="guest-course-error" :class="LOI">{{ wrong.course }}</p>
            </div>
            <div class="flex flex-col gap-2">
              <label for="guest-name" :class="NHAN">Họ và tên</label>
              <input id="guest-name" v-model="name" autocomplete="name" maxlength="120" :class="O" required :aria-invalid="!!wrong.name" :aria-describedby="wrong.name && 'guest-name-error'" />
              <p v-if="wrong.name" id="guest-name-error" :class="LOI">{{ wrong.name }}</p>
            </div>
            <div class="flex flex-col gap-2">
              <label for="guest-phone" :class="NHAN">Số điện thoại</label>
              <input id="guest-phone" v-model="phone" type="tel" autocomplete="tel" maxlength="24" :class="O" required :aria-invalid="!!wrong.phone" :aria-describedby="wrong.phone && 'guest-phone-error'" />
              <p v-if="wrong.phone" id="guest-phone-error" :class="LOI">{{ wrong.phone }}</p>
            </div>
            <p v-if="error" id="guest-error" :class="BAO" role="alert">{{ error }}</p>
            <button :class="NUT" type="submit" :aria-busy="state === 'sending'">{{ state === 'sending' ? 'Đang gửi…' : 'Gửi yêu cầu' }}</button>
          </fieldset>
        </component>
      </template>
    </component>
  </div>
</template>
