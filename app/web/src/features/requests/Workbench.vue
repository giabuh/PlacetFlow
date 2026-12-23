<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, watch, watchEffect } from 'vue'
import { NAVIGATE, ROUTE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import type { ProcessCatalogItem, RequestListItem } from '../../../../server/requests/types.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { useModal } from '../../ui/modal.ts'
import { nounOf, useApplications } from './applications.ts'
import { workbench, type WorkItem } from './workbench.ts'
import ClosedStep from './ClosedStep.vue'
import KeptAnswers from './KeptAnswers.vue'
import ListProblem from '../../layout/ListProblem.vue'
import { closedStep } from './step-answers.ts'

const props = defineProps<{ tasks: WorkItem[]; processes: Pick<ProcessCatalogItem, 'key' | 'congKhai' | 'workspace'>[]; requests: RequestListItem[]; busy: string; loaded: boolean; failed?: string; error: string; pending?: string | null; passkey?: boolean }>()
import { mockApi as sample } from '../../core/api.ts'
const route = inject(ROUTE)!
const navigate = inject(NAVIGATE)!
const board = computed(() => workbench(props.tasks, route.value.query))
const selected = computed(() => board.value.groups.flatMap(g => g.items).find(r => r.id === route.value.query.viec))
const mode = computed(() => props.passkey ? 'page' : board.value.mode)
const source = computed(() => route.value.query.tu === 'operations' ? 'operations' : route.value.query.tu === 'home' ? 'home' : route.value.query.tu === 'catalog' ? 'catalog' : 'tasks')
const filters = computed(() => ({ tu: route.value.query.tu, mot: board.value.first, hai: board.value.second, kieu: board.value.mode }))
const single = computed(() => board.value.second ? undefined : board.value.first)
const starter = computed(() => props.processes.find(p => p.key === single.value))
const apps = useApplications(() => props.processes, () => props.tasks)
const app = computed(() => apps.value.get(single.value ?? ''))
const mine = computed(() => single.value ? props.requests.filter(r => r.process_key === single.value) : [])
const waiting = computed(() => board.value.groups.reduce((count, group) => count + group.items.length, 0))
// A long group opens a page at a time; the open task always stays in it, so closing it can put the focus back.
const PAGE = 20
const limit = ref<Record<string, number>>({})
const rowsOf = (g: { key: string; items: WorkItem[] }) => g.items.slice(0, limit.value[g.key] ?? PAGE)
watchEffect(() => {
  for (const g of board.value.groups) {
    const place = g.items.findIndex(r => r.id === route.value.query.viec) + 1
    if (place > (limit.value[g.key] ?? PAGE)) limit.value[g.key] = place
  }
})
const list = ref<HTMLElement | null>(null)
function open(row: WorkItem) {
  navigate('workbench', {}, { ...filters.value, viec: row.id })
}
const close = () => { if (!props.busy) navigate('workbench', {}, filters.value) }
const box = ref<HTMLElement | null>(null)
const detail = ref<HTMLElement | null>(null)
const dialog = computed(() => !!selected.value && mode.value === 'dialog')
useModal(dialog, { box, close })
watch(() => selected.value?.id, async (id, previous) => {
  // Why the step closed has the focus.
  if (!id && previous && !closedStep.value) {
    await nextTick()
    const buttons = list.value?.querySelectorAll<HTMLButtonElement>('button[data-job]')
    const target = Array.from(buttons ?? []).find(b => b.dataset.job === previous)
    ;(target ?? list.value)?.focus()
  }
})
watch([() => selected.value?.id, mode], async () => {
  if (selected.value && !dialog.value) {
    await nextTick()
    detail.value?.querySelector<HTMLElement>('button')?.focus()
  }
}, { immediate: true })
</script>

<template>
  <div class="min-w-0 space-y-4">
    <div v-if="!selected" class="flex flex-wrap items-center justify-between gap-3">
      <button type="button" class="inline-flex min-h-10 min-w-0 cursor-pointer text-left items-center gap-2 text-body font-medium text-blue-deep hover:underline"
        :disabled="!!busy" @click="navigate(source, {}, source === 'operations' ? { 'quy-trinh': single } : {})">
        <svg class="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
        <span class="min-w-0 wrap-anywhere">Về {{ source === 'operations' ? 'vận hành' : source === 'home' ? 'trang chính' : source === 'catalog' ? 'danh mục' : t('hopViec') }}</span>
      </button>
      <div class="flex flex-wrap items-center gap-3">
      <a v-if="app" id="open-app" :href="routeOf('app', { key: app.key })" class="shrink-0 text-small font-semibold text-blue-deep underline underline-offset-2">Mở ứng dụng</a>
      <UiButton v-if="starter?.congKhai" :disabled="!!busy" @click="navigate('laySo', { ma: starter.congKhai })">Cấp {{ t('phieu') }}</UiButton>
      <UiButton v-else-if="starter && app" id="work-create" :variant="waiting ? 'secondary' : 'primary'" :disabled="!!busy" @click="navigate('appPage', { key: app.key, page: 'create' })">{{ app.create }}</UiButton>
      <UiButton v-else-if="starter" :variant="waiting ? 'secondary' : 'primary'" :disabled="!!busy" @click="navigate('start', { key: starter.key }, { mot: starter.key, tu: source })">Tạo {{ t('deNghi') }}</UiButton>
      </div>
    </div>
    <UiAlert v-if="loaded && route.query.viec && !selected && !busy" tone="wait">Việc này không còn trong danh sách được giao.</UiAlert>
    <ClosedStep v-if="!selected" />
    <KeptAnswers v-if="!selected" />
    <div class="flex min-w-0 flex-col-reverse gap-5 lg:flex-row">
      <div v-if="!selected || mode !== 'page'" ref="list" tabindex="-1" aria-label="Danh sách công việc"
        class="min-w-0 space-y-4" :class="selected && mode === 'panel' ? 'hidden lg:block lg:w-64 lg:shrink-0' : 'w-full'">
        <ListProblem v-if="failed" what="việc đang chờ bạn" :failed="failed" :stale="loaded" :busy="busy" />
        <p v-if="loaded ? !waiting : !failed" role="status" class="rounded-card border border-ash bg-canvas p-5 text-body text-steel">
          {{ !loaded ? 'Đang tải công việc…' : app ? `Không có ${nounOf(app, t('hoSo'))} nào đang chờ bạn.` : single ? `Bạn không có việc đang chờ trong ${t('quyTrinh')} này.` : 'Bạn chưa có việc nào đang chờ.' }}
        </p>
        <template v-for="g in board.groups" :key="g.key">
          <UiPanel v-if="g.items.length" :title="single ? 'Cần bạn xử lý' : g.title" flush>
            <template #actions>
              <a v-if="!single && apps.has(g.key)" :href="routeOf('app', { key: g.key })" :aria-label="`Mở ứng dụng ${g.title}`" class="shrink-0 text-small font-semibold text-blue-deep underline underline-offset-2">Mở ứng dụng</a>
              <span class="text-small text-steel tabular-nums">{{ g.items.length }} việc</span>
            </template>
            <ul class="divide-y divide-ash">
              <li v-for="row in rowsOf(g)" :key="row.id">
                <button type="button" :disabled="!!busy || !!selected" :aria-current="selected?.id === row.id ? 'true' : undefined" :data-job="row.id"
                  class="flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 px-4.5 py-4 text-left text-body wrap-anywhere enabled:hover:bg-paper disabled:cursor-default"
                  :class="selected?.id === row.id && 'bg-blue-tint'" @click="open(row)">
                  <span class="min-w-0">
                    <strong class="block font-semibold">{{ row.title || row.name }}</strong>
                    <span class="mt-1 block text-small text-steel">
                      <span v-if="row.title && row.title !== row.name">{{ row.name }}</span>
                      <time v-if="row.createTime" class="block tabular-nums" :datetime="row.createTime">Nhận {{ dateTime(row.createTime) }}</time>
                    </span>
                    <span v-if="row.escalation" class="mt-1 block text-small text-amber">{{ row.escalation }}</span>
                  </span>
                  <span v-if="!selected" class="shrink-0 font-semibold text-blue-deep">Xử lý</span>
                </button>
              </li>
            </ul>
            <div v-if="rowsOf(g).length < g.items.length" class="border-t border-ash px-4.5 py-3">
              <UiButton :id="`more-${g.key}`" size="sm" :disabled="!!busy || !!selected" @click="limit[g.key] = rowsOf(g).length + PAGE">Hiện thêm {{ Math.min(PAGE, g.items.length - rowsOf(g).length) }} việc</UiButton>
            </div>
          </UiPanel>
        </template>
        <UiPanel v-if="!selected && mine.length" :title="(app?.subject || T('deNghi')) + ' của tôi'" flush>
          <ul class="divide-y divide-ash">
            <li v-for="r in mine" :key="r.process_instance_id">
              <a :href="app?.open ? routeOf('appCase', { key: app.key, id: r.process_instance_id }) : routeOf('track', { id: r.process_instance_id }, { mot: single, tu: source })" class="flex flex-wrap justify-between gap-2 px-4.5 py-4 text-body hover:bg-paper">
                <span class="min-w-0 font-semibold text-blue-deep wrap-anywhere">{{ r.title }}</span>
                <span class="text-small text-steel wrap-anywhere">{{ r.status }}</span>
              </a>
            </li>
          </ul>
        </UiPanel>
      </div>
      <Teleport to="body" :disabled="!dialog">
        <div v-if="selected" ref="box" :class="dialog ? 'fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3' : 'min-w-0 flex-1'">
          <section ref="detail" :role="dialog ? 'dialog' : 'region'" :aria-modal="dialog || undefined" aria-labelledby="work-heading"
            :class="dialog ? 'max-h-dialog w-full max-w-wide overflow-auto rounded-lg bg-paper p-4 shadow-overlay' : 'min-w-0'">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="work-heading" :class="dialog || mode === 'panel' ? 'min-w-0 text-title font-bold wrap-anywhere' : 'sr-only'">{{ selected.title || selected.name }}</h2>
              <UiButton data-autofocus variant="link" :disabled="!!busy" @click="close">
                <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
                Về danh sách
              </UiButton>
            </div>
            <p v-if="sample && dialog" class="mb-3 text-body text-steel">Bản dùng thử · {{ T('hoSo') }}, số liệu và gợi ý đều là dữ liệu minh họa.</p>
            <UiAlert v-if="error" tone="error" role="alert">{{ error }}</UiAlert>
            <p v-if="pending" role="status" class="rounded-card bg-canvas p-4 text-body text-steel">{{ pending }} {{ selected.title }}</p>
            <slot :mode="mode" />
          </section>
        </div>
      </Teleport>
    </div>
  </div>
</template>
