<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the people of a staff or approval step may see of the case: everything entered so far, or a chosen list, grouped by the step it came from. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import { t } from '../../../core/terms.ts'
import { labelsFor } from '../model/label-ctx.ts'
import { readableAt, type ReadingNode } from '../model/reads.ts'
import type { CanvasCatalog, CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  node: { type: Object as PropType<ReadingNode>, required: true },
  catalog: { type: Object as PropType<CanvasCatalog>, required: true },
  highlight: Boolean,
})
const emit = defineEmits(['ops'])
const root = ref<HTMLElement | null>(null)
const allBox = ref<HTMLInputElement | null>(null)
const someBox = ref<HTMLInputElement | null>(null)
const reads = computed(() => props.node.props.reads)
const groups = computed(() => readableAt(props.graph, props.catalog, props.node.id))
const offered = computed(() => groups.value.flatMap((g) => g.fields.map((f) => f.id)))
// Chosen earlier but not offered here (any more): listed, so nothing is kept or dropped unseen.
const others = computed(() => (reads.value ?? []).filter((id) => !offered.value.includes(id)))
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
const shown = computed(() => [...groups.value, ...(others.value.length ? [{ id: 'others', name: 'Mục khác đang chọn', fields: others.value.map((id) => ({ id, name: labelOf.value(id) })) }] : [])])
const put = (value: string[]) => emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props.reads', value }])
const tick = (id: string, on: boolean) => put([...offered.value, ...others.value].filter((x) => (x === id ? on : reads.value!.includes(x))))
// Both buttons stay enabled, so pressing one with the keyboard never loses the focus.
const fill = (value: string[]) => { if (value.length !== reads.value!.length) put(value) }
// No rule at all is the absence of the key, and ops have no delete: the props are replaced without it.
function all() {
  const { reads: _drop, ...rest } = props.node.props
  emit('ops', [{ op: 'setProps', id: props.node.id, path: 'props', value: rest }])
}
defineExpose({
  focus() {
    root.value?.scrollIntoView?.({ block: 'center' })
    ;(reads.value ? someBox : allBox).value?.focus?.()
  },
})
</script>

<template>
  <fieldset ref="root" class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0" :class="highlight && 'rounded-card border! border-blue bg-blue-tint/35 p-3!'">
    <legend class="p-0 text-small font-medium">Người làm bước này xem được</legend>
    <label class="flex items-center gap-2 text-body">
      <input id="i-reads-all" ref="allBox" type="radio" name="i-reads" :data-autofocus="highlight && !reads ? '' : undefined" :checked="!reads" @change="all" />
      Tất cả thông tin đã có
    </label>
    <label class="flex items-center gap-2 text-body">
      <input id="i-reads-some" ref="someBox" type="radio" name="i-reads" :data-autofocus="highlight && reads ? '' : undefined" :checked="!!reads" :disabled="!reads && !offered.length" :aria-describedby="reads || !offered.length ? 'i-reads-hint' : undefined" @change="put(offered)" />
      Chỉ các mục đã chọn
    </label>
    <small v-if="!offered.length" id="i-reads-hint" class="text-micro text-fog">{{ `Nối bước này vào ${t('quyTrinh')} để chọn mục từ các bước trước.` }}</small>
    <small v-else-if="reads" id="i-reads-hint" class="text-micro text-fog">Mục do bước này tự nhập luôn hiện. Kết luận của AI, lý do kiểm tra và mức tác động được ẩn. Mục thêm vào sau cũng ẩn cho tới khi được chọn.</small>
    <div v-if="reads && shown.length" id="i-reads-list" class="flex min-w-0 flex-col gap-3 rounded-card border border-ash p-3">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span class="mr-auto text-small text-fog" aria-live="polite">Đã chọn {{ reads.length }} / {{ offered.length + others.length }} mục</span>
        <UiButton id="i-reads-each" variant="quiet" @click="fill([...offered, ...others])">Chọn hết</UiButton>
        <UiButton id="i-reads-none" variant="quiet" @click="fill([])">Bỏ hết</UiButton>
      </div>
      <fieldset v-for="g in shown" :key="g.id" class="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
        <legend class="mb-1 p-0 text-small font-semibold wrap-anywhere">{{ g.name }}</legend>
        <div class="grid gap-x-4 gap-y-1.5 md:grid-cols-2">
          <label v-for="f in g.fields" :key="f.id" class="flex min-w-0 items-start gap-2 text-body">
            <input :id="`i-read-${f.id}`" type="checkbox" class="mt-1 shrink-0" :checked="reads.includes(f.id)" @change="tick(f.id, ($event.target as HTMLInputElement).checked)" />
            <span class="min-w-0 wrap-anywhere">{{ f.name }}</span>
          </label>
        </div>
      </fieldset>
    </div>
  </fieldset>
</template>
