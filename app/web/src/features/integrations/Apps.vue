<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tier 3 app portal (#/): full-screen landing page after sign-in, rendered outside AppShell (Giao diện V3 Cobalt Slate). -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, type PropType } from 'vue'
import type { AppsResponse, PortalApp } from '../../../../server/integrations/types.ts'
import type { NavContext, ShellUser } from '../../layout/nav.ts'
import { api } from '../../core/api.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { config, t, T } from '../../core/terms.ts'
import { portalApps, portalDomainTools } from './portal.ts'
import AppIcon from '../../ui/AppIcon.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { tasksTitle, shown } from '../../layout/nav.ts'
import { processCounts, taskAction } from '../requests/inbox.ts'
import type { WorkItem } from '../requests/workbench.ts'
import UiButton from '../../ui/UiButton.vue'
import UiToastStack from '../../ui/UiToastStack.vue'
import { routeOf } from '../../core/router.ts'
import { card, input } from '../../ui/classes.ts'

const props = defineProps({
  navContext: { type: Object as PropType<NavContext>, required: true },
  user: { type: Object as PropType<ShellUser>, required: true },
  tasks: Array as PropType<WorkItem[]>,
  taskCount: { type: Number, default: 0 },
  busy: String,
})
const emit = defineEmits(['logout'])
const run = inject(RUN)!
const org = computed(() => config.value.orgName)

const apps = ref<PortalApp[]>([])
const loaded = ref(false)
const loadError = ref('')

const ICON_TONE: Record<string, string> = {
  workspace: 'border-blue bg-blue-tint text-blue-deep',
  chat: 'border-smoke bg-paper text-blue-deep',
  account: 'border-smoke bg-paper text-violet',
  ekg: 'border-smoke bg-paper text-violet',
  workflow: 'border-smoke bg-green-tint text-green',
  ledger: 'border-smoke bg-amber-tint text-amber',
  app: 'border-smoke bg-paper text-slate',
}
const iconTone = (icon: string) => ICON_TONE[icon] ?? ICON_TONE.app

const query = ref('')
const search = ref<HTMLInputElement>()
const fold = (text:string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').trim()
const matches = (a:{name:string;description:string}) => fold(a.name+' '+a.description).includes(fold(query.value))
const visibleApps = computed(() => portalApps(apps.value, props.navContext).filter(matches))
const pending = computed(() => processCounts(props.tasks ?? []))
const daily = computed(() => {
  const c = props.navContext
  return [
    ...((c.processes?.length || c.studioCount) ? [{ title: 'Tạo ' + t('deNghi'), url: routeOf('catalog') }] : []),
    { title: T('deNghi') + ' của tôi', url: routeOf('mine') },
    ...(c.registers ? [{ title: 'Sổ dữ liệu', url: routeOf('registers') }] : []),
    ...(c.hangCho !== undefined ? [{ title: 'Gọi số', url: routeOf('hangCho') }] : []),
    ...(shown('docs', c) ? [{ title: T('vanBan'), url: routeOf('docs') }] : []),
  ]
})
const domainTools = computed(() => portalDomainTools(props.navContext).filter(matches))
function reset() {
  query.value = ''
  search.value?.focus()
}

const load = () => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    const res = await api<AppsResponse>('/apps')
    apps.value = res?.apps ?? []
    loaded.value = true
  } catch (e) {
    loadError.value = (e as Error)?.message || 'Không tải được danh sách ứng dụng'
  }
})

