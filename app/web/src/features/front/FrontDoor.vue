<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a person without a session meets on an installation of their organization (D54): whose it is, signing in, and for guests
     checking a paper and, where there is a public service, taking a number. `org` null: the server did not answer. -->
<script setup lang="ts">
import { computed, onMounted, ref, type PropType } from 'vue'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import type { DichVuTomTat } from '../../../../server/dich-vu/types.ts'
import { t } from '../../core/terms.ts'
import PaperCodeForm from '../documents/PaperCodeForm.vue'
import { cuaCongKhai } from '../dich-vu/cua.ts'
import { DUONG_DANH_SACH } from '../dich-vu/duong.ts'
import PublicFrame from './PublicFrame.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'

const props = defineProps({
  org: { type: Object as PropType<PublicOrgResponse | null>, default: null },
  login: { type: Function as PropType<() => unknown>, required: true },
  services: { type: Function as PropType<() => Promise<DichVuTomTat[]>>, default: () => cuaCongKhai().danhSach() },
})
const numbers = ref(false)
const purpose = computed(() => `Đăng nhập để gửi ${t('deNghi')}, xử lý ${t('hoSo')} và xem ${t('vanBan')} của bạn.`)
const reload = () => globalThis.location.reload()
// Without an answer the row stays away: the citizens' page has its own address, this is only a second way to it.
onMounted(async () => { numbers.value = (await props.services().catch(() => [])).length > 0 })
</script>

<template>
  <PublicFrame :org="org?.orgName ?? ''" home>
    <UiAlert v-if="!org" tone="wait">Chưa kết nối được máy chủ. Nếu chưa đăng nhập được, hãy thử lại sau ít phút.<template #action><UiButton size="sm" @click="reload">Thử lại</UiButton></template></UiAlert>
    <div class="flex flex-col gap-4 rounded-card border border-ash bg-canvas p-4.5">
      <p>{{ purpose }}</p>
      <UiButton id="login" variant="primary" class="w-full" @click="login()">Đăng nhập</UiButton>
    </div>
    <section aria-labelledby="guests" class="flex flex-col gap-2">
      <h2 id="guests" class="text-small font-semibold text-fog">Không cần tài khoản</h2>
      <UiDisclosure framed :summary="`Kiểm tra một ${t('vanBan')}`"><PaperCodeForm /></UiDisclosure>
      <a v-if="numbers" :href="DUONG_DANH_SACH" class="flex min-h-10.5 items-center gap-2 rounded-card border border-ash bg-canvas px-4.5 py-2 font-semibold hover:text-blue-deep">
        <UiIcon name="arrow-right" class="text-fog" />Lấy {{ t('phieu') }}
      </a>
    </section>
  </PublicFrame>
</template>
