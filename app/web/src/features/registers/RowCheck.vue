<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What stops rows of a pasted sheet: only the cells that are wrong, each corrected in place. A row stays here once it is right, so
     nothing moves under the hands of the person who corrects it. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Pasted, PreviewRow, Team } from '../../../../server/registers/model.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { input } from '../../ui/classes.ts'

// names, teamPlaces: by place in the sheet. watched: by row, the places that were wrong at some time.
const props = defineProps<{ rows: PreviewRow[]; sheet: Pasted; names: string[]; teamPlaces: number[]; teams: Team[]; watched: Record<number, number[]>; disabled?: boolean }>()
const emit = defineEmits<{ fix: [row: number, at: number, value: string] }>()
const STEP = 20
const shown = ref(STEP)
const cells = computed(() => new Map(props.sheet.rows.map((r) => [r.row, r.cells])))
const list = computed(() => props.rows.filter((r) => r.errors.length || props.watched[r.row]?.length).map((r) => {
  const at = [...new Set([...props.watched[r.row] ?? [], ...Object.keys(r.cells ?? {}).map(Number)])].sort((a, b) => a - b)
  const values = cells.value.get(r.row) ?? []
  const inCells = Object.values(r.cells ?? {}).join(' · ').split(' · ')
  return { ...r, at, values, about: values.filter((v, i) => v && props.names[i] && !at.includes(i)).slice(0, 3).join(' · '), rest: r.errors.filter((e) => !inCells.includes(e)) }
}))
const wrong = computed(() => list.value.filter((r) => r.errors.length).length)
</script>

<template>
  <UiPanel v-if="list.length" id="row-check" :title="wrong ? `${wrong} dòng cần sửa` : 'Đã sửa xong các dòng lỗi'" flush>
    <ul class="divide-y divide-ash">
      <li v-for="r in list.slice(0, shown)" :key="r.row" class="flex flex-col gap-3 px-4.5 py-4">
        <p class="flex flex-wrap items-center gap-x-2 wrap-anywhere"><UiIcon v-if="!r.errors.length" name="circle-check" class="text-green" /><b class="font-semibold">Dòng {{ r.row }}</b><span v-if="!r.errors.length" class="text-small text-green">Đã đúng</span><span class="text-small text-steel">{{ r.about }}</span></p>
        <p v-for="e in r.rest" :key="e" class="text-small text-red-deep">{{ e }}</p>
        <div v-if="r.at.length" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <UiField v-for="at in r.at" :id="`fix-${r.row}-${at}`" :key="at" v-slot="{ attrs }" :label="names[at] ?? sheet.titles[at] ?? ''" :error="r.cells?.[at]">
            <UiSelect v-if="teamPlaces.includes(at)" :id="`fix-${r.row}-${at}`" :model-value="teams.find((t) => t.name === r.values[at])?.name ?? ''" :placeholder="r.values[at] || 'Chọn nhóm'" :invalid="!!r.cells?.[at]" :disabled="disabled"
              :options="teams.map((t) => ({ value: t.name, label: t.name }))" @update:model-value="emit('fix', r.row, at, String($event))" />
            <input v-else v-bind="attrs" :id="`fix-${r.row}-${at}`" :value="r.values[at]" :class="input" :disabled="disabled" maxlength="500" @change="emit('fix', r.row, at, ($event.target as HTMLInputElement).value.trim())">
          </UiField>
        </div>
      </li>
    </ul>
    <template v-if="list.length > shown" #footer><UiButton size="sm" @click="shown += STEP">Xem thêm {{ Math.min(STEP, list.length - shown) }} dòng</UiButton></template>
  </UiPanel>
</template>
