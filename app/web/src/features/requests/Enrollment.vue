<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../../core/api.ts'
import { RELOAD, REFRESH, ROUTE, NAVIGATE } from '../../core/run.ts'
import type { Interest } from '../../../../server/studio/enrollment/guest.ts'
import type { ApiError } from '../../core/api-error.ts'
import { routeOf } from '../../core/router.ts'
import { toast } from '../../ui/toast.ts'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { input } from '../../ui/classes.ts'

type Available = { id: string; name: string; revision: number; labels?: Record<'title' | 'phone' | 'fee', string> }
type Student = { id: string; name: string }
const apps = ref<Available[]>([])
const emit = defineEmits<{ available: [number] }>()
watch(apps, list => emit('available',list.length))
const selected = ref<Available>()
const name = ref('')
const phone = ref('')
const fee = ref('')
const choice = ref('')
const matches = ref<Student[] | null>(null)
const pending = ref(false)
const error = ref('')
const refresh = inject(REFRESH)!
const reload = inject(RELOAD)!
const route = inject(ROUTE)!
const navigate = inject(NAVIGATE)!
const notice = ref('')
const attempt = ref(0)
const ready = computed(() => !pending.value && phone.value.trim() !== '' &&
  (!matches.value || (!!choice.value && !!name.value.trim() && !!fee.value.trim())))
const action = computed(() => matches.value
  ? (pending.value ? 'Đang ghi danh…' : 'Ghi danh')
  : (pending.value ? 'Đang tìm…' : 'Tìm học viên'))
