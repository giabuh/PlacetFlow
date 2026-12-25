<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One row of steps: a card each, the steps of one answer or case set in under it, and "Thêm bước" where the ways go on. -->
<script setup lang="ts">
import { computed, inject, type PropType } from 'vue'
import { T } from '../../../core/terms.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
import UiDisclosure from '../../../ui/UiDisclosure.vue'
import UiIconButton from '../../../ui/UiIconButton.vue'
import { flatSteps, joinOf, mainPort, type StepItem, type StepWay } from '../model/step-list.ts'
import { withJoins } from '../model/step-ops.ts'
import { caseOf, questionOf, wayThen, wayWhen } from '../model/step-view.ts'
import type { FreePort } from '../model/insert.ts'
import type { ApprovalNode, CanvasFinding } from '../model/types.ts'
import AddStep from './AddStep.vue'
import FindingActions from './FindingActions.vue'
import StepEditor from './StepEditor.vue'
import { STEPS, type StepEditorRef } from './steps-context.ts'

// under: the case this row belongs to, '' for the row every case passes.
const props = defineProps({ row: { type: Array as PropType<StepItem[]>, required: true }, under: { type: String, default: '' } })
const ctx = inject(STEPS)!
const nodeOf = (id: string) => ctx.props.graph.nodes.find((n) => n.id === id)!
const sayOf = (id: string) => ctx.said.value.get(id)!
const whenOf = (id: string, port: string) => wayWhen(sayOf(id).ways.find((w) => w.port === port)?.when ?? port)
const then = (id: string, w: StepWay) => wayThen(ctx.props.graph, ctx.numbers.value, id, w.target)
const taken = computed(() => ctx.props.graph.nodes.filter((n) => n.kind === 'issue' || n.kind === 'issueTask').map(() => 'issue'))
const mine = (id: string): CanvasFinding[] => ctx.asked.value.filter((f) => f.node === id)
const several = (item: StepItem, port: string) => item.ways.filter((w) => w.port === port).length > 1

// Where a new step goes after a card: into every way that falls to the next card, or at the end of the row into the way that goes on.
function gapOf(i: number): FreePort[] {
  const item = props.row[i]!
  const next = props.row[i + 1]?.id
  const main = mainPort(nodeOf(item.id)) ?? item.ways[0]?.port
  if (!next) return item.ways.some((w) => w.port === main && w.to !== 'inside') && trails(item) ? [{ source: item.id, port: main! }] : []
  const ways = flatSteps([item]).flatMap((s) => s.ways.filter((w) => w.to === 'next' && w.target === next).map((w) => ({ source: s.id, port: w.port })))
  return ways.sort((a, b) => Number(b.source === item.id && b.port === main) - Number(a.source === item.id && a.port === main))
}
// Where cases part, the new step is for all of them together; below any other card it is for whoever comes that way.
const splits = (item: StepItem) => ['branch', 'plugin'].includes(nodeOf(item.id).kind)
function gap(i: number): { id: string; ways: FreePort[]; where: string } | null {
  const item = props.row[i]!, join = splits(item) ? joinOf(ctx.props.graph, item) : null
  if (join) return { id: `add-${item.id}-all`, ways: join.ways, where: `${join.all ? 'mọi trường hợp' : 'các trường hợp còn đi tiếp'}${props.under ? ` trong ${props.under}` : ''}` }
  const ways = gapOf(i)
  if (!ways.length) return null
  // Steps stand inside the refusal just above: the row goes on after an approval.
  const beside = !props.under && !splits(item) && item.ways.some((w) => w.to === 'inside') ? caseOf(whenOf(item.id, ways[0]!.port)) : ''
  return { id: `add-${ways[0]!.source}-${ways[0]!.port}`, ways, where: props.under || beside }
}
const trailing = (i: number, w: StepWay): boolean => i === props.row.length - 1 && gapOf(i)[0]?.port === w.port
// A step sent back to its sender goes where it came from: nothing is added after it.
const trails = (item: StepItem) => !['branch', 'revise'].includes(nodeOf(item.id).kind)
// The lines on a card. A single way on needs none: the next card, or the line under the last one, says it.
const lines = (item: StepItem, i: number) => item.ways.filter((w) => w.to !== 'inside' && (w.port !== 'out' || w.to === 'open' || (w.to === 'step' && (i < props.row.length - 1 || !trails(item)))))
const canAdd = (item: StepItem, i: number, w: StepWay) => !ctx.props.readonly && nodeOf(item.id).kind !== 'revise' && !several(item, w.port) && !trailing(i, w) && (w.to !== 'next' || nodeOf(item.id).kind === 'branch')
// A jump over other cards, or one answer to several places: the list only says it.
const drawn = (item: StepItem, w: StepWay) => several(item, w.port) || (w.to === 'step' && ctx.numbers.value.get(w.target!)! > ctx.numbers.value.get(item.id)!)
const mayReturn = (id: string) => { const n = nodeOf(id); return n.kind === 'approval' && !n.props.decisions.includes('bo-sung') }
function allowReturn(id: string) {
  const n = nodeOf(id) as ApprovalNode
  ctx.ops(withJoins(ctx.props.graph, [{ op: 'setProps', id, path: 'props.decisions', value: [...n.props.decisions, 'bo-sung'] }]))
}
// The open editor shows the fields and the rules itself; only what a lookup is for stands nowhere else.
const SHOWN = 3
const closed = (id: string) => ctx.props.readonly || ctx.props.opened !== id
const flip = (key: string) => { ctx.adding.value = ctx.adding.value === key ? null : key }
const hold = (el: unknown) => { ctx.editor.value = el as StepEditorRef | null }
const last = (item: StepItem) => item.ways.find((w) => w.port === (mainPort(nodeOf(item.id)) ?? w.port))
</script>

