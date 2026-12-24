<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases of the application in the view the administrator chose, with a search. A list of every case has a chip for each state, whose
     counts are the application's figures, and under "Đang xử lý" a choice of step; one the administrator narrowed has the steps alone. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, reactive, ref, watch, type Component } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { debounce } from '../../../core/debounce.ts'
import UiButton from '../../../ui/UiButton.vue'
import UiEmpty from '../../../ui/UiEmpty.vue'
import UiFilterTabs from '../../../ui/UiFilterTabs.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { input } from '../../../ui/classes.ts'
import UiPager from '../../../ui/UiPager.vue'
import { LIST_AT, usePage, type ListAt } from '../context.ts'
import { useRecords } from '../records.ts'
import { findBlock, takesPlace } from '../shape.ts'
import { AUTO, chipsOf, columnsOf, inline, placeCode, readPlace, type Chip } from '../view.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'
import RecordList from './RecordList.vue'
import RecordTable from './RecordTable.vue'
import RecordBoard from './RecordBoard.vue'
import RecordCalendar from './RecordCalendar.vue'
import RecordGallery from './RecordGallery.vue'

const VIEWS: Record<string, Component> = { list: RecordList, table: RecordTable, board: RecordBoard, calendar: RecordCalendar, gallery: RecordGallery }
const SIZE: Record<string, number> = { gallery: 24, board: 200, calendar: 200 }
const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const view = computed(() => props.block.view && Object.hasOwn(VIEWS, props.block.view) ? props.block.view : 'list')
const size = computed(() => SIZE[view.value] ?? 20)

// The first list of a page keeps its place outside, so opening a case and coming back finds it again.
const outside = inject(LIST_AT, null)
const first = computed(() => findBlock(page.value.page.blocks, 'records')?.id === props.block.id)
const inside = reactive<ListAt>({})
const at = computed((): ListAt => outside && first.value ? outside.at.value : inside)
// Anything but turning the page starts at the first one again.
const put = (now: ListAt) => { const next = { trang: undefined, ...now }; if (outside && first.value) outside.put(next); else Object.assign(inside, next) }

const chips = computed(() => takesPlace(props.block))
const steps = computed(() => page.value.app.steps.filter((s) => !props.block.stages?.length || props.block.stages.includes(s.id)))
// The home page is where work is picked up: it opens on what waits, unless another block of it says so already.
const starts = computed((): Chip => page.value.page.kind === 'home' && page.value.app.waiting && !['board', 'calendar'].includes(view.value) && !findBlock(page.value.page.blocks, 'tasks') ? 'waiting' : 'all')
const place = computed(() => readPlace(at.value.buoc, page.value.app.steps) ?? { chip: chips.value ? starts.value : 'all' as const, stages: [] })
const query = computed(() => {
  const { chip, stages } = place.value
  if (!chips.value) return { scope: props.block.scope, stages: stages.length ? stages : props.block.stages }
  return chip === 'waiting' || chip === 'open' || chip === 'all' ? { scope: chip, stages: stages.length ? stages : undefined } : { scope: 'done' as const, stages: [chip] }
})
const offset = computed(() => (Math.max(1, Math.floor(Number(at.value.trang)) || 1) - 1) * size.value)
const turn = (to: number) => put({ trang: to > 1 ? String(to) : undefined })

const q = computed(() => at.value.tim ?? '')
const typed = ref(q.value)
const later = debounce(() => { const now = typed.value.trim(); if (now !== q.value) put({ tim: now }) }, 300)
watch(typed, later.schedule)
watch(q, (now) => { if (now !== typed.value.trim()) typed.value = now })
onBeforeUnmount(later.cancel)
const { found, error, loading, load } = useRecords(() => ({ ...query.value, q: q.value, limit: size.value, offset: offset.value }))
// The last case of the last page was finished: step back instead of showing an empty page.
watch(found, (f) => { if (f && !f.rows.length && f.total && offset.value) turn(Math.ceil(f.total / size.value)) })

const fields = computed(() => columnsOf(props.block.fields))
const tally = computed(() => found.value?.tally)
// A case the system works on stands on no step of the application; only a figure elsewhere asks for those alone.
const options = computed(() => [{ value: '', label: 'Tất cả các bước' }, ...steps.value.map((s) => ({ value: s.id, label: s.name })), ...(place.value.stages[0] === AUTO ? [{ value: AUTO, label: 'Đang xử lý tự động' }] : [])])
const none = computed(() => chips.value && !tally.value?.all) // not one case yet: nothing to narrow
const narrowed = computed(() => !!q.value || (!chips.value && !!place.value.stages.length))
const subject = computed(() => inline(page.value.app.subject))
const paged = computed(() => view.value !== 'board' && view.value !== 'calendar')
const EMPTY: Record<Chip, string> = { waiting: 'đang chờ bạn', open: 'đang xử lý', approved: 'đã hoàn thành', rejected: 'bị từ chối', cancelled: 'đã hủy', withdrawn: 'đã rút lại', all: '' }
const emptyTitle = computed(() => q.value ? `Không có ${subject.value} nào khớp “${q.value}”.` : narrowed.value ? `Không có ${subject.value} nào khớp.` : none.value || place.value.chip === 'all' ? `Chưa có ${subject.value} nào.`
  : `Không có ${subject.value} nào ${EMPTY[place.value.chip]}.`)
