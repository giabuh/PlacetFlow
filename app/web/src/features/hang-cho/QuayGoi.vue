<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The counter (spec section 18.4): two states, one main button each. Nobody called: one large button with the next number on it. A
     number at the counter: its data, the fields of this step, "Xong", and beside it "Xong và gọi A-015" for one press per person. -->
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
import UiAlert from '../../ui/UiAlert.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiMenu, { type MenuItem } from '../../ui/UiMenu.vue'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import { t } from '../../core/terms.ts'
import { gioPhut } from '../dich-vu/trang-thai.ts'
import { LY_DO, daCho, duocBaoVang, tongCho } from './hang-cho.ts'
import type { HangCho } from '../../../../server/dich-vu/types.ts'
import type { TaskDetailResponse } from '../../../../server/requests/types.ts'

// The called task as GET /api/tasks/:id gives it: what was submitted (masked where personal) and this step's fields.
export type ViecGoi = Pick<TaskDetailResponse, 'id' | 'details'> & { form: FormFieldView[] }
// What came of the last action, by its number.
export type KetQua = { cau: string; loi?: boolean }
type Hop = '' | 'vang' | 'chuyen' | 'uu-tien' | 'doi-chieu'

const props = defineProps({
  hang: { type: Object as PropType<HangCho>, required: true },
  quay: { type: String, default: '' },
  viec: { type: Object as PropType<ViecGoi | null>, default: null },
  viecLoi: { type: String, default: '' }, // why the data of the number did not load
  ketQua: { type: Object as PropType<KetQua | null>, default: null },
  roles: { type: Array as PropType<RoleCatalogItem[] | null>, default: null },
  busy: String,
})
const emit = defineEmits<{ 'dat-quay': [ten: string]; goi: []; xong: [values: Record<string, string>, tiep: boolean]; 'tai-viec': []; 'goi-lai': []; vang: []; 'tra-ve': []; chuyen: [nhom: string]; 'uu-tien': [lyDo: string]; 'doi-chieu': [so: string] }>()

const goi = computed(() => props.hang.dangGoi)
const oNhap = computed(() => props.viec?.form.filter((f) => f.writable) ?? [])
const tenQuay = ref('')
const thieuTen = ref(false)
function luuQuay(): void {
  if (tenQuay.value.trim()) return emit('dat-quay', tenQuay.value)
  thieuTen.value = true
  globalThis.document?.getElementById('hc-quay')?.focus()
}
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

const ten = (g: { so: string | null; tieuDe: string }): string => g.so ?? `“${g.tieuDe}”`
const tiep = computed(() => props.hang.cho[0])
// "Xong" waits for the form: without it nobody knows what this step asks for.
const fields = ref<{ validate(): boolean } | null>(null)
function xong(goiTiep: boolean): void {
  if (props.busy || !props.viec || (oNhap.value.length && !fields.value?.validate())) return
  emit('xong', wireValues(oNhap.value, giaTri.value) as Record<string, string>, goiTiep)
}
type Khac = 'tra-ve' | 'chuyen' | 'uu-tien'
const khac = computed((): MenuItem<Khac>[] => [{ id: 'tra-ve', label: 'Trả về hàng' }, ...(goi.value?.chuyenToi.length ? [{ id: 'chuyen' as const, label: 'Chuyển sang nơi khác' }] : []), ...(goi.value?.uuTien ? [] : [{ id: 'uu-tien' as const, label: 'Đánh dấu ưu tiên' }])])
const chonKhac = (id: Khac): void => { if (id === 'tra-ve') emit('tra-ve'); else mo(id) }
</script>

