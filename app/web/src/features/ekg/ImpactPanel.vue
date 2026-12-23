<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Tác động nếu duyệt" beside a review: the level, the summary (worded by the AI or the fixed sentence, and labelled so),
     the budget bar, the factors by dimension and the small graph; choosing a factor lights its evidence in the graph. -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import type { HoiDapSimilarResponse, ImpactBudget, ImpactFactor, NarrateResult, TaskImpactResponse } from '../../../../server/ekg/types.ts'
import { IMPACT_LABEL, toneOf } from '../../ui/status.ts'
import { date, dateTime, money } from '../../core/format.ts'
import { T, t } from '../../core/terms.ts'
import { budgetBar, groupFactors, lit, pathText, stale } from './impact.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import MiniGraph from './MiniGraph.vue'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'

const props = defineProps({ impact: Object as PropType<TaskImpactResponse | null>, error: String, loading: Boolean, similar: Object as PropType<HoiDapSimilarResponse | null> })
const STRIPE: Record<string, string> = { good: 'border-l-green', wait: 'border-l-amber', bad: 'border-l-red', neutral: 'border-l-smoke' }
const levelTone = (level: string | null | undefined) => (level ? toneOf('impact', level) : 'neutral')
const levelText = (level: string | null | undefined) => (level ? IMPACT_LABEL[level] : 'Chưa đủ dữ liệu')
const SIMILAR_TONE: Record<string, string> = { approved: 'good', rejected: 'bad', pending: 'wait', returned: 'wait', other: 'neutral' }
const chosen = ref<ImpactFactor | null>(null)
const showGraph = ref(false)
watch(() => props.impact, () => { chosen.value = null })
const bar = computed(() => budgetBar(props.impact?.budget))
const groups = computed(() => groupFactors(props.impact?.factors ?? []))
const old = computed(() => !!props.impact && stale(props.impact.syncedAt))
</script>

