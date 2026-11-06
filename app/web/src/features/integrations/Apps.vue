<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tier 3 app portal (#/): full-screen landing page after sign-in, rendered outside AppShell. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { RUN, RELOAD } from '../../core/run.js'
import { config } from '../../core/terms.js'
import AppIcon from '../../ui/AppIcon.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiToastStack from '../../ui/UiToastStack.vue'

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
  workspace: 'bg-blue-tint text-blue-deep',
  chat: 'bg-green-tint text-green',
  account: 'bg-paper text-violet',
  app: 'bg-paper text-slate',
}
const iconTone = (icon) => ICON_TONE[icon] ?? ICON_TONE.app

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
  <div class="flex min-h-screen flex-col bg-paper-soft">
    <header class="flex h-16 items-center justify-between gap-3 border-b border-ash bg-canvas px-4 md:px-6">
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="grid size-8 shrink-0 place-items-center rounded-button bg-blue text-micro font-semibold text-canvas" aria-hidden="true">DX</span>
        <div class="min-w-0">
          <p class="truncate text-title font-semibold">DX-OS</p>
          <p v-if="org" class="truncate text-micro text-fog">{{ org }}</p>
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <span role="status" class="sr-only">{{ busy }}</span>
        <span class="max-w-44 truncate text-small font-medium text-slate">{{ user.name }}</span>
        <UiButton size="sm" @click="emit('logout')">Đăng xuất</UiButton>
      </div>
    </header>

    <main class="mx-auto flex w-full max-w-portal flex-1 flex-col gap-6 px-4 py-8 md:px-6 md:py-12">
      <div class="flex flex-col gap-1.5">
        <h1 class="font-display text-page font-bold wrap-anywhere">Chào {{ user.name }}</h1>
        <p class="text-fog wrap-anywhere">Chọn ứng dụng để bắt đầu. Bạn đã đăng nhập một lần cho tất cả.</p>
      </div>

      <div v-if="loadError" class="flex flex-col items-start gap-3">
        <UiAlert tone="error" class="w-full">Không tải được danh sách ứng dụng: {{ loadError }}</UiAlert>
        <UiButton :disabled="!!busy" @click="load">Thử lại</UiButton>
      </div>

      <div v-else-if="!loaded && busy" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Đang tải danh sách ứng dụng">
        <div v-for="n in 3" :key="n" class="flex min-h-40 flex-col justify-between rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas shadow-lift p-5">
          <div class="size-12 rounded-card bg-paper"></div>
          <div class="flex flex-col gap-2">
            <div class="h-4 w-32 rounded-input bg-paper"></div>
            <div class="h-3 w-48 rounded-input bg-paper-soft"></div>
          </div>
        </div>
      </div>

      <p v-else-if="loaded && !apps.length" class="text-fog wrap-anywhere">Hiện chưa có ứng dụng nào khả dụng.</p>

      <div v-else-if="loaded" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <a v-for="a in apps" :key="a.id" :href="a.url"
          :target="a.external ? '_blank' : undefined" :rel="a.external ? 'noopener' : undefined"
          class="group flex min-h-40 min-w-0 flex-col justify-between gap-4 rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas shadow-lift p-5 transition-colors hover:border-blue wrap-anywhere">
          <div class="flex items-start justify-between gap-3">
            <span class="grid size-12 shrink-0 place-items-center rounded-card" :class="iconTone(a.icon)" aria-hidden="true">
              <AppIcon :name="a.icon" />
            </span>
            <UiBadge v-if="a.icon === 'workspace' && taskCount > 0" tone="current">{{ taskCount }} việc cần xử lý</UiBadge>
            <span v-else-if="a.external" class="text-small text-fog group-hover:text-blue-deep" aria-hidden="true">↗</span>
          </div>
          <div class="flex flex-col gap-1">
            <h2 class="font-display text-title font-bold text-charcoal group-hover:text-blue-deep">
              <span>{{ a.name }}</span>
              <span v-if="a.external" class="sr-only"> (mở thẻ mới)</span>
            </h2>
            <p v-if="a.description" class="text-small text-fog">{{ a.description }}</p>
          </div>
        </a>
      </div>
    </main>

    <footer class="mx-auto w-full max-w-portal px-4 pb-8 text-small text-fog md:px-6 wrap-anywhere">
      Đăng xuất khỏi DX-OS không tự đóng Chat đang mở; dùng máy chung thì đóng thẻ Chat sau khi dùng.
    </footer>
    <UiToastStack />
  </div>
</template>