const clear = () => { typed.value = ''; put({ tim: '', ...(!chips.value && { buoc: undefined }) }) }
const open = (id: string) => page.value.data.act({ kind: found.value?.rows.find((r) => r.id === id)?.taskId ? 'task' : 'record', id })

// A figure opens this list, which can stand below others on the page.
const box = ref<HTMLElement | null>(null)
watch(() => first.value && outside?.at.value.buoc, async (now, before) => {
  if (!now || before !== undefined || page.value.page.blocks[0]?.id === props.block.id) return
  await nextTick()
  box.value?.scrollIntoView?.({ block: 'start' })
}, { immediate: true })
</script>

<template>
  <div ref="box" class="scroll-mt-below-topbar">
    <BlockCard :block="block" :title="chips && page.page.generated && page.page.kind === 'home' ? undefined : page.app.subject" flush>
      <div v-if="!none" class="flex flex-wrap items-center gap-x-2 gap-y-3 border-b border-ash px-4.5 py-3">
        <UiFilterTabs v-if="chips && tally" class="w-full" :label="`Lọc ${subject}`" :items="chipsOf(tally, place.chip)" :model-value="place.chip" @update:model-value="put({ buoc: placeCode({ chip: $event, stages: [] }) })" />
        <input v-model="typed" type="search" :aria-label="`Tìm ${subject}`" placeholder="Tìm theo tên hoặc nội dung" maxlength="100" :class="input" class="max-w-xs placeholder:text-steel!">
        <UiSelect v-if="steps.length > 1 && (!chips || place.chip === 'open')" :model-value="place.stages[0] ?? ''" aria-label="Lọc theo bước" class="w-full max-w-xs" :options="options"
          @update:model-value="(id: string) => put({ buoc: id || (chips ? placeCode({ chip: 'open', stages: [] }) : undefined) })" />
        <span v-if="found" role="status" class="ml-auto text-small text-steel tabular-nums">{{ loading ? 'Đang tải…' : `${found.total} ${subject}` }}</span>
      </div>
      <!-- The server counts, searches and filters only what it read, so an empty answer needs this too. -->
      <p v-if="found?.truncated" class="border-b border-ash px-4.5 py-2.5 text-small text-amber">Có rất nhiều {{ subject }}: danh sách, số đếm và ô tìm chỉ gồm những {{ subject }} mới nhất.</p>
      <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!found?.total && (none || narrowed || view !== 'board')" @retry="load">
        <template #empty>
          <UiEmpty :icon="q ? 'search' : 'file-text'" :title="emptyTitle" :text="none && page.app.canStart ? `Bấm “${page.app.create}” để bắt đầu.` : undefined">
            <template v-if="narrowed || (!none && place.chip !== 'all')" #action>
              <UiButton v-if="q && chips && place.chip !== 'all'" @click="put({ buoc: placeCode({ chip: 'all', stages: [] }), tim: q })">Tìm trong tất cả</UiButton>
              <UiButton v-if="narrowed" @click="clear">Xóa bộ lọc</UiButton>
              <UiButton v-else @click="put({ buoc: placeCode({ chip: 'all', stages: [] }) })">Xem tất cả {{ subject }}</UiButton>
            </template>
          </UiEmpty>
        </template>
        <component :is="VIEWS[view]" :found="found!" :fields="fields" :stages="query.stages" :searching="!!q" @open="open" />
        <p v-if="!paged && found!.total > found!.rows.length" class="border-t border-ash px-4.5 py-3 text-small text-amber">
          Danh sách quá dài nên chưa hiện hết. Hãy tìm theo tên hoặc lọc theo bước để thấy phần còn lại.
        </p>
        <UiPager v-if="paged && found!.total > size" class="border-t border-ash" :model-value="offset / size + 1" :pages="Math.ceil(found!.total / size)" :disabled="loading" :note="`${offset + 1}–${offset + found!.rows.length} trên ${found!.total}`" @update:model-value="turn" />
      </BlockState>
    </BlockCard>
  </div>
</template>
