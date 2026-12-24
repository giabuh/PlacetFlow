<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What somebody without an account can do here, on the front door and on the demo page: check a paper, one press away; the services for
     guests, or that there are none and whom to ask; where to follow a number already taken. A list that could not be read is no empty
     list. The words fit whoever has never heard of this product. -->
<script setup lang="ts">
import { onMounted, ref, type PropType } from 'vue'
import type { DichVuTomTat } from '../../../../server/dich-vu/types.ts'
import { config, t } from '../../core/terms.ts'
import PaperCodeForm from '../documents/PaperCodeForm.vue'
import { cuaCongKhai } from '../dich-vu/cua.ts'
import { DUONG_DANH_SACH, duongPhieu } from '../dich-vu/duong.ts'
import { khoCuaTrang, phieuDaNho } from '../dich-vu/phieu-nho.ts'
import OrgPhone from './OrgPhone.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'

const props = defineProps({ services: { type: Function as PropType<() => Promise<DichVuTomTat[]>>, default: () => cuaCongKhai().danhSach() } })
const list = ref<DichVuTomTat[] | null>(null)
const failed = ref(false)
// The number this phone took today, if any.
const taken = ref('')
async function load() {
  failed.value = false
  try {
    list.value = await props.services()
    taken.value = list.value.map((s) => phieuDaNho(khoCuaTrang(), s.ma)).find(Boolean) ?? ''
  } catch { failed.value = true }
}
onMounted(load)
const ROW = 'flex min-h-10.5 items-center gap-2 rounded-card border border-ash bg-canvas px-4.5 py-2 text-charcoal hover:text-blue-deep'
</script>

<template>
  <section aria-labelledby="guests" class="flex w-full flex-col gap-2">
    <h2 id="guests" class="text-title font-bold">Bạn không có tài khoản?</h2>
    <UiDisclosure framed :summary="`Kiểm tra một ${t('vanBan')} bạn đang cầm`"><PaperCodeForm /></UiDisclosure>
    <template v-if="list?.length">
      <a v-if="taken" id="guest-taken" :href="duongPhieu(taken)" :class="ROW"><UiIcon name="arrow-right" class="text-fog" /><span class="font-semibold">Xem {{ t('phieu') }} bạn đã lấy hôm nay</span></a>
      <a id="guest-services" :href="DUONG_DANH_SACH" :class="ROW">
        <UiIcon name="arrow-right" class="text-fog" />
        <span class="min-w-0"><span class="font-semibold">Lấy {{ t('phieu') }}</span><span class="block text-small text-steel wrap-anywhere">{{ list.slice(0, 3).map((s) => s.ten).join(', ') }}{{ list.length > 3 ? ` và ${list.length - 3} dịch vụ khác` : '' }}</span></span>
      </a>
      <p v-if="!taken" class="text-small text-steel">Đã lấy {{ t('phieu') }}? Mở lại trang này trên chính điện thoại đó, hoặc mở đường dẫn bạn nhận được lúc lấy.</p>
    </template>
    <p v-else-if="list" id="guest-none">Hiện chưa có dịch vụ qua mạng cho người ngoài. Muốn xin giấy hoặc hỏi việc của bạn tới đâu, hãy hỏi nơi bạn đã nộp hoặc nơi đã đưa giấy cho bạn.</p>
    <div v-else-if="failed" id="guest-failed" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-steel">Chưa xem được dịch vụ cho người ngoài.<UiButton size="sm" @click="load">Thử lại</UiButton></div>
    <OrgPhone :org="config.orgName" :phone="config.phone" />
  </section>
</template>