<template>
  <ol class="flex min-w-0 flex-col gap-2">
    <li v-for="(item, i) in row" :key="item.id" class="flex min-w-0 flex-col gap-2">
      <article :id="`step-${item.id}`" tabindex="-1" :aria-label="`Bước ${ctx.numbers.value.get(item.id)}. ${sayOf(item.id).name}`"
        class="flex min-w-0 scroll-m-6 flex-col gap-3 rounded-card border bg-canvas p-4 focus:outline-none" :class="ctx.props.opened === item.id ? 'border-blue' : 'border-ash'">
        <div class="flex min-w-0 items-start gap-3">
          <span class="grid size-7 shrink-0 place-items-center rounded-pill bg-paper text-small font-semibold text-slate" aria-hidden="true">{{ ctx.numbers.value.get(item.id) }}</span>
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 class="text-body font-semibold text-charcoal wrap-anywhere">{{ sayOf(item.id).name }}</h3>
            <p v-if="nodeOf(item.id).kind !== 'branch' && sayOf(item.id).text !== `${sayOf(item.id).name}.`" class="text-body text-slate wrap-anywhere">{{ sayOf(item.id).text }}</p>
            <p v-if="sayOf(item.id).detail && (closed(item.id) || nodeOf(item.id).kind === 'lookup')" class="text-small text-slate wrap-anywhere">{{ sayOf(item.id).detail }}</p>
            <template v-if="sayOf(item.id).rules.length && closed(item.id)">
              <ul class="mt-1 flex list-disc flex-col gap-1 pl-4 text-small text-slate wrap-anywhere"><li v-for="(r, k) in sayOf(item.id).rules.slice(0, SHOWN)" :key="k">{{ r }}</li></ul>
              <UiDisclosure v-if="sayOf(item.id).rules.length > SHOWN" :summary="`và ${sayOf(item.id).rules.length - SHOWN} quy tắc khác`">
                <ul class="flex list-disc flex-col gap-1 pl-4 text-small text-slate wrap-anywhere"><li v-for="(r, k) in sayOf(item.id).rules.slice(SHOWN)" :key="k">{{ r }}</li></ul>
              </UiDisclosure>
            </template>
          </div>
          <div v-if="!ctx.props.readonly" class="flex shrink-0 items-center gap-1">
            <UiIconButton v-if="nodeOf(item.id).kind !== 'start'" :id="`step-del-${item.id}`" icon="trash-2" size="sm" variant="danger" :label="`Xóa bước ${sayOf(item.id).name}`" @click="ctx.remove(item.id)" />
            <UiButton :id="`step-edit-${item.id}`" size="sm" :aria-expanded="ctx.props.opened === item.id" :aria-label="`${ctx.props.opened === item.id ? 'Thu gọn' : 'Sửa'} bước ${sayOf(item.id).name}`" @click="ctx.toggle(item.id)">{{ ctx.props.opened === item.id ? 'Thu gọn' : 'Sửa' }}</UiButton>
          </div>
        </div>
        <ul v-if="lines(item, i).length" class="flex min-w-0 flex-col gap-1 pl-10 text-body">
          <li v-for="(w, k) in lines(item, i)" :key="k" class="flex min-w-0 flex-wrap items-center gap-x-2">
            <span class="min-w-0 wrap-anywhere">{{ w.port === 'out' ? 'Xong bước này' : whenOf(item.id, w.port) }}: <b class="font-semibold" :class="w.to === 'open' ? 'text-amber' : 'text-charcoal'">{{ then(item.id, w) }}</b></span>
            <UiButton v-if="drawn(item, w) && !ctx.props.readonly" variant="quiet" size="sm" @click="ctx.drawing(item.id)">Sửa trong Sơ đồ</UiButton>
            <AddStep v-if="canAdd(item, i, w)" :id="`add-${item.id}-${w.port}`" :class="ctx.adding.value === `add-${item.id}-${w.port}` && 'w-full'" small :where="caseOf(whenOf(item.id, w.port)) + (under && ` trong ${under}`)" :taken="taken"
              :open="ctx.adding.value === `add-${item.id}-${w.port}`" @toggle="flip(`add-${item.id}-${w.port}`)" @pick="ctx.add([{ source: item.id, port: w.port }], $event)" />
          </li>
        </ul>
        <!-- Under the editor while it is open, so an answer from the server moves nothing that is being typed in. -->
        <ul v-if="mine(item.id).length" class="flex min-w-0 flex-col gap-2 pl-10" :class="ctx.props.opened === item.id && 'order-last'">
          <li v-for="(f, k) in mine(item.id)" :key="k" class="flex min-w-0 flex-col items-start gap-1.5 text-body">
            <button v-if="!ctx.props.readonly" type="button" :data-ask="f.code" class="flex cursor-pointer items-start gap-2 text-left font-semibold hover:underline" :class="questionOf(f, ctx.props.graph, sayOf(item.id)).wrong ? 'text-red-deep' : 'text-amber'" @click="ctx.pick(f)">
              <UiIcon :name="questionOf(f, ctx.props.graph, sayOf(item.id)).wrong ? 'circle-alert' : 'triangle-alert'" class="mt-1 shrink-0" />
              <span class="min-w-0 wrap-anywhere">{{ questionOf(f, ctx.props.graph, sayOf(item.id)).text }}</span>
            </button>
            <p v-else class="text-amber">{{ questionOf(f, ctx.props.graph, sayOf(item.id)).text }}</p>
            <FindingActions v-if="!ctx.props.readonly" :id-prefix="`step-${item.id}-${k}`" :finding="f" :graph="ctx.props.graph" :user-roles="ctx.props.userRoles" :catalog="ctx.props.catalog" @fix="ctx.fix($event)" @ack="ctx.ack($event)" />
          </li>
        </ul>
        <UiButton v-if="!ctx.props.readonly && ctx.props.opened !== item.id && mayReturn(item.id)" :id="`step-return-${item.id}`" variant="quiet" size="sm" icon="plus" class="ml-10 self-start" @click="allowReturn(item.id)">Cho phép trả lại để sửa</UiButton>
        <div v-if="ctx.props.opened === item.id && !ctx.props.readonly" class="border-t border-ash pt-4 sm:pl-10">
          <StepEditor :ref="hold" :graph="ctx.props.graph" :node="nodeOf(item.id)" :catalog="ctx.props.catalog" :findings="mine(item.id)" :data-map="ctx.props.dataMap" :user-roles="ctx.props.userRoles" :ai-criteria="ctx.props.aiCriteria" @ops="ctx.ops($event)" />
        </div>
      </article>
      <div v-for="w in item.ways.filter((x) => x.to === 'inside')" :key="w.port" class="ml-4 flex min-w-0 flex-col gap-2 border-l-2 border-smoke pl-4 sm:ml-7">
        <p class="text-body font-semibold text-slate wrap-anywhere">{{ whenOf(item.id, w.port) }}:</p>
        <StepRow :row="w.steps" :under="caseOf(whenOf(item.id, w.port))" />
      </div>
      <template v-for="g in ctx.props.readonly ? [] : [gap(i)]" :key="g?.id">
        <AddStep v-if="g" :id="g.id" class="ml-4" :where="g.where" :taken="taken" :open="ctx.adding.value === g.id" @toggle="flip(g.id)" @pick="ctx.add(g.ways, $event)" />
      </template>
      <p v-if="i === row.length - 1 && last(item) && !['inside', 'open'].includes(last(item)!.to) && trails(item)" class="ml-4 flex items-center gap-2 text-body text-slate">
        <UiIcon :name="last(item)!.to === 'end' ? 'check' : 'arrow-right'" class="shrink-0 text-fog" />
        <span>{{ then(item.id, last(item)!).replace(/^./, (c) => c.toUpperCase()) }}<template v-if="nodeOf(last(item)!.target!).kind === 'revise'"> ({{ T('nguoiGui') }} sửa)</template></span>
      </p>
    </li>
  </ol>
</template>
