<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tier 3 app portal (#/): full-screen landing page after sign-in, rendered outside AppShell (Giao diện V3 Cobalt Slate).
     The viewer's own applications come first, then the work waiting for them, then every other tool. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, type PropType } from 'vue'
import type { AppsResponse, PortalApp } from '../../../../server/integrations/types.ts'
import type { WorkspaceSummary } from '../../../../server/workspaces/types.ts'
import type { NavContext, ShellUser } from '../../layout/nav.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { RUN, RELOAD } from '../../core/run.ts'
import { config, t, T } from '../../core/terms.ts'
import { appAction, byWaiting, portalApps, portalDomainTools } from './portal.ts'
import AppIcon from '../../ui/AppIcon.vue'
import UiAlert from '../../ui/UiAlert.vue'
import ListProblem from '../../layout/ListProblem.vue'
import { initials, inboxOf, tasksTitle, shown } from '../../layout/nav.ts'
import { processCounts } from '../requests/inbox.ts'
import type { WorkItem } from '../requests/workbench.ts'
import UiButton from '../../ui/UiButton.vue'
import UiToastStack from '../../ui/UiToastStack.vue'
import { routeOf } from '../../core/router.ts'
import { card, input } from '../../ui/classes.ts'

type CallApi = <T = unknown>(path: string) => Promise<T>
const props = defineProps({
  navContext: { type: Object as PropType<NavContext>, required: true },
  user: { type: Object as PropType<ShellUser>, required: true },
  tasks: Array as PropType<WorkItem[]>,
  taskCount: { type: Number, default: 0 },
  problem: { type: Object as PropType<{ what: string; failed: string; stale: boolean } | null>, default: null }, // the shared lists that did not load
  busy: String,
  callApi: { type: Function as PropType<CallApi>, default: api },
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
// Until its own answer arrives the page shows what the shell already knows.
const mine = ref<WorkspaceSummary[] | null>(null)
const mineError = ref('')
const known = computed(() => mine.value ?? (props.navContext.apps ?? []) as WorkspaceSummary[])
const SHOWN = 9
const showAll = ref(false)
const foundApps = computed(() => byWaiting(known.value.filter((a) => fold(a.name + ' ' + a.subject).includes(fold(query.value)))))
const shownApps = computed(() => (showAll.value || query.value.trim() ? foundApps.value : foundApps.value.slice(0, SHOWN)))
const admin = computed(() => shown('admin', props.navContext))
// An application already says how much work waits in it.
const pending = computed(() => processCounts(props.tasks ?? []).filter((p) => !known.value.some((a) => a.key === p.key)))
const daily = computed(() => {
  const c = props.navContext
  return [
    ...((c.processes?.length || c.processesFailed || c.studioCount) ? [{ title: 'Tạo ' + t('deNghi'), url: routeOf('catalog') }] : []),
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

async function loadTools() {
  loadError.value = ''
  try {
    const res = await props.callApi<AppsResponse>('/apps')
    apps.value = res?.apps ?? []
    loaded.value = true
  } catch (e) {
    loadError.value = (e as Error)?.message || 'Lỗi không rõ'
  }
}
async function loadMine() {
  mineError.value = ''
  try {
    const found = await props.callApi<WorkspaceSummary[]>('/workspaces')
    mine.value = Array.isArray(found) ? found : []
  } catch (e) {
    // Not allowed to see any is the same as having none.
    if ([403, 404].includes((e as ApiError)?.status)) mine.value = []
    else mineError.value = (e as Error)?.message || 'Lỗi không rõ'
  }
}
const load = () => run('Đang tải…', async () => { await Promise.all([loadMine(), loadTools()]) })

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
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 id="my-apps" class="font-display text-page font-extrabold tracking-page text-charcoal">Ứng dụng của bạn</h1>
        <div class="flex min-w-0 items-center gap-3 max-sm:w-full">
          <input ref="search" v-model="query" type="search" aria-label="Tìm ứng dụng" placeholder="Tìm ứng dụng hoặc công cụ"
            :class="input" class="min-w-0 sm:w-75!" @keydown.esc="reset">
          <UiButton v-if="query" variant="link" @click="reset">Xóa lọc</UiButton>
          <a v-else-if="admin && known.length" id="apps-create" :href="routeOf('canvas')" class="inline-flex min-h-10 shrink-0 items-center max-sm:hidden rounded-button border border-smoke bg-canvas px-4 py-2 text-body font-semibold text-charcoal hover:bg-paper">Tạo ứng dụng</a>
        </div>
      </div>

      <p v-if="query.trim() && loaded && !foundApps.length && !visibleApps.length && !domainTools.length" role="status" class="text-body text-steel wrap-anywhere">Không tìm thấy ứng dụng. Thử tên khác hoặc xóa lọc.</p>

      <section v-if="!query.trim() || foundApps.length" aria-labelledby="my-apps" class="flex flex-col items-start gap-3">
        <UiAlert v-if="mineError" tone="error" class="w-full">
          <p>Chưa tải được danh sách ứng dụng: {{ mineError }}</p>
          <UiButton id="apps-retry" size="sm" class="mt-2" :disabled="!!busy" @click="load">Thử lại</UiButton>
        </UiAlert>
        <ul v-if="shownApps.length" class="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="a in shownApps" :key="a.key" class="flex min-w-0 justify-between gap-3 rounded-card border border-ash bg-canvas p-4 max-sm:items-center sm:flex-col sm:gap-4">
            <div class="flex min-w-0 items-start gap-3">
              <span :id="`app-${a.key}`" :data-accent="a.palette" class="grid size-10 shrink-0 place-items-center rounded-input border text-body font-bold" aria-hidden="true">{{ initials(a.name) }}</span>
              <div class="min-w-0">
                <h2 class="text-title font-semibold wrap-anywhere"><a :href="routeOf('app', { key: a.key })" class="hover:underline">{{ a.name }}</a></h2>
                <p v-if="a.subject && a.subject !== a.name" class="text-small text-steel wrap-anywhere">{{ a.subject }}</p>
              </div>
            </div>
            <a :id="`app-main-${a.key}`" :href="appAction(a).url" class="flex min-h-10 items-center justify-center rounded-button max-sm:max-w-36 max-sm:shrink-0 max-sm:px-3 border px-4 py-2 text-center text-body font-semibold wrap-anywhere"
              :class="appAction(a).urgent ? 'border-blue bg-blue-tint text-blue-deep hover:bg-blue hover:text-canvas' : 'border-smoke bg-canvas text-charcoal hover:bg-paper'">{{ appAction(a).label }}<span class="sr-only"> trong {{ a.name }}</span></a>
          </li>
        </ul>
        <UiButton v-if="!query.trim() && foundApps.length > SHOWN" variant="link" :aria-expanded="showAll" @click="showAll = !showAll">{{ showAll ? 'Thu gọn' : `Xem tất cả ${foundApps.length} ứng dụng` }}</UiButton>
        <div v-if="mine && !known.length" class="w-full rounded-card border border-ash bg-canvas p-5">
          <template v-if="admin">
            <p class="text-body text-steel">Bạn chưa có ứng dụng nào. Chọn một mẫu hoặc tự vẽ {{ t('quyTrinh') }}, PlacetFlow tạo sẵn các trang để làm việc với nó.</p>
            <a id="apps-create" :href="routeOf('canvas')" class="mt-3 inline-flex min-h-10 items-center rounded-button bg-blue px-4 py-2 text-body font-semibold text-canvas hover:bg-blue-deep">Tạo ứng dụng</a>
          </template>
          <p v-else class="text-body text-steel">Bạn chưa có ứng dụng nào. Khi quản trị viên mở một ứng dụng cho nhóm của bạn, ứng dụng sẽ hiện ở đây.</p>
        </div>
        <div v-else-if="!mine && !known.length && !mineError" role="status" aria-label="Đang tải ứng dụng" class="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="n in 3" :key="n" class="flex h-32 items-start gap-3 rounded-card border border-ash bg-canvas p-4"><div class="size-10 rounded-input bg-paper"></div><div class="h-4 w-32 rounded-input bg-paper"></div></div>
        </div>
      </section>

      <section v-if="!query.trim()" aria-labelledby="my-work" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 id="my-work" class="font-display text-heading font-bold">Công việc của tôi</h2>
          <a :href="routeOf('tasks')" class="text-body font-semibold text-blue-deep hover:underline">
            {{ tasksTitle(inboxOf(navContext)) }}<template v-if="taskCount"> · {{ taskCount }}</template>
          </a>
        </div>
        <ListProblem v-if="problem" v-bind="problem" :busy="busy" />
        <div v-if="tasks?.length" :class="card" class="divide-y divide-ash overflow-hidden">
          <a v-for="row in tasks.slice(0, 3)" :key="row.id" :href="routeOf('task', { id: row.id }, { tu: 'home' })"
            class="flex min-h-16 items-center justify-between gap-3 px-4 py-3 text-body hover:bg-paper">
            <span class="min-w-0 wrap-anywhere">
              <strong class="block font-semibold">{{ row.title || row.name }}</strong>
              <span class="text-small text-steel">{{ [row.process, row.title && row.title !== row.name ? row.name : ''].filter(Boolean).join(' · ') }}</span>
            </span>
            <span class="shrink-0 font-semibold text-blue-deep">Xử lý →</span>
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

      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <UiAlert tone="error" class="w-full">Không tải được các công cụ khác: {{ loadError }}</UiAlert>
        <UiButton :disabled="!!busy" @click="load">Thử lại</UiButton>
      </div>

      <div v-else-if="!loaded && busy" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Đang tải các công cụ khác">
        <div v-for="n in 3" :key="n" class="flex min-h-44 flex-col justify-between p-5" :class="card">
          <div class="size-12 rounded-md bg-paper"></div>
          <div class="flex flex-col gap-2">
            <div class="h-4 w-32 rounded-input bg-paper"></div>
            <div class="h-3 w-48 rounded-input bg-paper-soft"></div>
          </div>
        </div>
      </div>

      <div v-else-if="loaded" class="space-y-6">
        <section v-if="visibleApps.length" aria-labelledby="portal-zone-1">
          <h2 id="portal-zone-1" class="mb-3 font-display text-title font-bold">Công cụ khác</h2>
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
