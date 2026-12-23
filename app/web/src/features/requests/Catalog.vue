<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Catalog of the processes the user may start (the BFF lists only those), grouped by the office that owns them.
     Giao diện V2: one card per process with its steps as a row of chips (a step that may be skipped is dashed, the
     issuing step green), who may send it and the paper it gives. A process opens with NAVIGATE('start', { key }). -->
<script setup lang="ts">
import { ref, computed, inject, type PropType } from 'vue'
import type { ProcessCatalogItem } from '../../../../server/requests/types.ts'
import { NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { routeOf } from '../../core/router.ts'
import { useApplications } from './applications.ts'
import { processTitle, roleName, type RoleCatalogItem } from '../../layout/nav.ts'
import UiButton from '../../ui/UiButton.vue'
import ListProblem from '../../layout/ListProblem.vue'
import { card } from '../../ui/classes.ts'

type CatalogRow = Omit<ProcessCatalogItem, 'name'> & { name?: string }

// `loaded`: the process list has arrived, so an empty list means there is nothing to start (not "still loading").
// `roles`: /api/roles as App.vue loaded it, null until it arrives ([] when it failed: role codes are shown then).
const props = defineProps({ tasks: Array as PropType<{ processKey?: string | null }[]>, studioCount: Number, processes: { type: Array as PropType<CatalogRow[]>, required: true }, loaded: Boolean, failed: { type: String, default: '' }, roles: Array as PropType<RoleCatalogItem[] | null>, busy: String })
const navigate = inject(NAVIGATE)!
const waiting = computed(() => {
  const counts = new Map<string,number>()
  for (const row of props.tasks ?? []) if (row.processKey) counts.set(row.processKey, (counts.get(row.processKey) ?? 0) + 1)
  return counts
})

const apps = useApplications(() => props.processes)
// "Phiếu nhập · 2 bước: Kiểm đếm, Duyệt"
const aboutApp = (p: CatalogRow) => [apps.value.get(p.key)?.subject, p.steps?.length ? `${p.steps.length} bước: ${p.steps.map((s) => s.name).join(', ')}` : ''].filter(Boolean).join(' · ')

const search = ref('')
const normalize = (s: string) => s.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
const OTHER = 'Khác'
// The cards wait for the role labels, so a role code never shows before its label.
const ready = computed(() => props.loaded && props.roles != null)

// Offices sorted by name (Vietnamese order); processes without an office go to "Khác", always last.
const groups = computed(() => {
  const byOffice = new Map<string, CatalogRow[]>()
  for (const p of props.processes) {
    if (search.value && !normalize([p.name, p.department, p.description, apps.value.get(p.key)?.subject].join(' ')).includes(normalize(search.value))) continue
    const office = p.department?.trim() || OTHER
    if (!byOffice.has(office)) byOffice.set(office, [])
    byOffice.get(office)!.push(p)
  }
  const named: [string, CatalogRow[]][] = [...byOffice].filter(([office]) => office !== OTHER).sort(([a], [b]) => a.localeCompare(b, 'vi'))
  const other: [string, CatalogRow[]][] = byOffice.has(OTHER) ? [[OTHER, byOffice.get(OTHER)!]] : []
  return [...named, ...other].map(([office, list]) => ({ office, list }))
})

// A BPMN may declare no process name: the key stands in for it.
// No starter group declared: every signed-in user may start the process.
const starters = (p: CatalogRow) => (p.starters?.length ? p.starters.map((r) => roleName(r, props.roles)).join(', ') : 'Mọi người dùng')
const CHIP = { maybe: 'border-dashed border-smoke bg-canvas text-steel', issue: 'border-green-tint bg-green-tint text-green', next: 'border-blue-tint bg-blue-tint text-blue-deep' }
const chips = (p: CatalogRow) => (p.steps ?? []).map((s, i) => ({
  key: `${s.id}-${i}`,
  text: `${i + 1}. ${s.name}`,
  extra: s.state === 'maybe' ? ' (nếu cần)' : '',
  cls: CHIP[s.id === 'issue' ? 'issue' : s.state === 'maybe' ? 'maybe' : 'next'],
}))
</script>

<template>
  <div class="flex flex-col gap-6">
    <ListProblem v-if="failed" :what="`danh mục ${t('quyTrinh')}`" :failed="failed" :stale="loaded" :busy="busy" />
    <p v-if="!ready && (loaded || !failed)" class="text-fog">Đang tải danh mục {{ t('quyTrinh') }}…</p>
    <p v-else-if="ready && !processes.length && !studioCount" class="text-fog wrap-anywhere">Hiện chưa có {{ t('quyTrinh') }} nào bạn được gửi {{ t('deNghi') }}.</p>

    <input v-if="ready && processes.length > 4" v-model="search" type="search" :aria-label="`Tìm ${t('quyTrinh')} hoặc ${t('phongBan')}`" :placeholder="`Tìm ${t('quyTrinh')} hoặc ${t('phongBan')}`"
      class="min-h-11 w-full max-w-lg rounded-input border border-ash bg-canvas px-3 text-body">
    <p v-if="ready && search && !groups.length" role="status">Không tìm thấy {{ t('quyTrinh') }} phù hợp.</p>
    <section v-for="g in ready ? groups : []" :key="g.office" class="flex flex-col gap-3" :aria-label="g.office">
      <h3 class="font-display text-heading font-bold">{{ g.office }}</h3>
      <div class="grid gap-3 lg:grid-cols-2">
        <article v-for="p in g.list" :key="p.key" class="flex min-w-0 flex-col gap-3 p-4.5 wrap-anywhere" :class="card">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex min-w-0 flex-1 basis-60 flex-col gap-1">
              <h4 class="font-display text-title font-bold">
                <a v-if="apps.has(p.key)" :href="routeOf('app', { key: p.key })" class="text-blue-deep hover:underline">{{ processTitle(p) }}</a>
                <button v-else type="button" class="cursor-pointer text-left text-blue-deep hover:underline" :disabled="!!busy"
                  @click="navigate('workbench', {}, { mot: p.key, tu: 'catalog' })">{{ processTitle(p) }}</button>
              </h4>
              <p v-if="p.description" class="text-small text-fog">{{ p.description }}</p>
              <p v-if="apps.has(p.key) && aboutApp(p)" class="text-small text-steel">{{ aboutApp(p) }}</p>
              <p v-if="apps.has(p.key) && waiting.has(p.key)" class="text-small font-semibold text-blue-deep">{{ waiting.get(p.key) }} việc đang chờ bạn</p>
            </div>
            <div v-if="apps.has(p.key)" class="flex w-full flex-wrap items-center gap-2">
              <a :id="`app-${p.key}`" :href="routeOf('app', { key: p.key })" :aria-label="`Mở ứng dụng ${processTitle(p)}`"
                class="inline-flex h-8 shrink-0 items-center rounded-full border border-blue bg-blue px-3 text-body font-semibold text-canvas shadow-press transition hover:bg-blue-deep active:translate-y-0.75 active:shadow-none">Mở ứng dụng</a>
              <UiButton v-if="p.congKhai" size="sm" :aria-label="`Cấp ${t('phieu')}: ${processTitle(p)}`" @click="navigate('laySo', { ma: p.congKhai })">Cấp {{ t('phieu') }}</UiButton>
              <UiButton v-else :id="`create-${p.key}`" size="sm" :disabled="!!busy" @click="navigate('appPage', { key: p.key, page: 'create' })">{{ apps.get(p.key)!.create }}</UiButton>
            </div>
            <template v-else>
            <UiButton v-if="waiting.has(p.key)" :disabled="!!busy" size="sm" :aria-label="`Mở ${waiting.get(p.key)} việc của ${processTitle(p)}`"
              @click="navigate('workbench', {}, { mot: p.key, tu: 'catalog' })">{{ waiting.get(p.key) }} việc cần xử lý</UiButton>
            <UiButton v-if="p.congKhai" variant="primary" size="sm" :aria-label="`Cấp ${t('phieu')}: ${processTitle(p)}`"
              @click="navigate('laySo', { ma: p.congKhai })">Cấp {{ t('phieu') }}</UiButton>
            <UiButton v-else :id="`create-${p.key}`" variant="primary" size="sm" :aria-label="`Gửi ${t('deNghi')}: ${processTitle(p)}`"
              @click="navigate('start', { key: p.key })">Gửi {{ t('deNghi') }}</UiButton>
            </template>
          </div>
          <details class="mt-auto text-small">
            <summary class="cursor-pointer py-2 font-medium text-blue-deep">Thông tin {{ t('quyTrinh') }}</summary>
            <ol v-if="p.steps?.length" class="flex flex-wrap items-center gap-1.5 rounded-card border border-ash bg-paper-soft p-2.5 text-small"
              :aria-label="`Các bước của ${processTitle(p)}`">
              <li v-for="(c, i) in chips(p)" :key="c.key" class="flex items-center gap-1.5">
                <span v-if="i > 0" class="text-fog" aria-hidden="true">→</span>
                <span class="rounded-button border px-2 py-0.5" :class="c.cls">{{ c.text }}<span class="text-fog">{{ c.extra }}</span></span>
              </li>
            </ol>
            <dl class="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-small">
              <div><dt class="inline text-fog">Ai được gửi: </dt><dd class="inline">{{ starters(p) }}</dd></div>
              <div><dt class="inline text-fog">{{ T('vanBan') }}: </dt><dd class="inline">{{ p.document ?? `Không cấp ${t('vanBan')}` }}</dd></div>
            </dl>
          </details>
        </article>
      </div>
    </section>
  </div>
</template>