const studentOptions = ref<HTMLFieldSetElement>()
const newName = ref<HTMLInputElement>()
const interests = ref<Interest[]>([])
const incoming = ref<Interest>()
const dismissing = ref(false)
let request = ''
onBeforeUnmount(reset)
function reset() {
  interests.value = []
  incoming.value = undefined
  dismissing.value = false
  selected.value = undefined
  request = ''
  pending.value = false
  name.value = phone.value = fee.value = choice.value = error.value = ''
  matches.value = null
}
function begin(row: Available) {
  navigate(route.value.name, {}, { ...route.value.query, ghiDanh: row.id })
}
function close() {
  reset()
  notice.value = ''
  location.replace(routeOf(route.value.name, {}, { ...route.value.query, ghiDanh: undefined }))
}
watch([() => route.value.query.ghiDanh, reload, attempt], async ([id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  const previous = selected.value
  if (previous?.id !== id) reset()
  notice.value = ''
  try {
    const result = await api<Available[]>('/studio')
    if (!current) return
    apps.value = Array.isArray(result) ? result : []
    if (!id) return
    const row = apps.value.find(item => item.id === id)
    if (!row) {
      reset()
      notice.value = 'Biểu mẫu không còn được chia sẻ với bạn hoặc đã ngừng nhận ghi danh.'
      return
    }
    if (previous?.id === id && previous.revision === row.revision && selected.value === previous) {
      if (!pending.value && !incoming.value) await loadInterests()
      return
    }
    reset()
    selected.value = row
    request = crypto.randomUUID()
    await loadInterests()
    if (current && previous?.id === id) error.value = 'Biểu mẫu đã thay đổi. Hãy tìm lại học viên theo số điện thoại.'
  } catch {
    if (!current) return
    apps.value = []
    reset()
    if (id) notice.value = 'Chưa tải được biểu mẫu ghi danh. Hãy thử lại.'
  }
}, { immediate: true })
async function loadInterests() {
  const row = selected.value
  if (!row || pending.value) return
  const token = request
  pending.value = true
  error.value = ''
  try {
    const result = await api<Interest[]>('/studio/' + row.id + '/interests', { method: 'POST', body: { revision: row.revision } })
    if (token === request) interests.value = result
  } catch (e) {
    if (token === request) failure(e)
  } finally {
    if (token === request) pending.value = false
  }
}
function choose(item?: Interest) {
  if (pending.value) return
  incoming.value = item
  dismissing.value = false
  matches.value = null
  phone.value = item?.phone ?? ''
  pick('')
  error.value = ''
  if (item) void submit()
  else void loadInterests()
}
async function dismiss() {
  const row = selected.value
  if (!row || !incoming.value || pending.value) return
  const token = request
  pending.value = true
  try {
    await api('/studio/' + row.id + '/dismiss', { method: 'POST', body: { revision: row.revision, interest: incoming.value.id } })
    if (token !== request) return
    pending.value = false
    choose()
    toast({ title: 'Đã bỏ qua yêu cầu' })
  } catch (e) {
    if (token === request) { pending.value = false; failure(e) }
  }
}
function pick(id: string) {
  fee.value = ''
  choice.value = id
  name.value = (id === 'new' ? incoming.value?.name : matches.value?.find((s) => s.id === id)?.name) ?? ''
}
function failure(e: unknown) {
  const failure = e as ApiError
  if (failure.status === 404 || failure.status === 403 || failure.status === 401) {
    reset()
    apps.value = []
    notice.value = 'Bạn không còn quyền ghi danh bằng biểu mẫu này.'
  } else if (failure.body?.code === 'intake-changed') {
    reset()
    notice.value = 'Biểu mẫu đã thay đổi. Tải lại để tìm học viên trên bản mới.'
  } else error.value = failure.message
}
async function submit() {
  if (!selected.value || !ready.value || dismissing.value) return
  error.value = ''
  pending.value = true
  const submission = request
  const url = '/studio/' + selected.value.id
  const common = { revision: selected.value.revision, phone: phone.value }
  try {
    if (!matches.value) {
      const rows = await api<Student[]>(url + '/students', { method: 'POST', body: common })
      if (submission !== request) return
      matches.value = rows
      if (!matches.value.length) pick('new')
      return
    }
    if (!choice.value || !name.value.trim() || !/^\d+$/.test(fee.value)) throw new Error('Chọn học viên và nhập học phí bằng số nguyên.')
    await api(url + '/enroll', { method: 'POST', body: {
      ...common, interest: incoming.value?.id, name: name.value.trim(), fee: Number(fee.value), request,
      student: choice.value === 'new' ? null : choice.value, create: choice.value === 'new' && !!matches.value.length,
    } })
    if (submission !== request) return
    toast({ title: 'Đã ghi danh ' + name.value })
    close()
    await refresh()
  } catch (e) {
    if (submission !== request) return
    failure(e)
  } finally {
    if (submission === request) {
      pending.value = false
      await nextTick()
      if (submission === request && matches.value && !error.value) {
        if (matches.value.length) studentOptions.value?.querySelector('input')?.focus()
        else newName.value?.focus()
      }
    }
  }
}
</script>

<template>
  <UiAlert v-if="notice" tone="error" role="alert">
    {{ notice }}
    <UiButton size="sm" @click="attempt++">Tải lại biểu mẫu</UiButton>
    <UiButton size="sm" variant="quiet" @click="close">Đóng</UiButton>
  </UiAlert>
  <div v-if="apps.length && !notice" class="flex flex-wrap gap-2">
    <h3 class="w-full font-display text-title font-bold">{{ route.name === 'catalog' ? 'Ghi danh đang mở' : 'Tiếp nhận học viên' }}</h3>
    <UiButton v-for="row in apps" :key="row.id" :variant="route.name === 'catalog' ? 'primary' : 'secondary'" wrap @click="begin(row)">{{ row.name }}<template v-if="apps.some((a) => a.name === row.name && a.id !== row.id)"> · {{ row.id.slice(0, 8) }}</template></UiButton>
  </div>
  <UiDialog :open="!!selected" :title="selected?.name ?? ''" :busy="pending" :confirm-label="action"
    :description="!matches && !incoming ? 'Tìm theo số điện thoại, sau đó chọn hoặc thêm học viên và nhập học phí.' : undefined"
    :confirm-disabled="!ready || dismissing" @close="close" @confirm="submit">
    <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
    <section v-if="incoming" class="space-y-2 border-b border-ash pb-3">
      <h4 class="font-semibold wrap-anywhere">{{ incoming.name }} · {{ incoming.course }}</h4>
      <p class="text-small text-steel">Đối chiếu tên và số điện thoại với người đăng ký trước khi ghi danh.</p>
      <div v-if="dismissing" class="space-y-2">
        <p role="alert">Bỏ qua yêu cầu này sẽ xóa tên và số điện thoại đã gửi. Không thể hoàn tác.</p>
        <UiButton :disabled="pending" variant="danger" @click="dismiss">Xác nhận bỏ qua</UiButton>
        <UiButton :disabled="pending" variant="quiet" @click="dismissing = false">Quay lại</UiButton>
      </div>
      <div v-else class="flex flex-wrap gap-2">
        <UiButton :disabled="pending" size="sm" @click="choose()">Về danh sách</UiButton>
        <UiButton :disabled="pending" size="sm" variant="quiet-danger" @click="dismissing = true">Bỏ qua yêu cầu</UiButton>
      </div>
    </section>
    <section v-else-if="interests.length && !matches" class="space-y-2 border-b border-ash pb-3">
      <h4 class="font-semibold">Khách chờ xác nhận · {{ interests.length }}</h4>
      <ul class="max-h-48 divide-y divide-ash overflow-y-auto">
        <li v-for="item in interests" :key="item.id">
          <button type="button" :disabled="pending" class="w-full cursor-pointer py-2 text-left hover:bg-paper focus-visible:underline wrap-anywhere" @click="choose(item)">
            <span class="block font-medium text-blue-deep">{{ item.name }} · {{ item.phone }}</span>
            <span class="text-small text-steel">{{ item.course }} · {{ new Date(item.received).toLocaleDateString('vi-VN') }}</span>
          </button>
        </li>
      </ul>
      <p v-if="interests.length === 50" class="text-small text-steel">Đang hiển thị 50 yêu cầu cũ nhất.</p>
    </section>
    <UiField id="enroll-phone" :label="selected?.labels?.phone || 'Điện thoại'" :hint="incoming ? 'Số do khách cung cấp, chỉ để đối chiếu.' : undefined" required>
      <input id="enroll-phone" v-model="phone" :readonly="!!incoming" :disabled="pending" type="tel" required :class="[input, incoming && 'bg-paper! text-steel']" @input="matches = null; pick(''); fee = error = ''" />
    </UiField>
    <p v-if="matches && !matches.length" class="text-body text-fog" role="status">Chưa có học viên dùng số này. Nhập tên để thêm học viên mới.</p>
    <fieldset v-if="matches?.length" ref="studentOptions" class="flex min-w-0 flex-col gap-3" :disabled="pending">
      <legend class="mb-2 font-semibold">Chọn học viên dùng số này</legend>
      <label v-for="student in matches" :key="student.id" class="flex items-center gap-2 wrap-anywhere">
        <input type="radio" name="student" :checked="choice === student.id" @change="pick(student.id)" />
        {{ student.name }} · {{ student.id.slice(0, 8) }}
      </label>
      <label class="flex items-center gap-2"><input type="radio" name="student" :checked="choice === 'new'" @change="pick('new')" /> Thêm học viên khác</label>
    </fieldset>
    <UiField v-if="choice === 'new'" id="enroll-name" :label="selected?.labels?.title || 'Tên học viên mới'" required>
      <input id="enroll-name" ref="newName" v-model="name" required :disabled="pending" maxlength="120" :class="input" />
    </UiField>
    <UiField v-if="choice" id="enroll-fee" :label="(selected?.labels?.fee || 'Học phí') + ' (đồng)'" required :hint="choice === 'new' ? 'Nhập học phí của học viên mới bằng đồng.' : 'Khi đổi học viên, hãy nhập lại số tiền.'">
      <input id="enroll-fee" v-model="fee" required :disabled="pending" inputmode="numeric" :class="input" />
    </UiField>
  </UiDialog>
</template>
