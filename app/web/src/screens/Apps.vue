<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- App portal (#/ung-dung): lists the applications behind the single gateway and single Keycloak sign-in. -->
<script setup>
import { ref, inject, watch, onMounted } from 'vue'
import { api } from '../api.js'
import { RUN, RELOAD } from '../run.js'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'

defineProps({ busy: String })
const run = inject(RUN)

const apps = ref([])
const loaded = ref(false)
const loadError = ref('')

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
  <div class="flex flex-col gap-4">
    <UiAlert>
      <p class="wrap-anywhere">Bạn chỉ đăng nhập một lần. Các ứng dụng dưới đây dùng chung phiên đăng nhập đó nên không hỏi lại mật khẩu.</p>
      <p class="mt-1 text-small text-fog wrap-anywhere">Đăng xuất khỏi DX-OS không tự đóng Chat đang mở; dùng máy chung thì đóng thẻ Chat sau khi dùng.</p>
    </UiAlert>

    <div v-if="loadError" class="flex flex-col items-start gap-3">
      <UiAlert tone="error" class="w-full">Không tải được danh sách ứng dụng: {{ loadError }}</UiAlert>
      <UiButton :disabled="!!busy" @click="load">Thử lại</UiButton>
    </div>

    <p v-else-if="!loaded && busy" class="text-fog">Đang tải danh sách ứng dụng…</p>
    <p v-else-if="loaded && !apps.length" class="text-fog wrap-anywhere">Hiện chưa có ứng dụng nào khả dụng.</p>

    <div v-else-if="loaded" class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <article v-for="a in apps" :key="a.id" :aria-label="a.name"
        class="flex min-w-0 flex-col justify-between gap-3 rounded-card border border-ash bg-canvas p-4.5 wrap-anywhere">
        <div class="flex flex-col gap-1">
          <h2 class="text-title font-semibold">{{ a.name }}</h2>
          <p v-if="a.description" class="text-small text-fog">{{ a.description }}</p>
        </div>
        <div class="pt-1">
          <a v-if="a.external" :href="a.url" target="_blank" rel="noopener"
            class="inline-flex h-8 items-center gap-1.5 rounded-button border border-ash bg-canvas px-3 text-small font-medium text-charcoal hover:bg-paper">
            <span>Mở</span>
            <span aria-hidden="true">↗</span>
            <span class="sr-only"> (mở thẻ mới)</span>
          </a>
          <a v-else :href="a.url"
            class="inline-flex h-8 items-center gap-1.5 rounded-button border border-ash bg-canvas px-3 text-small font-medium text-charcoal hover:bg-paper">
            <span>Mở</span>
          </a>
        </div>
      </article>
    </div>
  </div>
</template>