<template>
  <UiPanel id="tac-dong" title="Tác động nếu duyệt" :class="`border-l-3 ${STRIPE[levelTone(impact?.level)]}`">
    <template v-if="impact && !loading" #actions><UiBadge :tone="levelTone(impact.level)">{{ levelText(impact.level) }}</UiBadge></template>
    <p v-if="loading" class="text-steel">Đang tính tác động…</p>
    <p v-else-if="error" class="text-steel">{{ error }}</p>
    <div v-else-if="impact" class="flex flex-col gap-4">
      <div>
        <div v-if="(impact.summary as NarrateResult).by === 'ai'" class="flex flex-wrap items-center gap-1.5">
          <DauAi nhan="AI tóm tắt" />
          <NhanAiNgoai v-if="(impact.summary as NarrateResult).aiNgoai" />
        </div>
        <p class="wrap-anywhere">{{ (impact.summary as NarrateResult).text }}</p>
        <small class="mt-1 block text-micro text-fog">
          {{ (impact.summary as NarrateResult).by === 'ai' ? 'AI viết từ các yếu tố bên dưới; mọi con số đã được đối chiếu.' : 'Câu mẫu từ yếu tố cao nhất.' }}
          Mức tác động chỉ để tham khảo, quyết định thuộc về bạn.
        </small>
      </div>
      <section v-if="bar" id="tac-dong-ngan-sach" aria-labelledby="h-impact-budget">
        <h4 id="h-impact-budget" class="text-small font-medium">Ngân sách nếu duyệt</h4>
        <div class="relative mt-1.5 flex h-3 overflow-hidden rounded-full bg-paper" role="img"
          :aria-label="`Đã duyệt ${money((impact.budget as ImpactBudget).approved)}, ${t('hoSo')} này ${money((impact.budget as ImpactBudget).amount)}, các đề nghị khác đang chờ ${money((impact.budget as ImpactBudget).pending)}, hạn mức ${money((impact.budget as ImpactBudget).limit)}`">
          <span class="bg-steel" :style="{ width: `${bar.approved}%` }"></span>
          <span :class="bar.over ? 'bg-red' : 'bg-blue'" :style="{ width: `${bar.amount}%` }"></span>
          <span class="bg-silver" :style="{ width: `${bar.pending}%` }"></span>
          <span v-if="bar.limitAt < 100" class="absolute inset-y-0 w-0.5 bg-charcoal" :style="{ left: `${bar.limitAt}%` }"></span>
        </div>
        <p class="mt-1 text-micro text-fog">
          Đã duyệt {{ money((impact.budget as ImpactBudget).approved) }} · {{ t('hoSo') }} này {{ money((impact.budget as ImpactBudget).amount) }} / hạn mức {{ money((impact.budget as ImpactBudget).limit) }}
          <template v-if="Number.isFinite((impact.budget as ImpactBudget).remaining)"> · {{ (impact.budget as ImpactBudget).remaining < 0 ? `vượt ${money(-(impact.budget as ImpactBudget).remaining)}` : `còn lại ${money((impact.budget as ImpactBudget).remaining)}` }}</template>
          <template v-if="(impact.budget as ImpactBudget).runOut && (impact.budget as ImpactBudget).remaining > 0"> · hết vào khoảng {{ date((impact.budget as ImpactBudget).runOut) }} (cuối năm {{ date((impact.budget as ImpactBudget).yearEnd) }})</template>
          <template v-if="(impact.budget as ImpactBudget).pending"> · {{ t('deNghi') }} khác đang chờ {{ money((impact.budget as ImpactBudget).pending) }}</template>
        </p>
      </section>
      <section v-for="g in groups" :key="g.dimension" :aria-labelledby="`h-impact-${g.dimension}`">
        <h4 :id="`h-impact-${g.dimension}`" class="text-small font-medium">{{ g.title }}</h4>
        <ul class="mt-1.5 flex flex-col gap-2">
          <li v-for="(f, k) in g.factors" :key="`${f.code}-${k}`">
            <button type="button" class="flex w-full items-start gap-2 rounded-button border px-3 py-2 text-left"
              :class="chosen === f ? 'border-blue bg-blue-tint' : 'border-ash'" :aria-pressed="chosen === f" @click="chosen = chosen === f ? null : f">
              <UiBadge class="w-36! shrink-0 justify-center whitespace-nowrap" :tone="levelTone(f.level)">{{ levelText(f.level) }}</UiBadge>
              <span class="wrap-anywhere">{{ f.text }}</span>
            </button>
            <p v-if="chosen === f" class="mt-1 pl-3 text-micro text-steel wrap-anywhere">Căn cứ: {{ pathText(f.path) }}</p>
          </li>
        </ul>
      </section>
      <section v-if="similar?.search === 'semantic' && similar.items?.length" aria-labelledby="h-impact-similar">
        <h4 id="h-impact-similar" class="text-small font-medium">{{ T('deNghi') }} có nội dung gần giống</h4>
        <ul class="mt-1.5 flex flex-col gap-2">
          <li v-for="s in similar.items" :id="`tien-le-${s.key}`" :key="s.key" class="flex flex-col gap-1 rounded-button border border-ash px-3 py-2">
            <span class="wrap-anywhere">{{ s.label }}</span>
            <span class="flex flex-wrap items-center gap-2 text-micro text-fog">
              <UiBadge :tone="SIMILAR_TONE[s.status as string] ?? 'neutral'">{{ s.statusLabel }}</UiBadge>
              <span>{{ money(s.amount) }}</span>
              <span v-if="s.submittedAt">{{ date(s.submittedAt) }}</span>
              <span>giống {{ Math.round(s.similarity * 100) }}%</span>
            </span>
          </li>
        </ul>
      </section>
      <div class="flex flex-col gap-2">
        <div class="lg:hidden"><UiButton size="sm" :aria-expanded="showGraph" @click="showGraph = !showGraph">{{ showGraph ? 'Ẩn đồ thị' : 'Xem đồ thị' }}</UiButton></div>
        <div :class="showGraph ? '' : 'max-lg:hidden'"><MiniGraph :graph="impact.graph" :lit="[...lit(chosen)]" /></div>
      </div>
      <p class="text-micro" :class="old || impact.syncError ? 'text-amber' : 'text-fog'">
        <template v-if="!impact.syncedAt">Đồ thị tri thức chưa đồng bộ lần nào.</template>
        <template v-else>Đồ thị tri thức cập nhật lúc {{ dateTime(impact.syncedAt) }}<template v-if="old">; dữ liệu có thể chưa mới</template>.</template>
        <template v-if="impact.syncError"> Lần đồng bộ gần nhất bị lỗi.</template>
      </p>
    </div>
  </UiPanel>
</template>
