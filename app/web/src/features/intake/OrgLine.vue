<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Whose form a guest is about to fill, and the telephone that answers when something is unclear. -->
<script setup lang="ts">
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import { PHU } from '../dich-vu/lop.ts'

defineProps<{ org: Pick<PublicOrgResponse, 'orgName' | 'phone'> }>()
</script>

<template>
  <p id="guest-org" class="border-b border-ash pb-4">
    <strong class="block text-cd-body">{{ org.orgName }}</strong>
    <span v-if="org.phone" :class="PHU">Điện thoại: <a :href="'tel:' + org.phone.replace(/[^+0-9]/g, '')" class="font-semibold text-blue-deep underline">{{ org.phone }}</a></span>
  </p>
</template>
