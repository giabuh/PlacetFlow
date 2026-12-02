<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useRoute } from 'vitepress'

const progress = ref(0)
const route = useRoute()
let rafId = 0

function update() {
  rafId = 0
  const el = document.documentElement
  const max = el.scrollHeight - window.innerHeight
  progress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
}

function schedule() {
  if (!rafId) rafId = window.requestAnimationFrame(update)
}

onMounted(() => {
  update()
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule, { passive: true })
})

watch(
  () => route.path,
  () => {
    if (typeof window === 'undefined') return
    void nextTick(() => schedule())
  },
)

onBeforeUnmount(() => {
  if (rafId) window.cancelAnimationFrame(rafId)
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
})
</script>

<template>
  <div class="pf-reading-progress" aria-hidden="true">
    <div class="pf-reading-progress-bar" :style="{ transform: `scaleX(${progress})` }" />
  </div>
</template>

<style scoped>
.pf-reading-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  z-index: 19;
  pointer-events: none;
  background: transparent;
}

@media (min-width: 960px) {
  .pf-reading-progress {
    top: var(--vp-nav-height, 64px);
    z-index: 25;
  }
}

.pf-reading-progress-bar {
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--pf-brand, #2563eb) 0%, var(--pf-amber, #f5b301) 100%);
  will-change: transform;
}
</style>
