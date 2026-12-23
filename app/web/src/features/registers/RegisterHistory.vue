<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { Sheet, Team } from '../../../../server/registers/model.ts'
import UiSheet from '../../ui/UiSheet.vue'
import ChangeList from './ChangeList.vue'

defineProps<{ sheet: Sheet; teams: Team[] }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <UiSheet open title="Lịch sử thay đổi" description="50 thay đổi gần nhất. Chỉ bạn xem được." full @close="emit('close')"><ChangeList :book="sheet.id" :fields="sheet.fields" :teams="teams" /></UiSheet>
</template>
