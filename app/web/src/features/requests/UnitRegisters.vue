<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Beside a request that is judged: the registers of the sender's unit that this person may open (use-case-data.ts). -->
<script setup lang="ts">
import type { UnitRegisters } from '../../../../server/registers/routes.ts'
import { routeOf } from '../../core/router.ts'

defineProps<{ found: UnitRegisters }>()
const SHOWN = 5
</script>

<template>
  <p id="unit-registers" class="text-body text-steel wrap-anywhere">Sổ của {{ found.unit }}: <template v-for="(r, i) in found.registers.slice(0, SHOWN)" :key="r.id">{{ i ? ', ' : '' }}<a :href="routeOf('register', { id: r.id })" class="font-semibold text-blue-deep hover:underline">{{ r.name }}</a></template><template v-if="found.registers.length > SHOWN">, <a :href="routeOf('registers')" class="font-semibold text-blue-deep hover:underline">và {{ found.registers.length - SHOWN }} sổ khác</a></template></p>
</template>
