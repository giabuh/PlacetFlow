<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One value of a row, typed the way its column asks for. A day is held as the browser gives it, a group by its id. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { Field, Team } from '../../../../server/registers/model.ts'
import { dayWords } from '../../../../server/workflow/day.ts'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import { input, textarea } from '../../ui/classes.ts'

const value = defineModel<string>({ required: true })
const props = defineProps<{ id: string; field: Field; teams: Team[]; error?: string; long?: boolean }>()
const hint = computed(() => (props.field.type === 'date' ? dayWords(value.value) : props.field.type === 'number' ? 'Ví dụ 1.200.000 hoặc 1,5' : ''))
// A group that is gone from the organization is still what the row says.
const options = computed(() => [...props.field.required ? [] : [{ value: '', label: 'Để trống' }], ...props.teams.map((t) => ({ value: t.id, label: t.name })),
  ...value.value && !props.teams.some((t) => t.id === value.value) ? [{ value: value.value, label: `${value.value} (không còn trong tổ chức)`, disabled: true }] : []])
</script>

<template>
  <UiField :id="id" v-slot="{ attrs }" :label="field.name" :required="field.required" :hint="hint" :error="error">
    <UiSelect v-if="field.type === 'team'" :id="id" v-model="value" :options="options" placeholder="Chọn nhóm" :invalid="!!error" />
    <textarea v-else-if="long && field.type === 'text'" :id="id" v-bind="attrs" v-model="value" rows="3" maxlength="500" :class="textarea"></textarea>
    <input v-else :id="id" v-bind="attrs" v-model="value" :type="field.type === 'date' ? 'date' : 'text'" :inputmode="field.type === 'number' ? 'decimal' : undefined" :max="field.type === 'date' ? '9999-12-31' : undefined" maxlength="500" :class="input" autocomplete="off">
  </UiField>
</template>
