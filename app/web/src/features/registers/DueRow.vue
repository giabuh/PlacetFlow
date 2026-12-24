<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A register row that is due and waits for this person's group: "Đã kiểm tra" writes the next day. In the list of work, on the
     register's page and beside the row (here: the register needs no name there). -->
<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import { dayWords, isDay, showDay, today } from '../../../../server/workflow/day.ts'
import { api } from '../../core/api.ts'
import { REFRESH } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { dateError } from '../../ui/date.ts'
import { toast } from '../../ui/toast.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDate from '../../ui/UiDate.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiRow from '../../ui/UiRow.vue'

const props = defineProps<{ notice: Notice; here?: boolean }>()
const emit = defineEmits<{ done: [] }>()
const refresh = inject(REFRESH, undefined)
const title = computed(() => [props.notice.label, props.notice.code].filter(Boolean).join(' · '))
const late = computed(() => Math.round((Date.parse(today()) - Date.parse(props.notice.due)) / 86_400_000))
const meta = computed(() => [`Đến hạn ${showDay(props.notice.due)}${late.value > 0 ? `, quá ${late.value} ngày` : ''}`, !props.here && `Sổ ${props.notice.name}`].filter(Boolean).join(' · '))
const asking = ref(false)
const next = ref('')
const error = ref('')
const busy = ref(false)
const LATER = [{ label: '3 tháng nữa', months: 3 }, { label: '6 tháng nữa', months: 6 }, { label: '1 năm nữa', months: 12 }]
// The same day some months from now; the 31st becomes the last day of a shorter month.
function after(months: number): string {
  const [y, m, d] = today().split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}
function open() { asking.value = true; next.value = error.value = '' }
async function save() {
  if (!isDay(next.value) || next.value <= today()) { error.value = dateError(next.value) || 'Chọn một ngày sau hôm nay.'; document.getElementById(`next-${props.notice.item}`)?.focus(); return }
  busy.value = true
  error.value = ''
  try {
    await api(`/registers/${props.notice.book}/rows/${props.notice.item}/checked`, { method: 'POST', body: { due: props.notice.due, next: next.value } })
    asking.value = false
    toast({ title: `Đã kiểm tra ${props.notice.label ?? props.notice.code}`, message: `Lần tới: ${showDay(next.value)}.` })
    emit('done')
    await refresh?.()
  } catch (e) { error.value = (e as Error).message } finally { busy.value = false }
}
</script>

<template>
  <UiRow short :title="title" :meta="meta" :href="here ? undefined : routeOf('registerRow', { id: notice.book, row: notice.item })">
    <template #action><UiButton :id="`checked-${notice.item}`" size="sm" @click="open">Đã kiểm tra<span class="sr-only"> {{ title }}</span></UiButton></template>
    <UiDialog :open="asking" :title="`Đã kiểm tra ${title}`" confirm-label="Lưu" :busy="busy" @close="asking = false" @confirm="save">
      <UiField :id="`next-${notice.item}`" v-slot="{ attrs }" label="Lần kiểm tra tới" required :hint="dayWords(next)" :error="error">
        <UiDate :id="`next-${notice.item}`" v-bind="attrs" v-model="next" />
      </UiField>
      <div class="flex flex-wrap gap-2"><UiButton v-for="x in LATER" :key="x.months" size="sm" :disabled="busy" @click="next = after(x.months); error = ''">{{ x.label }}</UiButton></div>
    </UiDialog>
  </UiRow>
</template>
