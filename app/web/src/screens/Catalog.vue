<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Catalog of the processes the user may start (the BFF lists only those), grouped by the office that owns them.
     A process opens with NAVIGATE('start', { key }). -->
<script setup>
import { computed, inject } from 'vue'
import { NAVIGATE } from '../run.js'
import { t, T } from '../terms.js'
import { processTitle, roleName } from '../layout/nav.js'
import UiButton from '../ui/UiButton.vue'

// `loaded`: the process list has arrived, so an empty list means there is nothing to start (not "still loading").
// `roles`: /api/roles as App.vue loaded it, null until it arrives ([] when it failed: role codes are shown then).
const props = defineProps({ processes: { type: Array, required: true }, loaded: Boolean, roles: Array, busy: String })
const navigate = inject(NAVIGATE)

const OTHER = 'Khác'
// The cards wait for the role labels, so a role code never shows before its label.
const ready = computed(() => props.loaded && props.roles != null)

// Offices sorted by name (Vietnamese order); processes without an office go to "Khác", always last.
const groups = computed(() => {
  const byOffice = new Map()
  for (const p of props.processes) {
    const office = p.department?.trim() || OTHER
    if (!byOffice.has(office)) byOffice.set(office, [])
    byOffice.get(office).push(p)
  }
  const named = [...byOffice].filter(([office]) => office !== OTHER).sort(([a], [b]) => a.localeCompare(b, 'vi'))
  const other = byOffice.has(OTHER) ? [[OTHER, byOffice.get(OTHER)]] : []
  return [...named, ...other].map(([office, list]) => ({ office, list }))
})

// A BPMN may declare no process name: the key stands in for it.
// No starter group declared: every signed-in user may start the process.
const starters = (p) => (p.starters?.length ? p.starters.map((r) => roleName(r, props.roles)).join(', ') : 'Mọi người dùng')
const steps = (p) => (p.steps ?? []).map((s) => (s.state === 'maybe' ? `${s.name} (nếu cần)` : s.name)).join(' → ')
</script>

<template>
  <div class="flex flex-col gap-6">
    <p v-if="(!loaded && busy) || (loaded && !ready)" class="text-fog">Đang tải danh mục {{ t('quyTrinh') }}…</p>
    <p v-else-if="ready && !processes.length" class="text-fog wrap-anywhere">Hiện chưa có {{ t('quyTrinh') }} nào bạn được gửi {{ t('deNghi') }}.</p>

    <section v-for="g in ready ? groups : []" :key="g.office" class="flex flex-col gap-3" :aria-label="g.office">
      <h3 class="text-heading font-semibold">{{ g.office }}</h3>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="p in g.list" :key="p.key"
          class="flex min-w-0 flex-col items-start gap-3 rounded-card border border-ash bg-canvas p-4 wrap-anywhere">
          <span class="grid size-8 place-items-center rounded-button bg-blue-tint font-semibold text-blue" aria-hidden="true">{{ processTitle(p)[0] }}</span>
          <div class="flex flex-col gap-1">
            <h4 class="text-title font-semibold">{{ processTitle(p) }}</h4>
            <p v-if="p.description" class="text-small text-fog">{{ p.description }}</p>
          </div>
          <dl class="flex flex-col gap-1 text-small">
            <div><dt class="inline text-fog">Ai được gửi: </dt><dd class="inline">{{ starters(p) }}</dd></div>
            <div v-if="p.steps?.length"><dt class="inline text-fog">Các bước: </dt><dd class="inline">{{ steps(p) }}</dd></div>
            <div><dt class="inline text-fog">{{ T('vanBan') }}: </dt><dd class="inline">{{ p.document ?? `Không cấp ${t('vanBan')}` }}</dd></div>
          </dl>
          <UiButton size="sm" class="mt-auto" :aria-label="`Gửi ${t('deNghi')}: ${processTitle(p)}`"
            @click="navigate('start', { key: p.key })">Gửi {{ t('deNghi') }}</UiButton>
        </article>
      </div>
    </section>
  </div>
</template>