onMounted(load)
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex min-h-screen flex-col bg-paper-soft">
    <header class="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-ash bg-canvas px-4 md:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <img src="/logo.svg" alt="" class="size-9 shrink-0" />
        <div class="min-w-0">
          <p class="truncate font-display text-title font-extrabold text-charcoal">PlacetFlow<span class="max-sm:hidden"> · Cổng ứng dụng</span></p>
          <p v-if="org" class="truncate text-micro text-fog">{{ org }}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span role="status" class="sr-only">{{ busy }}</span>
        <span class="max-sm:hidden max-w-44 truncate text-small font-semibold text-charcoal">{{ user.name }}</span>
        <UiButton size="sm" @click="emit('logout')">Đăng xuất</UiButton>
      </div>
    </header>

    <main class="mx-auto flex w-full max-w-portal flex-1 flex-col gap-6 px-4 py-8 md:px-6 md:py-10">
      <section v-if="!query.trim()" aria-labelledby="my-work" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h1 id="my-work" class="font-display text-page font-extrabold tracking-page text-charcoal">Công việc của tôi</h1>
          <a :href="routeOf('tasks')" class="rounded-button bg-blue px-4 py-2 text-body font-semibold text-canvas">
            {{ tasksTitle(navContext.reviewer) }}<template v-if="taskCount"> · {{ taskCount }}</template>
          </a>
        </div>
        <div v-if="tasks?.length" :class="card" class="divide-y divide-ash overflow-hidden">
          <a v-for="row in tasks.slice(0, 3)" :key="row.id" :href="routeOf('task', { id: row.id }, { tu: 'home' })"
            class="flex min-h-16 items-center justify-between gap-3 px-4 py-3 text-body hover:bg-paper">
            <span class="min-w-0 wrap-anywhere">
              <strong class="block font-semibold">{{ row.title || row.name }}</strong>
              <span class="text-small text-steel">{{ [row.process, row.title && row.title !== row.name ? row.name : ''].filter(Boolean).join(' · ') }}</span>
            </span>
            <span class="shrink-0 font-semibold text-blue-deep">{{ taskAction(row) }} →</span>
          </a>
          <a v-if="tasks.length > 3" :href="routeOf('tasks')" class="block p-3 text-center text-small font-semibold text-blue-deep hover:bg-paper">Xem tất cả {{ tasks.length }} việc</a>
        </div>
        <nav aria-label="Lối tắt công việc" class="flex flex-wrap items-center gap-x-6 gap-y-2">
          <a v-for="link in daily" :key="link.url" :href="link.url" class="inline-flex min-h-10 items-center text-body font-semibold text-blue-deep hover:underline">{{ link.title }}</a>
        </nav>
        <nav v-if="pending.length" :aria-label="'Việc theo ' + t('quyTrinh')" class="flex flex-wrap items-center gap-2 border-t border-ash pt-3">
          <span class="text-small text-steel">Theo {{ t('quyTrinh') }}</span>
          <a v-for="item in pending.slice(0,4)" :key="item.key" :href="routeOf('workbench', {}, { mot:item.key, tu:'home' })"
            class="rounded-input border border-ash bg-canvas px-3 py-2 text-small font-semibold text-blue-deep wrap-anywhere hover:underline">{{ item.name }} · {{ item.count }}</a>
          <a v-if="pending.length > 4" :href="routeOf('workbench', {}, { tu:'home' })" class="text-small text-blue-deep underline">Xem tất cả</a>
        </nav>
      </section>
      <h1 v-else class="font-display text-heading font-bold">Tìm ứng dụng</h1>
      <div class="flex items-center gap-3">
        <input ref="search" v-model="query" type="search" aria-label="Tìm ứng dụng" placeholder="Tìm ứng dụng hoặc công cụ"
          :class="input" class="min-w-0 max-w-lg" @keydown.esc="reset">
        <UiButton v-if="query" variant="link" @click="reset">Xóa lọc</UiButton>
      </div>

      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <UiAlert tone="error" class="w-full">Không tải được danh sách ứng dụng: {{ loadError }}</UiAlert>
        <UiButton :disabled="!!busy" @click="load">Thử lại</UiButton>
      </div>

      <div v-else-if="!loaded && busy" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Đang tải danh sách ứng dụng">
        <div v-for="n in 3" :key="n" class="flex min-h-44 flex-col justify-between p-5" :class="card">
          <div class="size-12 rounded-md bg-paper"></div>
          <div class="flex flex-col gap-2">
            <div class="h-4 w-32 rounded-input bg-paper"></div>
            <div class="h-3 w-48 rounded-input bg-paper-soft"></div>
          </div>
        </div>
      </div>

      <p v-else-if="loaded && !visibleApps.length && !domainTools.length" role="status" class="text-body text-steel wrap-anywhere">{{ query ? 'Không tìm thấy ứng dụng. Thử tên khác hoặc xóa lọc.' : 'Chưa có ứng dụng nào được chia sẻ với bạn.' }}</p>

      <div v-else-if="loaded" class="space-y-6">
        <section v-if="visibleApps.length" aria-labelledby="portal-zone-1">
          <h2 id="portal-zone-1" class="mb-3 font-display text-title font-bold">Ứng dụng của bạn</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <a v-for="a in visibleApps" :key="a.id" :href="a.url" :target="a.external ? '_blank' : undefined" :rel="a.external ? 'noopener' : undefined"
              class="flex min-w-0 items-center gap-3 rounded-card border border-ash bg-canvas p-4 text-body font-semibold hover:border-blue">
              <span class="grid size-10 shrink-0 place-items-center rounded-input border" :class="iconTone(a.icon)" aria-hidden="true"><AppIcon :name="a.icon" /></span>
              <span class="min-w-0 wrap-anywhere">{{ a.name }}<span v-if="a.external" class="sr-only"> (mở thẻ mới)</span>
                <span v-if="a.description" class="mt-1 block text-small font-normal text-steel">{{ a.description }}</span>
              </span>
              <span aria-hidden="true" class="ml-auto text-blue-deep">{{ a.external ? '↗' : '→' }}</span>
            </a>
          </div>
        </section>
        <section v-if="domainTools.length" aria-labelledby="portal-zone-2">
          <h2 id="portal-zone-2" class="mb-2 font-display text-title font-bold">Quản lý và vận hành</h2>
          <div class="grid gap-x-6 sm:grid-cols-2">
            <a v-for="d in domainTools" :key="d.id" :href="d.url" class="border-b border-ash py-3 text-body font-semibold text-blue-deep wrap-anywhere hover:underline">{{ d.name }}</a>
          </div>
        </section>
      </div>
    </main>

    <footer class="mx-auto w-full max-w-portal px-4 pb-8 text-center text-small text-fog md:px-6 wrap-anywhere">
      Nếu dùng máy chung, hãy đóng cả thẻ Chat sau khi đăng xuất.
    </footer>
    <UiToastStack />
  </div>
</template>
