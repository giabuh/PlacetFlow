<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The public form (spec section 18.1): one column, a label above every field, an error under its own field shown on
     leaving it or on submit, one button that is never greyed out. The phone and the kiosk both mount this. -->
<script setup lang="ts">
import { computed, nextTick, reactive, watch, type PropType } from 'vue'
import { CHON, GOI_Y, LOI, NHAN, NUT, O } from './lop.ts'
import { demSo, giaTriGui, kiemTatCa, loiTruong } from './bieu-mau.ts'
import UiDate from '../../ui/UiDate.vue'
import type { TruongCongKhai } from '../../../../server/dich-vu/types.ts'

const props = defineProps({
  truong: { type: Array as PropType<TruongCongKhai[]>, required: true },
  nhanNut: { type: String, required: true },
  nhanDangGui: { type: String, required: true },
  dangGui: Boolean,
  loiMayChu: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
})
const emit = defineEmits<{ gui: [values: Record<string, string>] }>()

const giaTri = reactive<Record<string, string>>({})
// A field shows its own mistake once the person has left it or pressed the button, never on the first keystrokes.
const daRoi = reactive<Record<string, boolean>>({})
// A refusal of the server stays under its field until the person changes that field.
const daSua = reactive<Record<string, boolean>>({})
const trong = (o: Record<string, unknown>): void => { for (const k of Object.keys(o)) delete o[k] }
const oId = (t: TruongCongKhai): string => `cd-${t.id}`
const laSo = (t: TruongCongKhai): boolean => t.kieu === 'long' || t.caNhan?.chars === 'digits'
const nhieu = (t: TruongCongKhai): boolean => (t.giaTri?.length ?? 0) > 6
const loiCua = (t: TruongCongKhai): string => (daRoi[t.id] ? loiTruong(t, giaTri[t.id] ?? '') : null) ?? (daSua[t.id] ? '' : props.loiMayChu[t.id] ?? '')
const moTa = (t: TruongCongKhai): string | undefined => [t.goiY && `${oId(t)}-goi-y`, loiCua(t) && `${oId(t)}-loi`].filter(Boolean).join(' ') || undefined
const coCanCuoc = computed(() => props.truong.some((t) => t.caNhan?.kind === 'cccd'))
const toi = (id: string): void => { document.getElementById(id)?.focus() }

watch(() => props.truong, (ds) => { for (const t of ds) giaTri[t.id] ??= '' }, { immediate: true })
watch(() => props.loiMayChu, (loi) => {
  trong(daSua)
  const dau = props.truong.find((t) => loi[t.id])
  if (dau) void nextTick(() => toi(oId(dau)))
})

function gui(): void {
  if (props.dangGui) return
  for (const t of props.truong) daRoi[t.id] = true
  const loi = kiemTatCa(props.truong, giaTri)
  const dau = props.truong.find((t) => loi[t.id])
  if (dau) return toi(oId(dau))
  emit('gui', giaTriGui(props.truong, giaTri))
}

// The kiosk empties the form for the next person.
function xoa(): void {
  for (const t of props.truong) giaTri[t.id] = ''
  trong(daRoi)
  trong(daSua)
}
defineExpose({ xoa })
</script>

<template>
  <form novalidate class="flex flex-col gap-5" @submit.prevent="gui">
    <template v-for="t in truong" :key="t.id">
      <fieldset v-if="t.kieu === 'enum' && !nhieu(t)" class="flex flex-col gap-3" :aria-describedby="moTa(t)">
        <legend :class="NHAN" class="mb-1.5">{{ t.ten }}<span v-if="!t.batBuoc" :class="GOI_Y"> (không bắt buộc)</span></legend>
        <p v-if="t.goiY" :id="`${oId(t)}-goi-y`" :class="GOI_Y">{{ t.goiY }}</p>
        <label v-for="(g, i) in t.giaTri" :key="g.id" :class="CHON">
          <input :id="i === 0 ? oId(t) : undefined" v-model="giaTri[t.id]" type="radio" :name="oId(t)" :value="g.id" class="size-6 shrink-0" @change="(daRoi[t.id] = true, daSua[t.id] = true)" />
          <span>{{ g.ten }}</span>
        </label>
        <p v-if="loiCua(t)" :id="`${oId(t)}-loi`" role="alert" :class="LOI">{{ loiCua(t) }}</p>
      </fieldset>
      <div v-else class="flex flex-col gap-1.5">
        <label :for="oId(t)" :class="NHAN">{{ t.ten }}<span v-if="!t.batBuoc" :class="GOI_Y"> (không bắt buộc)</span></label>
        <p v-if="t.goiY" :id="`${oId(t)}-goi-y`" :class="GOI_Y">{{ t.goiY }}</p>
        <select v-if="t.kieu === 'enum'" :id="oId(t)" v-model="giaTri[t.id]" :class="O" :aria-invalid="loiCua(t) ? 'true' : undefined" :aria-describedby="moTa(t)" @change="(daRoi[t.id] = true, daSua[t.id] = true)">
          <option value="">Chọn…</option>
          <option v-for="g in t.giaTri" :key="g.id" :value="g.id">{{ g.ten }}</option>
        </select>
        <UiDate v-else-if="t.kieu === 'date'" :id="oId(t)" v-model="giaTri[t.id]" :look="O" :aria-invalid="loiCua(t) ? 'true' : undefined" :aria-describedby="moTa(t)" @blur="daRoi[t.id] = true" @input="daSua[t.id] = true" />
        <input v-else :id="oId(t)" v-model="giaTri[t.id]" type="text" :inputmode="laSo(t) ? 'numeric' : undefined" autocomplete="off" spellcheck="false" :class="O"
          :aria-invalid="loiCua(t) ? 'true' : undefined" :aria-describedby="moTa(t)" @blur="daRoi[t.id] = true" @input="daSua[t.id] = true" />
        <p v-if="demSo(t, giaTri[t.id] ?? '')" :class="GOI_Y">{{ demSo(t, giaTri[t.id] ?? '')!.co }}/{{ demSo(t, giaTri[t.id] ?? '')!.can }} số</p>
        <p v-if="loiCua(t)" :id="`${oId(t)}-loi`" role="alert" :class="LOI">{{ loiCua(t) }}</p>
      </div>
    </template>
    <p v-if="coCanCuoc" :class="GOI_Y">Số căn cước dùng để gọi đúng người tại quầy, và để mỗi người lấy một số trong ngày.</p>
    <!-- A refusal that is not about one field sits right above the button. -->
    <slot />
    <button type="submit" :class="NUT" :aria-busy="dangGui ? 'true' : undefined">{{ dangGui ? nhanDangGui : nhanNut }}</button>
  </form>
</template>