<template>
  <UiPanel v-if="!quay" :title="`Bạn đang ngồi ở ${t('quay')} nào?`" description="Tên này hiện trên màn hình sảnh và trên điện thoại của người được gọi.">
    <form class="flex flex-col items-start gap-3" @submit.prevent="luuQuay">
      <UiField id="hc-quay" v-slot="{ attrs }" :label="`Tên ${t('quay')}`" hint="Ví dụ: Quầy 3" :error="thieuTen && !tenQuay.trim() ? `Gõ tên ${t('quay')} để bắt đầu gọi số.` : ''"><input id="hc-quay" v-model="tenQuay" v-bind="attrs" maxlength="40" :class="input" /></UiField>
      <UiButton type="submit" variant="primary">Lưu</UiButton>
    </form>
  </UiPanel>
  <div v-else class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <p><strong class="font-semibold">{{ quay }}</strong> · <span class="text-steel">{{ tongCho(hang) ? `${tongCho(hang)} người đang chờ` : 'Chưa có ai chờ' }}</span></p>
      <!-- In a line that is always there: the buttons below stay under the pointer from one number to the next. -->
      <p id="ket-qua" role="status" class="font-semibold text-green sm:ml-3">{{ ketQua && !ketQua.loi ? ketQua.cau : '' }}</p>
      <UiButton v-if="!goi" id="doi-quay" variant="quiet" class="ml-1" @click="emit('dat-quay', '')">Đổi {{ t('quay') }}</UiButton>
    </div>
    <UiAlert v-if="ketQua?.loi" tone="error">{{ ketQua.cau }}</UiAlert>

    <div class="grid items-start gap-4 lg:grid-cols-3">
      <UiPanel v-if="goi" class="lg:col-span-2">
        <div class="flex flex-col gap-5">
          <div class="flex flex-col gap-1">
            <p class="text-small text-steel">Đang phục vụ · {{ goi.buoc }}</p>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 id="so-dang-goi" tabindex="-1" class="font-display font-bold wrap-anywhere tabular-nums focus:outline-none" :class="goi.so ? 'text-hero' : 'text-page'" data-so>{{ goi.so ?? goi.tieuDe }}</h2>
              <UiBadge v-if="goi.uuTien" tone="wait">Ưu tiên</UiBadge>
              <span role="status"><UiBadge v-if="goi.doiChieu" :tone="goi.doiChieu === 'khop' ? 'good' : 'bad'">{{ goi.doiChieu === 'khop' ? 'Căn cước khớp' : 'Căn cước không khớp' }}</UiBadge></span>
            </div>
            <p class="text-small text-fog">Gọi lúc {{ gioPhut(goi.goiLuc) }}{{ goi.goiLai ? `, đã gọi lại ${goi.goiLai} lần` : '' }}</p>
          </div>
          <dl v-if="viec?.details.length" class="grid gap-x-4 gap-y-1 text-title sm:grid-cols-label-value">
            <template v-for="d in viec.details" :key="d.id"><dt class="text-fog">{{ d.name }}</dt><dd class="font-semibold wrap-anywhere">{{ d.value }}</dd></template>
          </dl>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton :disabled="!!busy" @click="emit('goi-lai')">Gọi lại</UiButton>
            <UiButton v-if="goi.coPhieu" :disabled="!!busy" @click="mo('doi-chieu')">Đối chiếu căn cước</UiButton>
            <UiButton v-if="duocBaoVang(goi)" :disabled="!!busy" @click="mo('vang')">Không đến</UiButton>
            <UiMenu id="viec-khac" :label="`Việc khác với ${ten(goi)}`" :items="khac" :disabled="!!busy" @pick="chonKhac" />
          </div>
          <UiAlert v-if="viecLoi" tone="error"><p>Chưa tải được thông tin của số này: {{ viecLoi }}</p><template #action><UiButton size="sm" @click="emit('tai-viec')">Thử lại</UiButton></template></UiAlert>
          <p v-else-if="!viec" role="status" class="text-fog">Đang tải thông tin của số này…</p>
          <div v-else-if="oNhap.length" class="grid gap-4 border-t border-ash pt-5 md:grid-cols-2"><Fields ref="fields" v-model="giaTri" :fields="oNhap" :task="viec.id" /></div>
        </div>
        <template #footer>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton id="xong" variant="primary" :disabled="!!busy || !viec" @click="xong(false)">Xong</UiButton>
            <UiButton v-if="tiep" id="xong-goi" wrap :disabled="!!busy || !viec" @click="xong(true)">Xong và gọi {{ ten(tiep) }}</UiButton>
          </div>
        </template>
      </UiPanel>

      <UiPanel v-else class="lg:col-span-2">
        <div v-if="tiep" class="flex flex-wrap items-center gap-4 py-4">
          <UiButton id="goi-so" variant="primary" wrap class="min-h-16! px-8! text-heading!" :disabled="!!busy" @click="emit('goi')">Gọi {{ ten(tiep) }}</UiButton>
          <UiBadge v-if="tiep.uuTien" tone="wait">Ưu tiên</UiBadge>
          <span class="text-small text-steel">{{ daCho(tiep.taoLuc) }}</span>
        </div>
        <UiEmpty v-else icon="megaphone" title="Chưa có ai chờ" text="Khi có người lấy số, nút gọi hiện ở đây." />
      </UiPanel>

      <UiPanel v-if="hang.cho.length" title="Sắp tới lượt" flush>
        <p v-if="hang.nhom.length > 1" class="px-4.5 pb-2 text-small text-steel">{{ hang.nhom.map((g) => `${roleName(g.ma, roles)}: ${g.cho}`).join(' · ') }}</p>
        <ol class="flex flex-col divide-y divide-ash">
          <li v-for="c in hang.cho" :key="(c.so ?? c.tieuDe) + c.taoLuc" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4.5 py-2.5 text-body">
            <span class="min-w-0 font-semibold wrap-anywhere tabular-nums">{{ c.so ?? c.tieuDe }}</span>
            <UiBadge v-if="c.uuTien" tone="wait">Ưu tiên</UiBadge>
            <time class="ml-auto text-small text-fog tabular-nums" :datetime="c.taoLuc" :title="`Lấy số lúc ${gioPhut(c.taoLuc)}`">{{ daCho(c.taoLuc) }}</time>
          </li>
        </ol>
      </UiPanel>
    </div>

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
