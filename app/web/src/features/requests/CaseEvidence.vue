<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What stands beside a case to check it against, closed until it is wanted: the records of the departments, similar cases, the earlier
     questions, and the rest of what the organization's data says. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { HoiDapSimilarResponse, TaskImpactResponse } from '../../../../server/ekg/types.ts'
import type { RevisionEntry } from '../../../../server/requests/types.ts'
import type { UnitRegisters as Registers } from '../../../../server/registers/routes.ts'
import type { LinkedBlock } from '../../../../server/sources/types.ts'
import type { GoiYGia } from '../../../../server/tro-ly/types.ts'
import { date, dateTime, money } from '../../core/format.ts'
import { capitalize, T } from '../../core/terms.ts'
import { toneOf, type Tone } from '../../ui/status.ts'
import DauAi from '../../ui/DauAi.vue'
import NhanAiNgoai from '../../ui/NhanAiNgoai.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiPanel from '../../ui/UiPanel.vue'
import MiniGraph from '../ekg/MiniGraph.vue'
import { groupFactors } from '../ekg/impact.ts'
import { assistantHere, openAssistant } from '../tro-ly/ask.ts'
import GiaDiem from '../tro-ly/GiaDiem.vue'
import UnitRegisters from './UnitRegisters.vue'

const props = defineProps<{ linked: LinkedBlock[]; registers?: Registers | null; similar: HoiDapSimilarResponse | null; revisions: RevisionEntry[]; lastComment?: unknown; impact: TaskImpactResponse | null; rest: TaskImpactResponse['factors']; noun: string; ask?: boolean }>()
const SIMILAR_TONE: Record<string, Tone> = { approved: 'good', rejected: 'bad', pending: 'wait', returned: 'wait', other: 'neutral' }
// Only a search by meaning is shown, as the assistant's page facts expect.
const near = computed(() => (props.similar?.search === 'semantic' ? props.similar.items ?? [] : []))
const groups = computed(() => groupFactors(props.rest))
const long = (value: unknown) => String(value).length > 60
// The figures were read when the system checked the case, which it does again after each approval; the budget among the points is that of now.
const asOf = computed(() => `Số liệu lúc hệ thống kiểm tra ${props.noun} này, ${props.impact?.budget ? 'chưa gồm các khoản duyệt sau đó' : 'từ đó có thể đã thay đổi'}.`)
</script>

<template>
  <UiPanel v-if="linked.length || registers" title="Dữ liệu đối chiếu">
    <p v-if="linked.some((c) => c.found)" id="so-lieu-luc" class="mb-2 text-small text-fog">{{ asOf }}</p>
    <div v-for="c in linked" :id="`doi-chieu-${c.name}`" :key="c.name">
      <UiDisclosure v-if="c.found && c.fields?.length" :summary="`${c.source} · ${c.department}`">
        <dl class="grid grid-cols-2 gap-x-3 gap-y-2">
          <template v-for="(f, i) in c.fields" :key="i">
            <dt class="text-small text-fog" :class="long(f.value) && 'col-span-2'">{{ f.label }}</dt>
            <dd class="font-medium wrap-anywhere" :class="long(f.value) && 'col-span-2'">{{ f.value }}</dd>
          </template>
        </dl>
      </UiDisclosure>
      <div v-else class="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
        <span class="min-w-0 wrap-anywhere">{{ c.source }} · {{ c.department }}</span>
        <UiBadge :tone="toneOf('lookup', c.found)">{{ c.found ? 'Chưa chọn cột nào để hiện' : 'Không tìm thấy' }}</UiBadge>
      </div>
    </div>
    <UnitRegisters v-if="registers" :class="linked.length && 'mt-1.5'" :found="registers" />
  </UiPanel>

  <UiDisclosure v-if="near.length" id="mo-gan-giong" framed :summary="`${capitalize(noun)} tương tự (${near.length})`">
    <ul class="divide-y divide-ash">
      <li v-for="s in near" :id="`tien-le-${s.key}`" :key="s.key" class="flex flex-col gap-1 py-2.5">
        <span class="font-medium wrap-anywhere">{{ s.label }}</span>
        <span class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-small text-fog">
          <UiBadge :tone="SIMILAR_TONE[s.status as string] ?? 'neutral'">{{ s.statusLabel }}</UiBadge>
          <span>{{ money(s.amount) }}</span><span v-if="s.submittedAt">{{ date(s.submittedAt) }}</span>
        </span>
      </li>
    </ul>
  </UiDisclosure>

  <UiDisclosure v-if="revisions.length || lastComment" id="qua-trinh" framed :summary="revisions.length ? `Các lần bổ sung (${revisions.length})` : 'Ý kiến trước'">
    <p v-if="!revisions.length" class="wrap-anywhere">{{ lastComment }}</p>
    <article v-for="(r, i) in revisions" :key="i" class="border-t border-ash py-2.5 wrap-anywhere first:border-0">
      <p class="text-small text-fog">Lần {{ i + 1 }}<template v-if="r.at"> · {{ dateTime(r.at) }}</template></p>
      <p v-if="r.question || r.comment">Đã hỏi: {{ r.question || r.comment }}</p>
      <p v-if="r.reply" class="whitespace-pre-line">Trả lời: {{ r.reply }}</p>
      <p v-for="c in r.changes ?? []" :key="c.id">{{ c.name }}: {{ c.before || '(trống)' }} → {{ c.after || '(trống)' }}</p>
    </article>
  </UiDisclosure>

  <UiDisclosure v-if="impact" id="mo-yeu-to-khac" framed summary="Các số liệu khác">
    <div class="flex flex-col gap-4">
      <div v-if="impact.summary?.by === 'ai'" class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-1.5"><DauAi nhan="AI tóm tắt" /><NhanAiNgoai v-if="impact.summary.aiNgoai" /></div>
        <p class="wrap-anywhere">{{ impact.summary.text }}</p>
      </div>
      <GiaDiem v-if="impact.goiY?.gia" :gia="impact.goiY.gia as GoiYGia" />
      <section v-for="g in groups" :key="g.dimension">
        <h4 class="text-small font-semibold">{{ g.title }}</h4>
        <ul class="mt-1 flex flex-col gap-1 text-small text-steel"><li v-for="(f, k) in g.factors" :key="`${f.code}-${k}`" class="wrap-anywhere">{{ f.text }}</li></ul>
      </section>
      <UiDisclosure v-if="impact.graph?.nodes?.length" id="mo-do-thi" summary="Sơ đồ liên quan"><MiniGraph :graph="impact.graph" /></UiDisclosure>
      <p class="text-small text-fog">Số liệu chỉ để tham khảo, quyết định thuộc về bạn. {{ T('hoSo') }} và quyết định được lưu cùng những số này.</p>
    </div>
  </UiDisclosure>
  <UiButton v-if="ask && assistantHere" variant="quiet" icon="sparkles" class="self-start" @click="openAssistant">Hỏi thêm về {{ noun }} này</UiButton>
</template>
