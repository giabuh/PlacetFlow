<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Operations board (K15, #/van-hanh): Kanban columns of open cases per process. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.js'
import { input } from '../../ui/classes.js'
import { VERDICT_LABEL, toneOf } from '../../ui/status.js'
import { waitText, overdueDays, overdueText, pickProcessKey } from './operations-view.js'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'

defineProps({ busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const route = inject(ROUTE)

const processes = ref([])
const loadedList = ref(false)
const board = ref(null)
const loadError = ref('')

const selectedKey = computed(() => pickProcessKey(processes.value, route.value.query['quy-trinh']))

async function fetchBoard(key) {
  board.value = null
  if (!key) return
  board.value = await api(`/operations/${encodeURIComponent(key)}`)
}

const loadAll = () => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    const list = await api('/operations')
    processes.value = Array.isArray(list) ? list : []
    loadedList.value = true
    await fetchBoard(pickProcessKey(processes.value, route.value.query['quy-trinh']))
  } catch (e) {
    loadError.value = e?.message || 'Không tải được dữ liệu'
  }
})

const loadSelected = (key) => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    await fetchBoard(key)
  } catch (e) {
    loadError.value = e?.message || 'Không tải được dữ liệu'
  }
})

function onSelect(key) {
  navigate('operations', {}, { 'quy-trinh': key })
  loadSelected(key)
}

function retry() {
  if (!loadedList.value) loadAll()
  else loadSelected(selectedKey.value)
}

onMounted(loadAll)
watch(inject(RELOAD), loadAll)
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="processes.length" class="flex flex-wrap items-end justify-between gap-3">
      <p v-if="board" role="status" class="min-w-0 text-small text-slate wrap-anywhere">
        <span>{{ board.open }} {{ t('hoSo') }} đang mở · </span>
        <span :class="board.overdue > 0 ? 'font-semibold text-red-deep' : 'text-fog'">
          {{ board.overdue }} {{ t('hoSo') }} chờ quá {{ overdueDays(board.overdueHours) }} ngày
        </span>
      </p>
      <span v-else class="min-w-0"></span>
      <div class="flex w-full flex-col gap-1.5 sm:w-72">
        <label for="operations-process" class="text-small font-medium wrap-anywhere">{{ T('quyTrinh') }}</label>
        <select id="operations-process" :value="selectedKey" :disabled="!!busy" :class="input" @change="onSelect($event.target.value)">
          <option v-for="p in processes" :key="p.key" :value="p.key">{{ p.name }}</option>
        </select>
      </div>
    </div>

    <div v-if="loadError" class="flex flex-col items-start gap-3">
      <UiAlert tone="error" class="w-full">{{ loadError }}</UiAlert>
      <UiButton :disabled="!!busy" @click="retry">Thử lại</UiButton>
    </div>

    <p v-else-if="loadedList && !processes.length" class="text-fog wrap-anywhere">
      Bạn chưa theo dõi {{ t('quyTrinh') }} nào.
    </p>

    <div v-else-if="!board && busy" class="flex flex-col gap-4 lg:flex-row lg:items-start" aria-label="Đang tải">
      <div v-for="n in 3" :key="n" class="flex flex-col gap-3 rounded-card border border-ash bg-paper-soft p-4 lg:w-72 lg:shrink-0">
        <div class="h-4 w-36 rounded-input bg-paper"></div>
        <div class="h-20 rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas p-3.5 shadow-lift"></div>
        <div class="h-20 rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas p-3.5 shadow-lift"></div>
      </div>
    </div>

    <template v-else-if="board">
      <UiAlert v-if="board.limited">Chỉ hiện 1000 {{ t('hoSo') }} đầu tiên.</UiAlert>

      <div tabindex="0" role="region" :aria-label="`Các bước của ${t('quyTrinh')}`" class="flex flex-col gap-4 lg:flex-row lg:items-start lg:overflow-x-auto lg:pb-2">
        <section v-for="col in board.columns" :key="col.id" :aria-labelledby="`col-${col.id}`"
          class="flex min-w-0 flex-col gap-3 rounded-card border p-4 lg:w-72 lg:shrink-0"
          :class="col.id === 'auto' ? 'border-ash border-dashed bg-paper' : 'border-ash bg-paper-soft'">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <h2 :id="`col-${col.id}`" class="font-display text-body font-bold text-charcoal wrap-anywhere">{{ col.name }}</h2>
              <p v-if="col.kind === 'supplement'" class="text-micro font-medium text-amber">chờ {{ t('nguoiGui') }}</p>
              <p v-else-if="col.id === 'auto'" class="text-micro text-fog">tự động</p>
            </div>
            <UiBadge :tone="col.kind === 'supplement' ? 'wait' : col.id === 'auto' ? 'system' : 'current'">{{ col.cases.length }}</UiBadge>
          </div>

          <p v-if="!col.cases.length" class="py-4 text-center text-small text-fog">Không có {{ t('hoSo') }}</p>

          <ul v-else class="m-0 flex list-none flex-col gap-2.5 p-0">
            <li v-for="c in col.cases" :key="c.id"
              class="flex flex-col gap-2 rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas p-3.5 shadow-lift wrap-anywhere"
              :class="c.overdue && 'border-l-3 border-l-red'">
              <p class="font-medium text-charcoal">{{ c.title || 'Không có tiêu đề' }}</p>
              <div class="flex flex-wrap items-center justify-between gap-2 text-micro text-fog">
                <span v-if="c.initiator">{{ c.initiator }}</span>
                <span v-if="waitText(c.hours)">{{ waitText(c.hours) }}</span>
              </div>
              <div v-if="c.overdue || (c.aiVerdict && VERDICT_LABEL[c.aiVerdict])" class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <UiBadge v-if="c.aiVerdict && VERDICT_LABEL[c.aiVerdict]" :tone="toneOf('verdict', c.aiVerdict)">{{ VERDICT_LABEL[c.aiVerdict] }}</UiBadge>
                <span v-if="c.overdue" class="text-micro font-semibold text-red-deep">{{ overdueText(board.overdueHours) }}</span>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>
