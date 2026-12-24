<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Beside a request that is judged: the registers of the sender's unit that this person may open. Nothing when there is none, or when
     it cannot be read: the decision does not wait for it. -->
<script setup lang="ts">
import { ref, watch } from 'vue'
import type { UnitRegisters } from '../../../../server/registers/routes.ts'
import { routeOf } from '../../core/router.ts'
import type { CallApi } from '../workspace/live.ts'

const props = defineProps<{ task: string; callApi: CallApi }>()
const SHOWN = 5
const found = ref<UnitRegisters>()
watch(() => props.task, async (task) => {
  found.value = undefined
  const answer = await props.callApi<UnitRegisters>(`/tasks/${encodeURIComponent(task)}/registers`).catch(() => undefined)
  if (props.task === task) found.value = answer
}, { immediate: true })
</script>

<template>
  <p v-if="found?.registers?.length" id="unit-registers" class="text-body text-steel wrap-anywhere">Sổ của {{ found.unit }}: <template v-for="(r, i) in found.registers.slice(0, SHOWN)" :key="r.id">{{ i ? ', ' : '' }}<a :href="routeOf('register', { id: r.id })" class="font-semibold text-blue-deep hover:underline">{{ r.name }}</a></template><template v-if="found.registers.length > SHOWN">, <a :href="routeOf('registers')" class="font-semibold text-blue-deep hover:underline">và {{ found.registers.length - SHOWN }} sổ khác</a></template></p>
</template>
