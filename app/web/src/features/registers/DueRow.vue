<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A register row that is due and waits for this person's group: "Đã kiểm tra" writes the next day. In the list of work, on the
     register's page and beside the row (here: the register needs no name there). -->
<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import type { Notice } from '../../../../server/registers/automation.ts'
import { daysLate } from '../../../../server/registers/inspection-list.ts'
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
const late = computed(() => daysLate(props.notice.due, today()))
const left = computed(() => (late.value > 0 ? `quá ${late.value} ngày` : late.value ? `còn ${-late.value} ngày` : 'hôm nay'))
const asking = ref(false)
const next = ref('')
const error = ref('')
const busy = ref(false)
const LATER = [1, 3, 6, 12]
// Done late, the next time counts from today; done before the day, from that day.
const from = computed(() => (late.value < 0 ? props.notice.due : today()))
// The same day some months later; the 31st becomes the last day of a shorter month.
function after(months: number): string {
  const [y, m, d] = from.value.split('-').map(Number) as [number, number, number]
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}
function open() { asking.value = true; next.value = error.value = '' }
async function save() {
  if (!isDay(next.value) || next.value <= from.value) { error.value = dateError(next.value) || (late.value < 0 ? `Chọn một ngày sau ${showDay(from.value)}.` : 'Chọn một ngày sau hôm nay.'); document.getElementById(`next-${props.notice.item}`)?.focus(); return }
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
  <UiRow short :title="title" :href="here ? undefined : routeOf('registerRow', { id: notice.book, row: notice.item })">
    <template #meta>Đến hạn {{ showDay(notice.due) }}, <span :class="late > 0 && 'font-semibold text-red-deep'">{{ left }}</span><template v-if="!here"> · Sổ {{ notice.name }}</template></template>
    <template #action><UiButton :id="`checked-${notice.item}`" size="sm" @click="open">Đã kiểm tra<span class="sr-only"> {{ title }}</span></UiButton></template>
    <UiDialog :open="asking" :title="`Đã kiểm tra ${title}`" :description="`Hạn lần này: ${showDay(notice.due)}, ${left}.`" confirm-label="Lưu" :busy="busy" @close="asking = false" @confirm="save">
      <UiField :id="`next-${notice.item}`" v-slot="{ attrs }" label="Lần kiểm tra tới" required :hint="dayWords(next)" :error="error">
        <UiDate :id="`next-${notice.item}`" v-bind="attrs" v-model="next" />
      </UiField>
      <div role="group" :aria-labelledby="`from-${notice.item}`" class="flex flex-wrap items-center gap-2"><span :id="`from-${notice.item}`" class="basis-full text-small text-steel">Chọn nhanh, tính từ {{ late < 0 ? showDay(from) : 'hôm nay' }}</span><UiButton v-for="n in LATER" :key="n" size="sm" :disabled="busy" @click="next = after(n); error = ''">+{{ n }} tháng</UiButton></div>
    </UiDialog>
  </UiRow>
</template>
