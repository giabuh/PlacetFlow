<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases of the application in the view the administrator chose, with a search and a filter by step. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type Component } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { debounce } from '../../../core/debounce.ts'
import UiButton from '../../../ui/UiButton.vue'
import { input } from '../../../ui/classes.ts'
import { usePage } from '../context.ts'
import { useRecords } from '../records.ts'
import { columnsOf, inline } from '../view.ts'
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
const typed = ref('')
const q = ref('')
const stage = ref('')
const offset = ref(0)
const later = debounce(() => { q.value = typed.value.trim() }, 300)
watch(typed, later.schedule)
onBeforeUnmount(later.cancel)
watch([q, stage, view], () => { offset.value = 0 }, { flush: 'sync' })
const { found, error, loading, load } = useRecords(() => ({ scope: props.block.scope, stages: stage.value ? [stage.value] : props.block.stages, q: q.value, limit: size.value, offset: offset.value }))
// The last case of the last page was finished: step back instead of showing an empty page.
watch(found, (f) => { if (f && !f.rows.length && f.total && offset.value) offset.value = Math.max(0, offset.value - size.value) })

const fields = computed(() => columnsOf(props.block.fields))
const steps = computed(() => page.value.app.steps.filter((s) => !props.block.stages?.length || props.block.stages.includes(s.id)))
const narrowed = computed(() => !!q.value || !!stage.value)
const subject = computed(() => inline(page.value.app.subject))
const paged = computed(() => view.value !== 'board' && view.value !== 'calendar')
const clear = () => { typed.value = ''; q.value = ''; stage.value = '' }
const open = (id: string) => page.value.data.act({ kind: 'record', id })
</script>

<template>
  <BlockCard :block="block" :title="page.app.subject" flush>
    <div class="flex flex-wrap items-center gap-2 border-b border-ash px-4.5 py-3">
      <input v-model="typed" type="search" :aria-label="`Tìm ${subject}`" placeholder="Tìm theo tên hoặc nội dung" maxlength="100" :class="input" class="max-w-xs placeholder:text-steel!">
      <select v-if="steps.length > 1" :value="stage" aria-label="Lọc theo bước" :class="input" class="max-w-xs" @change="stage = ($event.target as HTMLSelectElement).value">
        <option value="">Tất cả các bước</option>
        <option v-for="s in steps" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <span v-if="found" role="status" class="ml-auto text-small text-steel tabular-nums">{{ loading ? 'Đang tải…' : `${found.total} ${subject}` }}</span>
    </div>
    <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!found?.total && (narrowed || view !== 'board')"
      :empty-text="narrowed ? `Không có ${subject} nào khớp.` : `Chưa có ${subject} nào.`" @retry="load">
      <template #empty>
        <UiButton v-if="narrowed" size="sm" class="mt-3" @click="clear">Xóa bộ lọc</UiButton>
        <UiButton v-else-if="page.app.canStart && (block.scope ?? 'all') !== 'done'" size="sm" class="mt-3" @click="page.data.act({ kind: 'create' })">{{ page.app.create }}</UiButton>
      </template>
      <component :is="VIEWS[view]" :found="found!" :fields="fields" :stages="stage ? [stage] : block.stages" :searching="!!q" @open="open" />
      <p v-if="!paged && found!.total > found!.rows.length" class="border-t border-ash px-4.5 py-3 text-small text-amber">
        Danh sách quá dài nên chưa hiện hết. Hãy tìm theo tên hoặc lọc theo bước để thấy phần còn lại.
      </p>
      <nav v-if="paged && found!.total > size" aria-label="Phân trang" class="flex flex-wrap items-center justify-between gap-3 border-t border-ash px-4.5 py-3">
        <span class="text-small text-steel tabular-nums">{{ offset + 1 }}–{{ offset + found!.rows.length }} trên {{ found!.total }}</span>
        <span class="flex gap-2">
          <UiButton size="sm" :disabled="!offset || loading" @click="offset = Math.max(0, offset - size)">Trước</UiButton>
          <UiButton size="sm" :disabled="offset + size >= found!.total || loading" @click="offset += size">Sau</UiButton>
        </span>
      </nav>
    </BlockState>
    <!-- The server searches and filters only what it read, so an empty answer needs this too. -->
    <p v-if="found?.truncated" class="border-t border-ash px-4.5 py-3 text-small text-amber">
      Danh sách này chỉ gồm những {{ subject }} mới nhất. Tìm hay lọc cũng không thấy những {{ subject }} cũ hơn.
    </p>
  </BlockCard>
</template>
