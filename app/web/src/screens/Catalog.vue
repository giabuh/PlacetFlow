<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Catalog of the processes the user may start (the BFF lists only those), grouped by the office that owns them.
     A process opens with NAVIGATE('start', { key }). -->
<script setup>
import { ref, computed, inject, onMounted } from 'vue'
import { api } from '../api.js'
import { NAVIGATE } from '../run.js'
import UiButton from '../ui/UiButton.vue'

// `loaded`: the process list has arrived, so an empty list means there is nothing to start (not "still loading").
const props = defineProps({ processes: { type: Array, required: true }, loaded: Boolean, busy: String })
const navigate = inject(NAVIGATE)

const OTHER = 'Khác'

// Role labels from api.vai_tro; without the list (still loading or failed) the role codes are shown.
const roleList = ref([])
onMounted(() => { api('/roles').then((list) => { roleList.value = list }, () => {}) })
const roleName = (code) => roleList.value.find((r) => r.ma === code)?.ten || code

// Groups keep the order the BFF lists the offices in; processes without an office go to "Khác", always last.
const groups = computed(() => {
  const byOffice = new Map()
  for (const p of props.processes) {
    const office = p.department?.trim() || OTHER
    if (!byOffice.has(office)) byOffice.set(office, [])
    byOffice.get(office).push(p)
  }
  const named = [...byOffice].filter(([office]) => office !== OTHER)
  const other = byOffice.has(OTHER) ? [[OTHER, byOffice.get(OTHER)]] : []
  return [...named, ...other].map(([office, list]) => ({ office, list }))
})

const starters = (p) => (p.starters ?? []).map(roleName).join(', ')
const steps = (p) => (p.steps ?? []).map((s) => (s.state === 'maybe' ? `${s.name} (nếu cần)` : s.name)).join(' → ')
</script>

<template>
  <div class="flex flex-col gap-6">
    <p v-if="!loaded && busy" class="text-fog">Đang tải danh mục quy trình…</p>
    <p v-else-if="loaded && !processes.length" class="text-fog">Hiện chưa có quy trình nào bạn được gửi đề nghị.</p>

    <section v-for="g in groups" :key="g.office" class="flex flex-col gap-3" :aria-label="g.office">
      <h3 class="text-title font-semibold">{{ g.office }}</h3>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <article v-for="p in g.list" :key="p.key"
          class="flex min-w-0 flex-col items-start gap-3 rounded-card border border-ash bg-canvas p-4 wrap-anywhere">
          <span class="grid size-8 place-items-center rounded-button bg-blue-tint font-semibold text-blue" aria-hidden="true">{{ p.name[0] }}</span>
          <div class="flex flex-col gap-1">
            <h4 class="text-title font-semibold">{{ p.name }}</h4>
            <p v-if="p.description" class="text-small text-fog">{{ p.description }}</p>
          </div>
          <dl class="flex flex-col gap-1 text-small">
            <div v-if="p.starters?.length"><dt class="inline text-fog">Ai được gửi: </dt><dd class="inline">{{ starters(p) }}</dd></div>
            <div v-if="p.steps?.length"><dt class="inline text-fog">Các bước: </dt><dd class="inline">{{ steps(p) }}</dd></div>
            <div><dt class="inline text-fog">Văn bản: </dt><dd class="inline">{{ p.document ?? 'Không cấp văn bản' }}</dd></div>
          </dl>
          <UiButton size="sm" class="mt-auto" :aria-label="`Gửi đề nghị: ${p.name}`"
            @click="navigate('start', { key: p.key })">Gửi đề nghị</UiButton>
        </article>
      </div>
    </section>
  </div>
</template>
