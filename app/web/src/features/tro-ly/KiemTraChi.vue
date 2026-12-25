<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the rules found about an amount somebody wants to spend: the verdict and its reasons, the budget after it, the price beside past ones. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { GoiYChiResult } from '../../../../server/tro-ly/types.ts'
import { gon } from './gon.ts'
import { budgetBar } from '../ekg/impact.ts'
import GoiYTroLy from './GoiYTroLy.vue'
import GiaDiem from './GiaDiem.vue'

const props = defineProps({ goiY: { type: Object as PropType<GoiYChiResult>, required: true } })
const n = computed(() => props.goiY.nganSach)
const bar = computed(() => n.value && budgetBar({ limit: n.value.han, approved: n.value.daDung, pending: n.value.dangCho ?? 0, amount: n.value.khoanNay }))
</script>

<template>
  <GoiYTroLy :goi-y="goiY">
    <template v-if="bar || goiY.gia" #hinh>
      <div v-if="n && bar" class="flex flex-col gap-1">
        <div class="flex h-3 overflow-hidden rounded-pill bg-paper" aria-hidden="true">
          <span class="bg-steel" :style="{ width: `${bar.approved}%` }"></span>
          <span class="bg-silver" :style="{ width: `${bar.pending}%` }"></span>
          <span :class="bar.over ? 'bg-red' : 'bg-blue'" :style="{ width: `${bar.amount}%` }"></span>
        </div>
        <p class="text-micro text-fog">Ngân sách: đã duyệt {{ gon(n.daDung) }}, khoản này {{ gon(n.khoanNay) }}, {{ n.con < 0 ? `vượt ${gon(-n.con)}` : `còn ${gon(n.con)}` }}{{ n.dangCho ? `; khoản khác đang chờ ${gon(n.dangCho)}` : '' }}</p>
      </div>
      <GiaDiem v-if="goiY.gia" :gia="goiY.gia" />
    </template>
  </GoiYTroLy>
</template>
