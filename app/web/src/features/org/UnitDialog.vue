<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A unit: its name and the 0 to 10 people who approve for it. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, nextTick } from 'vue'
import type { UnitApprover, UnitSummary, UserListRow } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'
import { t, T } from '../../core/terms.ts'
import { nameOf } from './people.ts'
import PersonPick from './PersonPick.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiField from '../../ui/UiField.vue'
import UiIconButton from '../../ui/UiIconButton.vue'

// Mounted while it is open. unit: null for a new one. start: where the person begins. leaving: whose account is being locked, so
// somebody else has to approve.
const props = defineProps<{ unit: UnitSummary | null; units: UnitSummary[]; fallback: string; start?: 'name' | 'approvers'; leaving?: UserListRow | null; busy?: string }>()
// saved: the unit when its code is known, and the approvers chosen now who do not work in it. A partial save says it too: what is stored has changed.
const emit = defineEmits<{ close: []; saved: [unit?: { ma: string; ten: string }, outside?: UserListRow[]]; stale: [] }>()
const run = inject(RUN)!

const MAX_APPROVERS = 10
const form = reactive<{ ma: string; ten: string; approvers: UnitApprover[] }>({ ma: '', ten: props.unit?.ten ?? '', approvers: (props.unit?.approvers ?? []).filter((a) => props.unit?.locked || a.id !== props.leaving?.id).map((a) => ({ ...a })) })
const formError = ref('')
const wrong = reactive({ ten: '', ma: '' })
const outside: UserListRow[] = [] // chosen here; whoever works elsewhere is asked about after the save

const locked = computed(() => !!props.unit?.locked)
const lockReason = computed(() => {
  const u = props.unit
  if (!u?.locked) return ''
  const why = ({ system: 'là vai trò hệ thống', unsupported: 'có mã không hỗ trợ' } as Record<string, string | undefined>)[u.locked]
    ?? `dùng chung với ${t('donVi')} ${props.units.find((r) => r.ma !== u.ma && r.role === u.role)?.ten ?? 'khác'}`
  return `Vai trò duyệt của ${t('donVi')} này ${why}. Muốn đổi ${t('nguoiDuyet')}, mở từng người trong danh sách và đổi vai trò của họ.`
})
const full = computed(() => form.approvers.length >= MAX_APPROVERS)
const add = (u: UserListRow) => {
  form.approvers.push({ id: u.id, username: u.username, name: nameOf(u), enabled: u.enabled })
  if (!outside.some((x) => x.id === u.id)) outside.push(u)
}
const remove = (id: string) => { form.approvers = form.approvers.filter((a) => a.id !== id) }

function save() {
  wrong.ten = form.ten.trim() ? '' : `Nhập tên ${t('donVi')}.`
  wrong.ma = !form.ma.trim() || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.ma.trim()) ? '' : 'Mã chỉ gồm chữ thường không dấu, số và dấu gạch nối.'
  if (wrong.ten || wrong.ma) return nextTick(() => document.getElementById(wrong.ten ? 'unit-name' : 'unit-code')?.focus())
  return run('Đang lưu…', async () => {
    const { unit } = props
    const body: { ten: string; ma?: string; approvers?: string[] } = { ten: form.ten.trim() }
    if (!unit && form.ma.trim()) body.ma = form.ma.trim()
    const now = form.approvers.map((a) => a.id)
    // Only when changed here: a list as it was read would bring back an approver somebody else has taken off meanwhile.
    if (!locked.value && (!unit || String(now) !== String(unit.approvers.map((a) => a.id)))) body.approvers = now
    try {
      const made = await (unit ? api<UnitSummary>(`/units/${encodeURIComponent(unit.ma)}`, { method: 'PUT', body }) : api<UnitSummary>('/units', { method: 'POST', body }))
      toast({ title: unit ? `Đã lưu ${body.ten}` : `Đã thêm ${body.ten}` })
      const ma = unit?.ma ?? made?.ma
      emit('saved', ma ? { ma, ten: body.ten } : undefined, outside.filter((u) => u.unit !== ma && form.approvers.some((a) => a.id === u.id)))
    } catch (e) {
      const { status, message } = e as ApiError
      if (!unit && status === 502) { // created, approvers not saved: saving again would add a duplicate
        toast({ title: message, tone: 'bad' })
        return emit('saved')
      }
      formError.value = message
      if (status === 502 || status === 404) emit('stale') // a partial save or a unit gone: show what is there now
    }
  })
}
</script>

