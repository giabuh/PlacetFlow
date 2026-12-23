<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The assistant's reading as a process line (spec AI làm giúp, K3+K4): one circle per step, joined by a track the colour
     line runs along to the step being worked on; a running circle pulses, a finished one fills with the colour of what it
     reads, the answer is the last circle. A circle opens what that step found, under the line. -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import { LOAI, nutCua, tienDo, type SuyLuanLoaiTone, type SuyLuanStep } from './suy-luan.ts'
import UiIcon from '../../ui/UiIcon.vue'

type RenderedStep = SuyLuanStep & { loai: string; trangThai: string }

const props = defineProps({ buoc: { type: Array as PropType<SuyLuanStep[]>, required: true }, xong: Boolean })
const td = computed(() => tienDo(props.buoc, props.xong) as { steps: RenderedStep[]; reached: number; fill: number })
const n = computed(() => td.value.steps.length)
// Theme tokens per colour of LOAI.
const TONE: Record<SuyLuanLoaiTone, { fill: string; ring: string; halo: string; chip: string }> = {
  violet: { fill: 'bg-violet border-violet text-canvas', ring: 'border-violet text-violet', halo: 'bg-violet', chip: 'border-violet text-violet' },
  green: { fill: 'bg-green border-green text-canvas', ring: 'border-green text-green', halo: 'bg-green', chip: 'border-green text-green' },
  blue: { fill: 'bg-blue border-blue text-canvas', ring: 'border-blue text-blue', halo: 'bg-blue', chip: 'border-blue text-blue-deep' },
  amber: { fill: 'bg-amber border-amber text-canvas', ring: 'border-amber text-amber', halo: 'bg-amber', chip: 'border-amber text-amber' },
  gold: { fill: 'bg-accent-500 border-accent-500 text-charcoal', ring: 'border-accent-500 text-charcoal', halo: 'bg-accent-500', chip: 'border-accent-500 text-charcoal' },
}
const ICON: Record<string, string> = { trang: 'layout-dashboard', viec_cho: 'list', hieu: 'sparkles', ngan_sach: 'banknote', tim_ho_so: 'search', xem: 'file-text', tong_hop: 'calculator', ly_do: 'rotate-ccw', viet: 'pencil', 'de-nghi': 'mail', 'ket-qua': 'star', khac: 'circle-check' }
const loai = (s: SuyLuanStep) => LOAI[s.loai!] ?? LOAI.khac
const tone = (s: SuyLuanStep) => TONE[loai(s).mau]
const circle = (s: SuyLuanStep) => (s.trangThai === 'loi' ? 'bg-red border-red text-canvas'
  : s.trangThai === 'xong' ? tone(s).fill
    : s.trangThai === 'dang' ? `bg-canvas ${tone(s).ring}` : 'bg-canvas border-ash text-silver')
const TRANG_THAI: Record<string, string> = { xong: 'xong', dang: 'đang làm', loi: 'chưa làm được', cho: 'chưa tới' }

// The step shown under the line: the one the person picked, else the latest that moved.
const chon = ref<string | null>(null)
const latest = computed(() => [...props.buoc].reverse().find((s) => s.trangThai !== 'cho')?.ma ?? null)
watch(() => props.buoc.length, (len) => { if (!len) chon.value = null })
const shown = computed(() => td.value.steps.find((s) => s.ma === (chon.value ?? latest.value)) ?? null)
</script>

<template>
  <div class="flex flex-col gap-4">
    <ol class="relative flex" aria-label="Các bước trợ lý đã làm">
      <!-- The track and the line, from the centre of the first circle to the centre of the last. -->
      <li class="absolute top-5 h-1 -translate-y-1/2 rounded-full bg-ash" :style="{ left: `${50 / n}%`, right: `${50 / n}%` }" aria-hidden="true">
        <span class="block h-full rounded-full bg-violet transition-all duration-700 ease-out" :style="{ width: `${td.fill}%` }"></span>
      </li>
      <li v-for="(s, k) in td.steps" :key="s.ma" class="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 px-1 text-center">
        <button type="button" class="relative flex size-10 cursor-pointer items-center justify-center rounded-full border-2 text-body font-semibold transition-all duration-500"
          :class="[circle(s), shown?.ma === s.ma ? 'scale-110 shadow-overlay' : '']" :aria-pressed="shown?.ma === s.ma"
          :aria-label="`Bước ${k + 1}: ${loai(s).nhan}, ${TRANG_THAI[s.trangThai] ?? s.trangThai}`" @click="chon = s.ma">
          <span v-if="s.trangThai === 'dang'" class="absolute inset-0 animate-ping rounded-full opacity-40" :class="tone(s).halo" aria-hidden="true"></span>
          <UiIcon :name="s.trangThai === 'loi' ? 'circle-alert' : ICON[s.loai] ?? ICON.khac" class="relative" />
        </button>
        <span class="max-w-full truncate text-micro font-semibold" :class="s.trangThai === 'cho' ? 'text-silver' : 'text-charcoal'" :title="s.nhan">{{ loai(s).nhan }}</span>
        <span v-if="s.chiTiet && s.ma !== 'hieu'" class="max-w-full truncate text-micro text-fog" :title="s.chiTiet">{{ s.chiTiet }}</span>
      </li>
    </ol>
    <div v-if="shown" class="flex flex-col gap-1.5 rounded-card border border-ash bg-paper-soft p-3" aria-live="polite">
      <p class="text-small"><span class="font-semibold">{{ loai(shown).nhan }}:</span> {{ shown.nhan }}<span v-if="shown.chiTiet" class="text-fog"> · {{ shown.chiTiet }}</span></p>
      <ul v-if="nutCua(shown, 6).hien.length" class="flex flex-wrap gap-1">
        <li v-for="d in nutCua(shown, 6).hien" :key="d.key" class="max-w-full truncate rounded-pill border bg-canvas px-2 py-0.5 text-micro font-medium" :class="tone(shown).chip" :title="d.nhan">{{ d.nhan }}</li>
        <li v-if="nutCua(shown, 6).them" class="px-1 text-micro text-fog">+{{ nutCua(shown, 6).them }}</li>
      </ul>
    </div>
  </div>
</template>
