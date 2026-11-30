<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Capability list and quick-approval condition card inside TroLyNoi.vue (fits both 384px compact and expanded chat panel). -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { KhaNangPayload } from '../../../../server/tro-ly/types.ts'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({
  k: { type: Object as PropType<KhaNangPayload>, required: true },
  disabled: Boolean,
})
const emit = defineEmits(['hanh-dong'])

const expanded = ref(false)
const ordered = computed(() => (Array.isArray(props.k.danhSach) && props.k.danhSach.length ? props.k.danhSach : null))
const limit = computed(() => (Number.isInteger(props.k.macDinh) && props.k.macDinh! > 0 ? props.k.macDinh! : (props.k.muc?.length ?? 0)))
const shown = computed(() => (expanded.value ? (props.k.muc ?? []) : (props.k.muc ?? []).slice(0, limit.value)))
const extra = computed(() => Math.max(0, (props.k.muc?.length ?? 0) - limit.value))
</script>

<template>
  <div class="flex flex-col gap-2">
    <template v-if="k.loai === 'dieu-kien-duyet-nhanh'">
      <ol class="flex list-decimal flex-col gap-1.5 pl-4 text-small text-charcoal">
        <li v-for="(d, idx) in k.dieuKien" :key="idx" class="wrap-anywhere">{{ d }}</li>
      </ol>
      <p v-if="k.ghiChuQuyen" class="text-micro text-fog">{{ k.ghiChuQuyen }}</p>
      <div v-if="k.nut?.length" class="flex flex-wrap gap-1.5 pt-0.5">
        <UiButton v-for="(b, bi) in k.nut" :key="bi" size="sm" variant="primary" :disabled="disabled" @click="emit('hanh-dong', b)">{{ b.nhan }}</UiButton>
      </div>
    </template>

    <template v-else-if="ordered">
      <ul class="flex flex-col gap-1.5">
        <template v-for="m in ordered" :key="m.id">
          <li v-if="m.duocDung !== false" class="flex flex-col gap-1 rounded-input border border-ash bg-paper-soft px-2.5 py-2">
            <p class="text-small font-semibold text-charcoal wrap-anywhere">{{ m.ten }}</p>
            <p class="text-small text-slate wrap-anywhere">{{ m.moTa }}</p>
            <p v-if="m.dieuKien" class="text-micro text-fog wrap-anywhere">{{ m.dieuKien }}</p>
            <div v-if="m.nut?.length" class="flex flex-wrap gap-1.5 pt-1">
              <UiButton v-for="(b, bi) in m.nut" :key="bi" size="sm" :variant="bi === 0 ? 'primary' : 'secondary'" :disabled="disabled" @click="emit('hanh-dong', b)">{{ b.nhan }}</UiButton>
            </div>
          </li>
          <li v-else class="rounded-input border border-amber/40 bg-amber-tint/50 px-2.5 py-2 text-micro text-charcoal wrap-anywhere">
            <span class="font-semibold text-amber">{{ m.ten }}:</span> {{ m.lyDo }}
          </li>
        </template>
      </ul>
    </template>

    <template v-else>
      <ul v-if="shown.length" class="flex flex-col gap-1.5">
        <li v-for="m in shown" :key="m.id" class="flex flex-col gap-1 rounded-input border border-ash bg-paper-soft px-2.5 py-2">
          <p class="text-small font-semibold text-charcoal wrap-anywhere">{{ m.ten }}</p>
          <p class="text-small text-slate wrap-anywhere">{{ m.moTa }}</p>
          <p v-if="m.dieuKien" class="text-micro text-fog wrap-anywhere">{{ m.dieuKien }}</p>
          <div v-if="m.nut?.length" class="flex flex-wrap gap-1.5 pt-1">
            <UiButton v-for="(b, bi) in m.nut" :key="bi" size="sm" :variant="bi === 0 ? 'primary' : 'secondary'" :disabled="disabled" @click="emit('hanh-dong', b)">{{ b.nhan }}</UiButton>
          </div>
        </li>
      </ul>

      <div v-if="extra > 0" class="flex">
        <button id="kn-xem-them" type="button" class="cursor-pointer rounded-pill border border-ash bg-paper px-2.5 py-1 text-micro font-medium text-blue hover:border-blue hover:bg-blue-tint" @click="expanded = !expanded">
          {{ expanded ? 'Thu gọn' : `Xem thêm ${extra} chức năng` }}
        </button>
      </div>

      <ul v-if="k.gioiHan?.length" class="flex flex-col gap-1 rounded-input border border-amber/40 bg-amber-tint/50 px-2.5 py-2 text-micro text-charcoal">
        <li v-for="g in k.gioiHan" :key="g.id" class="wrap-anywhere">
          <span class="font-semibold text-amber">{{ g.ten }}:</span> {{ g.lyDo }}
        </li>
      </ul>
    </template>
  </div>
</template>