<template>
  <UiDialog open :title="unit ? `Sửa ${unit.ten}` : `Thêm ${t('donVi')}`" :confirm-label="unit ? 'Lưu' : `Thêm ${t('donVi')}`" :busy="!!busy" @close="emit('close')" @confirm="save">
    <div class="flex flex-col gap-4">
      <UiAlert v-if="formError" tone="error">{{ formError }}</UiAlert>
      <UiAlert v-if="leaving && !locked" tone="info">Chọn {{ t('nguoiDuyet') }} thay {{ nameOf(leaving) }}. Lưu xong, bạn trở lại để khóa tài khoản này.</UiAlert>
      <UiField id="unit-name" v-slot="{ attrs }" :label="`Tên ${t('donVi')}`" required :error="wrong.ten">
        <input id="unit-name" v-bind="attrs" v-model="form.ten" :class="input" maxlength="100" autocomplete="off" :data-autofocus="start !== 'approvers' ? '' : undefined" />
      </UiField>
      <UiAlert v-if="unit?.roleMissing">Nhóm duyệt của {{ t('donVi') }} này không còn trong hệ thống. Chọn {{ t('nguoiDuyet') }} rồi lưu để tạo lại.</UiAlert>
      <UiAlert v-if="locked" tone="info">{{ lockReason }}</UiAlert>
      <fieldset class="flex min-w-0 flex-col gap-2">
        <legend class="mb-1.5 text-small font-semibold">{{ T('nguoiDuyet') }}</legend>
        <ul v-if="form.approvers.length" class="flex flex-wrap gap-2" :aria-label="`${T('nguoiDuyet')} đã chọn`">
          <li v-for="a in form.approvers" :key="a.id" class="inline-flex max-w-full items-center gap-1.5 rounded-pill bg-paper py-1 text-small" :class="locked ? 'px-3' : 'pl-3 pr-1'">
            <span class="min-w-0 wrap-anywhere">{{ a.name }}</span>
            <UiBadge v-if="!a.enabled" :tone="toneOf('account', a.enabled)">Đã khóa</UiBadge>
            <UiIconButton v-if="!locked" icon="x" size="sm" :label="`Bỏ ${a.name}`" @click="remove(a.id)" />
          </li>
        </ul>
        <p v-else class="text-small text-fog">Chưa chọn ai: {{ fallback }} duyệt thay.</p>
        <template v-if="!locked">
          <PersonPick id="unit" :label="`Tìm ${t('nguoiDuyet')}`" :exclude="[...form.approvers.map((a) => a.id), ...leaving ? [leaving.id] : []]" none="Những người khớp đều đã được chọn." :disabled="full"
            :data-autofocus="start === 'approvers' ? '' : undefined" @pick="add" @failed="formError = $event" />
          <small v-if="full" class="text-micro text-fog">Tối đa {{ MAX_APPROVERS }} {{ t('nguoiDuyet') }}.</small>
          <p class="text-small text-fog">Thường là người đứng đầu {{ t('donVi') }}. {{ T('deNghi') }} của chính họ do {{ t('nguoiDuyet') }} còn lại hoặc {{ fallback }} duyệt.</p>
        </template>
      </fieldset>
      <UiDisclosure summary="Chi tiết kỹ thuật" :open="!!wrong.ma || undefined">
        <UiField v-if="!unit" id="unit-code" v-slot="{ attrs }" label="Mã" hint="Để trống thì tự tạo từ tên. Không đổi được về sau." :error="wrong.ma">
          <input id="unit-code" v-bind="attrs" v-model="form.ma" :class="input" maxlength="40" placeholder="ví dụ ke-toan" autocomplete="off" />
        </UiField>
        <p v-else class="text-small text-steel">Mã: <span class="font-mono">{{ unit.ma }}</span></p>
      </UiDisclosure>
    </div>
  </UiDialog>
</template>
