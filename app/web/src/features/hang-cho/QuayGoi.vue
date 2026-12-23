<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The counter (spec section 18.4): two states, one main button each. Nobody called: "Gọi số tiếp theo". A number at
     the counter: its data, the fields of this step, "Xong". Everything else is a small action beside them. -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import Fields, { type FormFieldView } from '../requests/Fields.vue'
import { wireValues } from '../requests/amount.ts'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import { input } from '../../ui/classes.ts'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t } from '../../core/terms.ts'
import { gioPhut } from '../dich-vu/trang-thai.ts'
import { LY_DO, duocBaoVang, tongCho } from './hang-cho.ts'
import type { HangCho } from '../../../../server/dich-vu/types.ts'
import type { TaskDetailResponse } from '../../../../server/requests/types.ts'

// The called task as GET /api/tasks/:id gives it: what was submitted (masked where personal) and this step's fields.
export type ViecGoi = Pick<TaskDetailResponse, 'id' | 'details'> & { form: FormFieldView[] }
type Hop = '' | 'vang' | 'chuyen' | 'uu-tien' | 'doi-chieu'

const props = defineProps({
  hang: { type: Object as PropType<HangCho>, required: true },
  quay: { type: String, default: '' },
  viec: { type: Object as PropType<ViecGoi | null>, default: null },
  roles: { type: Array as PropType<RoleCatalogItem[] | null>, default: null },
  busy: String,
})
const emit = defineEmits<{ 'dat-quay': [ten: string]; goi: []; xong: [values: Record<string, string>]; 'goi-lai': []; vang: []; 'tra-ve': []; chuyen: [nhom: string]; 'uu-tien': [lyDo: string]; 'doi-chieu': [so: string] }>()

const goi = computed(() => props.hang.dangGoi)
const oNhap = computed(() => props.viec?.form.filter((f) => f.writable) ?? [])
const tenQuay = ref('')
const giaTri = ref<Record<string, string>>({})
// A new number starts from the step's own values; a failed "Xong" keeps what was typed.
watch(() => props.viec?.id, () => { giaTri.value = Object.fromEntries(oNhap.value.map((f) => [f.id, (f.value as string) ?? ''])) }, { immediate: true })

const hop = ref<Hop>('')
const nhom = ref('')
const lyDo = ref('')
const canCuoc = ref('')
function mo(ten: Hop): void {
  nhom.value = goi.value?.chuyenToi[0] ?? ''
  lyDo.value = ''
  canCuoc.value = ''
  hop.value = ten
}
const gui = (viec: () => void): void => { hop.value = ''; viec() }
</script>

