<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A month on a wide screen, the days that have something on a phone. The day is a field that holds dates, else the day the case started. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../../server/workspaces/types.ts'
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import { date } from '../../../core/format.ts'
import UiButton from '../../../ui/UiButton.vue'
import { usePage } from '../context.ts'
import { calendarField, dayIn, dayOf, monthGrid, monthName, shiftMonth } from '../view.ts'
import RecordCard from './RecordCard.vue'

const props = defineProps<{ found: RecordPage; fields: FlowField[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const page = usePage()
const field = computed(() => calendarField(props.fields, props.found.rows))
const days = computed(() => {
  const all = new Map<string, RecordRow[]>()
  for (const r of props.found.rows) { const d = dayIn(r, field.value); if (d) all.set(d, [...all.get(d) ?? [], r]) }
  return all
})
const without = computed(() => props.found.rows.filter((r) => !dayIn(r, field.value)))
const today = dayOf(new Date().toISOString())
// Opens on this month when it has something, else on the latest month that does.
const first = computed(() => { const months = [...days.value.keys()].map((d) => d.slice(0, 7)).sort(); return months.includes(today.slice(0, 7)) ? today.slice(0, 7) : months.at(-1) ?? today.slice(0, 7) })
const chosen = ref('')
const month = computed(() => chosen.value || first.value)
const weeks = computed(() => monthGrid(month.value))
const listed = computed(() => [...days.value].filter(([d]) => d.startsWith(month.value)).sort(([a], [b]) => a.localeCompare(b)))
const wideDay = ref('')
const WEEKDAYS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật']
</script>

<template>
  <div class="p-4">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h4 class="mr-auto text-title font-semibold" aria-live="polite">Tháng {{ monthName(month) }} <span class="text-small font-normal text-steel">theo {{ field?.name ?? 'ngày tạo' }}</span></h4>
      <UiButton size="sm" @click="chosen = shiftMonth(month, -1)">Tháng trước</UiButton>
      <UiButton size="sm" @click="chosen = shiftMonth(month, 1)">Tháng sau</UiButton>
    </div>
    <table v-if="page.device !== 'phone'" class="w-full table-fixed border-collapse text-small">
      <thead><tr><th v-for="d in WEEKDAYS" :key="d" scope="col" class="border border-ash bg-paper px-2 py-1.5 text-left text-micro font-semibold text-steel">{{ d }}</th></tr></thead>
      <tbody><tr v-for="w in weeks" :key="w[0]">
        <td v-for="d in w" :key="d" class="h-20 border border-ash p-1.5 align-top" :class="!d.startsWith(month) && 'bg-paper-soft'">
          <span class="mb-1 inline-block min-w-5 text-center tabular-nums" :class="d === today ? 'rounded-pill bg-blue px-1.5 font-semibold text-canvas' : 'text-steel'">{{ Number(d.slice(8)) }}</span>
          <ul class="flex flex-col gap-1">
            <li v-for="r in (days.get(d) ?? []).slice(0, wideDay === d ? undefined : 3)" :key="r.id">
              <button type="button" :data-case="r.id" :title="r.title" class="block min-h-6 w-full cursor-pointer truncate rounded-input bg-blue-tint px-1.5 py-1 text-left text-blue-deep hover:underline" @click="emit('open', r.id)">{{ r.title }}</button>
            </li>
          </ul>
          <button v-if="(days.get(d)?.length ?? 0) > 3" type="button" class="min-h-6 cursor-pointer px-1.5 text-blue-deep hover:underline" :aria-expanded="wideDay === d" @click="wideDay = wideDay === d ? '' : d">{{ wideDay === d ? 'Thu gọn' : `Thêm ${days.get(d)!.length - 3}` }}</button>
        </td>
      </tr></tbody>
    </table>
    <template v-else>
      <section v-for="[d, rows] in listed" :key="d" class="mb-4">
        <h5 class="mb-2 text-body font-semibold tabular-nums">{{ date(d) }}</h5>
        <ul class="flex flex-col gap-2"><li v-for="r in rows" :key="r.id"><RecordCard :row="r" :fields="fields.slice(0, 2)" :step="!!r.step || !!r.outcome" @open="emit('open', $event)" /></li></ul>
      </section>
    </template>
    <p v-if="!listed.length" class="mt-3 text-body text-steel">Tháng này không có gì.</p>
    <p v-if="without.length" class="mt-3 text-small text-steel">{{ without.length }} mục chưa có {{ field?.name ?? 'ngày' }}.</p>
  </div>
</template>
