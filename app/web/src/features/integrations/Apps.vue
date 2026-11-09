<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tier 3 app portal (#/): full-screen landing page after sign-in, rendered outside AppShell (Giao diện V3 Cobalt Slate). -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { config, t, T } from '../../core/terms.js'
import { routeOf } from '../../core/router.js'
import { BOT_TEXT } from './chat-bot.js'
import AppIcon from '../../ui/AppIcon.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiToastStack from '../../ui/UiToastStack.vue'
import { card } from '../../ui/classes.js'

defineProps({
  user: { type: Object, required: true },
  taskCount: { type: Number, default: 0 },
  busy: String,
})
const emit = defineEmits(['logout'])
const run = inject(RUN)
const org = computed(() => config.value.orgName)

const apps = ref([])
const loaded = ref(false)
const loadError = ref('')

const ICON_TONE = {
  workspace: 'border-blue bg-blue-tint text-blue-deep',
  chat: 'border-smoke bg-paper text-blue-deep',
  account: 'border-smoke bg-paper text-violet',
  ekg: 'border-smoke bg-paper text-violet',
  workflow: 'border-smoke bg-green-tint text-green',
  ledger: 'border-smoke bg-amber-tint text-amber',
  app: 'border-smoke bg-paper text-slate',
}
const iconTone = (icon) => ICON_TONE[icon] ?? ICON_TONE.app

const domainTools = computed(() => [
  {
    id: 'ekg',
    name: 'Đồ thị Tri thức (EKG)',
    description: `Liên thông dữ liệu các ${t('phongBan')}, phát hiện xung đột và Bản sao số tổ chức.`,
    url: routeOf('banSao'),
    displayUrl: '#/ban-sao · #/lien-thong',
    icon: 'ekg',
    badge: 'Bản sao số · EKG',
  },
  {
    id: 'workflow',
    name: `Khung vẽ & Quản lý ${T('quyTrinh')}`,
    description: `Thiết kế ${t('quyTrinh')} kéo-thả, trợ lý AI gợi ý và chạy thử bảng luật DMN.`,
    url: routeOf('admin'),
    displayUrl: '#/quan-tri · #/khung-ve',
    icon: 'workflow',
    badge: 'BPMN 2.0 · DMN',
  },
  {
    id: 'ledger',
    name: 'Hộp đen & Kiểm chứng QR',
    description: `Kiểm tra niêm phong quyết định và xác thực ${t('vanBan')} PDF qua chuỗi băm SHA-256.`,
    url: routeOf('hopDen'),
    displayUrl: '#/hop-den · /v/:id',
    icon: 'ledger',
    badge: 'Sổ cái SHA-256',
  },
  {
    id: 'chatbot',
    name: 'Trợ lý Chat @dxos & Kiểm toán',
    description: BOT_TEXT.portalDesc,
    url: `${routeOf('overview')}?chat=1`,
    displayUrl: '#/tong-quan · @dxos · /lệnh',
    icon: 'chat',
    badge: BOT_TEXT.portalBadge,
  },
])

const load = () => run('Đang tải…', async () => {
  loadError.value = ''
  try {
    const res = await api('/apps')
    apps.value = res?.apps ?? []
    loaded.value = true
  } catch (e) {
    loadError.value = e?.message || 'Không tải được danh sách ứng dụng'
  }
})

onMounted(load)
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex min-h-screen flex-col bg-ledger">
    <header class="flex h-16 items-center justify-between gap-3 border-b border-ash bg-canvas px-4 md:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="grid size-9 shrink-0 place-items-center rounded-input border border-blue-deep bg-blue font-display text-small font-extrabold text-canvas shadow-press" aria-hidden="true">DX</span>
        <div class="min-w-0">
          <p class="truncate font-display text-title font-extrabold text-charcoal">DX-OS · Cổng ứng dụng</p>
          <p v-if="org" class="truncate text-micro text-fog">{{ org }}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span role="status" class="sr-only">{{ busy }}</span>
        <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-2.5 py-1 text-micro font-semibold text-green max-sm:hidden">
          <span class="size-1.5 rounded-full bg-green" aria-hidden="true"></span>
          <span>SSO · OIDC</span>
        </span>
        <span class="max-w-44 truncate text-small font-semibold text-charcoal">{{ user.name }}</span>
        <UiButton size="sm" @click="emit('logout')">Đăng xuất</UiButton>
      </div>
    </header>

    <main class="mx-auto flex w-full max-w-portal flex-1 flex-col gap-6 px-4 py-8 md:px-6 md:py-10">
      <!-- Centered Portal Hero & 4-Step Flow Strip -->
      <div class="flex flex-col items-center gap-2.5 text-center">
        <span class="inline-flex items-center gap-2 rounded-pill border border-blue bg-blue-tint px-3 py-1 text-micro font-bold text-blue-deep">
          <span class="size-1.5 rounded-full bg-blue" aria-hidden="true"></span>
          <span>CỔNG ĐIỀU HÀNH DOANH NGHIỆP SỐ<template v-if="org"> · {{ org }}</template></span>
        </span>
        <h1 class="font-display text-page font-extrabold tracking-page text-charcoal wrap-anywhere">Chào {{ user.name }}</h1>
        <p class="max-w-xl text-body text-fog wrap-anywhere">Chọn phân hệ bên dưới để bắt đầu. Bạn đã đăng nhập một lần (SSO) cho toàn bộ hệ thống.</p>

        <div class="mt-1 flex flex-wrap items-center justify-center gap-2" aria-label="Luồng vận hành 4 bước">
          <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-canvas px-3 py-1 text-micro font-semibold text-slate shadow-subtle">
            <span class="grid size-4 place-items-center rounded-full bg-blue text-label font-extrabold text-canvas" aria-hidden="true">1</span>
            <span>Gửi {{ t('deNghi') }}</span>
          </span>
          <span class="text-silver max-sm:hidden" aria-hidden="true">→</span>
          <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-canvas px-3 py-1 text-micro font-semibold text-slate shadow-subtle">
            <span class="grid size-4 place-items-center rounded-full bg-amber text-label font-extrabold text-canvas" aria-hidden="true">2</span>
            <span>Sàng lọc &amp; Duyệt {{ t('hoSo') }}</span>
          </span>
          <span class="text-silver max-sm:hidden" aria-hidden="true">→</span>
          <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-canvas px-3 py-1 text-micro font-semibold text-slate shadow-subtle">
            <span class="grid size-4 place-items-center rounded-full bg-violet text-label font-extrabold text-canvas" aria-hidden="true">3</span>
            <span>Đồ thị &amp; Sổ cái</span>
          </span>
          <span class="text-silver max-sm:hidden" aria-hidden="true">→</span>
          <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-canvas px-3 py-1 text-micro font-semibold text-slate shadow-subtle">
            <span class="grid size-4 place-items-center rounded-full bg-green text-label font-extrabold text-canvas" aria-hidden="true">4</span>
            <span>Cấp {{ t('vanBan') }} QR</span>
          </span>
        </div>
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

      <p v-else-if="loaded && !apps.length" class="text-center text-fog wrap-anywhere">Hiện chưa có ứng dụng nào khả dụng.</p>

      <!-- 2 Separated Zones: Daily SSO Apps & Deep Domain / Governance Modules -->
      <div v-else-if="loaded" class="flex flex-col gap-6">
        <!-- Zone 1: Daily Workspace & SSO Apps -->
        <section aria-labelledby="portal-zone-1" class="rounded-lg border-2 border-card-border bg-canvas/85 p-4 shadow-subtle sm:p-6">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-ash pb-3">
            <div class="flex items-center gap-2.5">
              <span class="rounded-input bg-blue px-2 py-0.5 font-mono text-label font-extrabold tracking-wider uppercase text-canvas shadow-press" aria-hidden="true">VÙNG 01</span>
              <h2 id="portal-zone-1" class="font-display text-heading font-extrabold text-charcoal">Ứng dụng làm việc hàng ngày</h2>
            </div>
            <span class="text-micro font-medium text-fog">Chọn ứng dụng cần dùng (Đã đăng nhập SSO)</span>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <a v-for="a in apps" :key="a.id" :href="a.url"
              :target="a.external ? '_blank' : undefined" :rel="a.external ? 'noopener' : undefined"
              class="group flex min-h-48 min-w-0 flex-col justify-between overflow-hidden transition hover:-translate-y-0.5 hover:border-blue wrap-anywhere"
              :class="[card, a.icon === 'workspace' ? 'border-blue' : '']">
              <div class="flex flex-1 flex-col justify-between gap-3.5 p-5">
                <div class="flex items-start justify-between gap-3">
                  <span class="grid size-13 shrink-0 place-items-center rounded-md border shadow-subtle transition-transform group-hover:scale-105" :class="iconTone(a.icon)" aria-hidden="true">
                    <AppIcon :name="a.icon" />
                  </span>
                  <UiBadge v-if="a.icon === 'workspace' && taskCount > 0" tone="current">{{ taskCount }} việc cần xử lý</UiBadge>
                  <UiBadge v-else-if="a.icon === 'workspace'" tone="current">Trọng tâm</UiBadge>
                  <span v-else class="rounded-pill border border-ash bg-paper-soft px-2.5 py-0.5 text-micro font-semibold text-slate">SSO</span>
                </div>
                <div class="flex flex-col gap-1">
                  <h3 class="font-display text-title font-extrabold text-charcoal group-hover:text-blue-deep">
                    <span>{{ a.name }}</span>
                    <span v-if="a.external" class="sr-only"> (mở thẻ mới)</span>
                  </h3>
                  <p v-if="a.description" class="text-small text-fog">{{ a.description }}</p>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2 border-t border-ash bg-paper/75 px-5 py-2.75">
                <span class="min-w-0 truncate font-mono text-micro text-fog">{{ a.url }}</span>
                <span class="inline-flex shrink-0 items-center gap-1 rounded-input border px-2.5 py-1 text-micro font-bold transition"
                  :class="a.icon === 'workspace'
                    ? 'border-blue-deep bg-blue text-canvas shadow-press group-hover:bg-blue-deep'
                    : 'border-smoke bg-canvas text-charcoal shadow-press-neutral group-hover:border-blue-deep group-hover:bg-blue group-hover:text-canvas'"
                  aria-hidden="true">
                  <span>{{ a.icon === 'workspace' ? 'Mở ứng dụng' : 'Mở' }}</span>
                  <span>{{ a.external ? '↗' : '→' }}</span>
                </span>
              </div>
            </a>
          </div>
        </section>

        <!-- Zone 2: Knowledge Graph, Process Studio & Immutable Ledger -->
        <section aria-labelledby="portal-zone-2" class="rounded-lg border-2 border-card-border bg-canvas/85 p-4 shadow-subtle sm:p-6">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-ash pb-3">
            <div class="flex items-center gap-2.5">
              <span class="rounded-input bg-slate px-2 py-0.5 font-mono text-label font-extrabold tracking-wider uppercase text-canvas shadow-press-neutral" aria-hidden="true">VÙNG 02</span>
              <h2 id="portal-zone-2" class="font-display text-heading font-extrabold text-charcoal">Đồ thị tri thức, {{ T('quyTrinh') }} &amp; Kiểm chứng sổ cái</h2>
            </div>
            <span class="text-micro font-medium text-fog">Dành cho điều hành, quản trị {{ t('quyTrinh') }} và kiểm chứng {{ t('vanBan') }}</span>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <a v-for="d in domainTools" :key="d.id" :href="d.url"
              class="group flex min-h-48 min-w-0 flex-col justify-between overflow-hidden transition hover:-translate-y-0.5 hover:border-blue wrap-anywhere"
              :class="card">
              <div class="flex flex-1 flex-col justify-between gap-3.5 p-5">
                <div class="flex items-start justify-between gap-3">
                  <span class="grid size-13 shrink-0 place-items-center rounded-md border shadow-subtle transition-transform group-hover:scale-105" :class="iconTone(d.icon)" aria-hidden="true">
                    <AppIcon :name="d.icon" />
                  </span>
                  <span class="rounded-pill border border-ash bg-paper-soft px-2.5 py-0.5 text-micro font-semibold text-slate">{{ d.badge }}</span>
                </div>
                <div class="flex flex-col gap-1">
                  <h3 class="font-display text-title font-extrabold text-charcoal group-hover:text-blue-deep">{{ d.name }}</h3>
                  <p class="text-small text-fog">{{ d.description }}</p>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2 border-t border-ash bg-paper/75 px-5 py-2.75">
                <span class="min-w-0 truncate font-mono text-micro text-fog">{{ d.displayUrl }}</span>
                <span class="inline-flex shrink-0 items-center gap-1 rounded-input border border-smoke bg-canvas px-2.5 py-1 text-micro font-bold text-charcoal shadow-press-neutral transition group-hover:border-blue-deep group-hover:bg-blue group-hover:text-canvas" aria-hidden="true">
                  <span>Mở</span>
                  <span>→</span>
                </span>
              </div>
            </a>
          </div>
        </section>
      </div>
    </main>

    <footer class="mx-auto w-full max-w-portal px-4 pb-8 text-center text-small text-fog md:px-6 wrap-anywhere">
      Đăng xuất khỏi DX-OS không tự đóng Chat đang mở; dùng máy chung thì đóng thẻ Chat sau khi dùng.
    </footer>
    <UiToastStack />
  </div>
</template>