<template>
  <UiPanel v-if="!quay" :title="`Bạn đang ngồi ở ${t('quay')} nào?`" description="Tên này hiện trên màn hình sảnh và trên điện thoại của người được gọi.">
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="tenQuay.trim() && emit('dat-quay', tenQuay)">
      <UiField id="hc-quay" :label="`Tên ${t('quay')}`" hint="Ví dụ: Quầy 3"><input id="hc-quay" v-model="tenQuay" maxlength="40" :class="input" /></UiField>
      <UiButton type="submit" variant="primary">Lưu</UiButton>
    </form>
  </UiPanel>
  <div v-else class="flex flex-col gap-4">
    <p class="flex flex-wrap items-center gap-2 text-small text-fog">Bạn đang ở <strong class="text-ink">{{ quay }}</strong><UiButton variant="quiet" @click="emit('dat-quay', '')">Đổi</UiButton></p>

    <UiPanel v-if="goi" title="Đang phục vụ">
      <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-3">
          <p class="font-display text-stat font-bold tabular-nums" data-so>{{ goi.so ?? goi.tieuDe }}</p>
          <UiBadge v-if="goi.uuTien" tone="wait">Ưu tiên</UiBadge>
          <UiBadge v-if="goi.doiChieu" :tone="goi.doiChieu === 'khop' ? 'good' : 'bad'">{{ goi.doiChieu === 'khop' ? 'Căn cước khớp' : 'Căn cước không khớp' }}</UiBadge>
        </div>
        <p class="text-small text-fog">{{ goi.buoc }} · gọi lúc {{ gioPhut(goi.goiLuc) }}{{ goi.goiLai ? ` · đã gọi lại ${goi.goiLai} lần` : '' }}</p>
        <dl v-if="viec?.details.length" class="grid gap-x-4 gap-y-1 text-body sm:grid-cols-label-value">
          <template v-for="d in viec.details" :key="d.id"><dt class="text-fog">{{ d.name }}</dt><dd>{{ d.value }}</dd></template>
        </dl>
        <div v-if="viec && oNhap.length" class="grid gap-4 md:grid-cols-2"><Fields v-model="giaTri" :fields="oNhap" :task="viec.id" /></div>
        <UiButton v-if="goi.coPhieu" variant="quiet" :disabled="!!busy" @click="mo('doi-chieu')">Đối chiếu căn cước</UiButton>
        <UiDisclosure summary="Chuyển, trả hoặc ưu tiên số" class="border-t border-ash pt-2">
          <div class="flex flex-wrap gap-x-4 gap-y-2">
          <UiButton variant="quiet" :disabled="!!busy" @click="emit('tra-ve')">Trả về hàng</UiButton>
          <UiButton v-if="goi.chuyenToi.length" variant="quiet" :disabled="!!busy" @click="mo('chuyen')">Chuyển sang nơi khác</UiButton>
          <UiButton v-if="!goi.uuTien" variant="quiet" :disabled="!!busy" @click="mo('uu-tien')">Đánh dấu ưu tiên</UiButton>
          </div>
        </UiDisclosure>
      </div>
      <template #footer>
        <div class="flex flex-wrap gap-2">
          <UiButton :disabled="!!busy" @click="emit('goi-lai')">Gọi lại</UiButton>
          <UiButton v-if="duocBaoVang(goi)" :disabled="!!busy" @click="mo('vang')">Không đến</UiButton>
        </div>
        <UiButton variant="primary" :disabled="!!busy" @click="emit('xong', wireValues(oNhap, giaTri) as Record<string, string>)">Xong</UiButton>
      </template>
    </UiPanel>

    <UiPanel v-else :title="tongCho(hang) ? `${tongCho(hang)} người đang chờ` : 'Chưa có ai chờ'">
      <template #actions><UiButton variant="primary" :disabled="!!busy" @click="emit('goi')">Gọi số tiếp theo</UiButton></template>
      <ul class="flex flex-wrap gap-2">
        <li v-for="g in hang.nhom" :key="g.ma"><UiBadge>{{ roleName(g.ma, roles) }}: {{ g.cho }} chờ{{ g.uuTien ? `, ${g.uuTien} ưu tiên` : '' }}</UiBadge></li>
      </ul>
    </UiPanel>

    <UiPanel v-if="hang.cho.length" title="Sắp tới lượt">
      <ol class="flex flex-col divide-y divide-ash">
        <li v-for="c in hang.cho" :key="(c.so ?? c.tieuDe) + c.taoLuc" class="flex flex-wrap items-center gap-3 py-2 text-body">
          <span class="font-semibold tabular-nums">{{ c.so ?? c.tieuDe }}</span>
          <UiBadge v-if="c.uuTien" tone="wait">Ưu tiên</UiBadge>
          <span class="ml-auto text-small text-fog">chờ từ {{ gioPhut(c.taoLuc) }}</span>
        </li>
      </ol>
    </UiPanel>

    <UiDialog :open="hop === 'vang'" danger :title="`${goi?.so ?? ''} không đến?`" description="Số này sẽ bị đóng. Nếu quay lại, người đó phải lấy số mới."
      confirm-label="Không đến" cancel-label="Chờ thêm" @close="hop = ''" @confirm="gui(() => emit('vang'))" />
    <UiDialog :open="hop === 'chuyen'" title="Chuyển sang nơi khác" description="Số này vào hàng chờ của nơi nhận và giữ nguyên số." confirm-label="Chuyển" :confirm-disabled="!nhom"
      @close="hop = ''" @confirm="gui(() => emit('chuyen', nhom))">
      <fieldset class="flex flex-col gap-2">
        <legend class="sr-only">Nơi nhận</legend>
        <label v-for="m in goi?.chuyenToi" :key="m" class="flex items-center gap-2 text-body"><input v-model="nhom" type="radio" name="hc-chuyen" :value="m" />{{ roleName(m, roles) }}</label>
      </fieldset>
    </UiDialog>
    <UiDialog :open="hop === 'uu-tien'" title="Đánh dấu ưu tiên" description="Người này sẽ được gọi trước. Lý do được ghi lại cùng tên bạn." confirm-label="Đánh dấu" :confirm-disabled="!lyDo"
      @close="hop = ''" @confirm="gui(() => emit('uu-tien', lyDo))">
      <fieldset class="flex flex-col gap-2">
        <legend class="text-small font-medium">Lý do</legend>
        <label v-for="[ma, ten] in LY_DO" :key="ma" class="flex items-center gap-2 text-body"><input v-model="lyDo" type="radio" name="hc-ly-do" :value="ma" />{{ ten }}</label>
      </fieldset>
    </UiDialog>
    <UiDialog :open="hop === 'doi-chieu'" title="Đối chiếu căn cước" description="Nhập số trên thẻ căn cước của người đang ở quầy để so với số đã khai khi lấy số." confirm-label="Đối chiếu" :confirm-disabled="!canCuoc.trim()"
      @close="hop = ''" @confirm="gui(() => emit('doi-chieu', canCuoc.trim()))">
      <UiField id="hc-can-cuoc" label="Số căn cước trên thẻ"><input id="hc-can-cuoc" v-model="canCuoc" inputmode="numeric" autocomplete="off" maxlength="40" :class="input" /></UiField>
    </UiDialog>
  </div>
</template>
