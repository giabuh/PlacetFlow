<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a person without a session meets on an installation of their organization (D54): whose it is, signing in, and what a guest can do
     without an account (Guests.vue). `org` null: the server did not answer. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import type { DichVuTomTat } from '../../../../server/dich-vu/types.ts'
import { t } from '../../core/terms.ts'
import Guests from './Guests.vue'
import PublicFrame from './PublicFrame.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'

defineProps({
  org: { type: Object as PropType<PublicOrgResponse | null>, default: null },
  login: { type: Function as PropType<() => unknown>, required: true },
  services: { type: Function as PropType<() => Promise<DichVuTomTat[]>>, default: undefined },
})
const purpose = computed(() => `Đăng nhập để gửi ${t('deNghi')}, xử lý ${t('hoSo')} và xem ${t('vanBan')} của bạn.`)
const reload = () => globalThis.location.reload()
</script>

<template>
  <PublicFrame :org="org?.orgName ?? ''" home>
    <UiAlert v-if="!org" tone="wait">Chưa kết nối được máy chủ. Nếu chưa đăng nhập được, hãy thử lại sau ít phút.<template #action><UiButton size="sm" @click="reload">Thử lại</UiButton></template></UiAlert>
    <div class="flex flex-col gap-4 rounded-card border border-ash bg-canvas p-4.5">
      <p>{{ purpose }}</p>
      <UiButton id="login" variant="primary" class="w-full" @click="login()">Đăng nhập</UiButton>
    </div>
    <Guests :services="services" />
  </PublicFrame>
</template>
