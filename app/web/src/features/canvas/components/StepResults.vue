<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Khi có kết quả", below the steps: each result of the process and the groups that are told of it (D62). -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import { roleLabel } from '../../../../../server/canvas/labels.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiIcon from '../../../ui/UiIcon.vue'
import ToldGroups from '../forms/ToldGroups.vue'
import { labelCtx } from '../model/label-ctx.ts'
import type { EndNode } from '../model/types.ts'
import { STEPS } from './steps-context.ts'

const ctx = inject(STEPS)!
const NAME = { approved: 'Được duyệt', rejected: 'Bị từ chối' }
const ends = computed(() => {
  const lc = labelCtx(ctx.props.catalog)
  return ctx.props.graph.nodes.filter((n): n is EndNode => n.kind === 'end').map((node) => ({ node, name: [NAME[node.props.outcome], node.name.trim()].filter((x, i, all) => x && all.indexOf(x) === i).join(': '),
    told: (node.props.tell ?? []).map((g) => roleLabel(lc, g)).join(', '), problems: ctx.asked.value.filter((f) => f.node === node.id) }))
})
const verb = (e: { node: EndNode; told: string }) => (ctx.props.opened === e.node.id ? 'Thu gọn' : e.told ? 'Sửa' : 'Báo cho')
const form = ref<InstanceType<typeof ToldGroups>[] | null>(null)
// Opened from a search or from what is left to do: the keyboard goes to the choice.
watch(() => ctx.props.opened, async (id) => { if (!ends.value.some((e) => e.node.id === id)) return; await nextTick(); form.value?.[0]?.focusFirst() })
</script>

<template>
  <section v-if="ends.length" aria-labelledby="steps-results" class="flex min-w-0 flex-col gap-2">
    <h3 id="steps-results" class="text-title font-semibold">Khi có kết quả</h3>
    <ul class="flex min-w-0 flex-col divide-y divide-ash rounded-card border border-ash bg-canvas">
      <li v-for="e in ends" :id="`step-${e.node.id}`" :key="e.node.id" tabindex="-1" class="flex min-w-0 scroll-m-6 flex-col gap-3 p-4 focus:outline-none">
        <div class="flex min-w-0 items-start gap-3">
          <div class="min-w-0 flex-1 wrap-anywhere">
            <h4 class="text-body font-semibold text-charcoal">{{ e.name }}</h4>
            <p class="text-body text-slate">{{ e.told ? `Báo cho ${e.told}.` : 'Chưa báo cho nhóm nào.' }}</p>
          </div>
          <UiButton v-if="!ctx.props.readonly" :id="`tell-edit-${e.node.id}`" size="sm" class="shrink-0" :aria-expanded="ctx.props.opened === e.node.id" :aria-label="`${verb(e)} khi ${e.name}`" @click="ctx.toggle(e.node.id)">{{ verb(e) }}</UiButton>
        </div>
        <template v-if="!ctx.props.readonly">
          <!-- Above what is said about it: the server's answer comes a moment later and must move nothing that is being pressed or typed in. -->
          <ToldGroups v-if="ctx.props.opened === e.node.id" ref="form" :node="e.node" :catalog="ctx.props.catalog" @ops="ctx.ops" />
          <p v-for="(f, i) in e.problems" :key="i" class="flex items-start gap-2 text-body text-amber"><UiIcon name="triangle-alert" class="mt-1 shrink-0" />{{ f.message }}</p>
        </template>
      </li>
    </ul>
  </section>
</template>
