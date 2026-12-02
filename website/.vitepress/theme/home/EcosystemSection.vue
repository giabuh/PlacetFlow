<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { withBase } from 'vitepress'
import { useInView, prefersReducedMotion } from './useInView.ts'
import { vReveal } from './useReveal.ts'

const STATS = [
  { target: 3, label: 'tầng kiến trúc mở' },
  { target: 15, label: 'ADR mở' },
  { target: 20, label: 'plugin ký số' },
  { target: 39, label: 'công cụ MCP' },
] as const

const ECO_CARDS = [
  {
    title: 'Gói ngành (0 SQL)',
    desc: 'Đổi ngành bằng tệp dữ liệu chuẩn hóa.',
    href: '/guides/DEPLOY_FOR_ORGANIZATION',
    external: false,
    tone: 'blue',
  },
  {
    title: 'PlacetFlow Hub',
    desc: '20 plugin ký số Ed25519, thu hồi từ xa.',
    href: 'https://placetflow-hub.baoluu674.workers.dev/',
    external: true,
    tone: 'amber',
  },
  {
    title: 'Cửa MCP (39 tools)',
    desc: 'OAuth 2.1 + PKCE, giữ RLS và che PII.',
    href: '/adr/0015-mcp',
    external: false,
    tone: 'teal',
  },
  {
    title: 'Mattermost & Webhook',
    desc: 'Nhắc duyệt 1 chạm, Webhook ký HMAC.',
    href: '/guides/CONFIGURATION',
    external: false,
    tone: 'green',
  },
] as const

const secRef = ref<HTMLElement | null>(null)
const inView = useInView(secRef, { threshold: 0.25 })

// SSR & reduced-motion: final numbers immediately
const counts = ref<number[]>(STATS.map((s) => s.target))
let rafId = 0
let loopInterval: ReturnType<typeof setInterval> | null = null

function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('vi-VN')
}

function stopLoop() {
  if (loopInterval) {
    clearInterval(loopInterval)
    loopInterval = null
  }
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
  counts.value = STATS.map((s) => s.target)
}

function animateCounts() {
  if (prefersReducedMotion() || document.hidden || !inView.value) {
    counts.value = STATS.map((s) => s.target)
    return
  }
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
  const duration = 1400
  const start = performance.now()
  counts.value = STATS.map(() => 0)

  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    counts.value = STATS.map((s) => s.target * eased)
    if (t < 1) {
      rafId = window.requestAnimationFrame(tick)
    } else {
      counts.value = STATS.map((s) => s.target)
      rafId = 0
    }
  }
  rafId = window.requestAnimationFrame(tick)
}

function startLoop() {
  if (prefersReducedMotion() || document.hidden || !inView.value) return
  if (loopInterval) return
  animateCounts()
  loopInterval = setInterval(animateCounts, 6500)
}

function onVisibilityChange() {
  if (document.hidden) {
    stopLoop()
  } else if (inView.value) {
    startLoop()
  }
}

watch(inView, (visible) => {
  if (prefersReducedMotion()) return
  if (visible && !document.hidden) {
    startLoop()
  } else {
    stopLoop()
  }
})

onMounted(() => {
  if (prefersReducedMotion()) return
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (inView.value && !document.hidden) {
    startLoop()
  }
})

onBeforeUnmount(() => {
  stopLoop()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>

<template>
  <section id="mo-rong" ref="secRef" class="pf-sec pf-sec-navy pf-eco-sec" aria-labelledby="pf-eco-h2">
    <div class="pf-eco-grid-bg" aria-hidden="true" />

    <div class="pf-wrap pf-eco-inner">
      <div v-reveal class="pf-sec-head">
        <p class="pf-kicker">Hệ sinh thái tầng 3</p>
        <h2 id="pf-eco-h2" class="pf-h2">Mở rộng không sửa mã lõi</h2>
        <p class="pf-lede">
          Cắm thêm gói ngành, plugin ký số và công cụ MCP mà không đụng mã nguồn lõi của hệ thống.
        </p>
      </div>

      <dl class="pf-stats">
        <div v-for="(stat, idx) in STATS" :key="stat.label" class="pf-stat">
          <dt class="pf-stat-label">{{ stat.label }}</dt>
          <dd class="pf-stat-num">{{ formatNumber(counts[idx] ?? stat.target) }}</dd>
        </div>
      </dl>

      <div class="pf-eco-cards">
        <a
          v-for="(card, idx) in ECO_CARDS"
          :key="card.title"
          :href="card.external ? card.href : withBase(card.href)"
          :target="card.external ? '_blank' : undefined"
          :rel="card.external ? 'noopener noreferrer' : undefined"
          class="pf-eco-card"
        >
          <div class="pf-eco-ic" :class="`pf-eco-ic-${card.tone}`" aria-hidden="true">
            <svg v-if="idx === 0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
            </svg>
            <svg v-else-if="idx === 1" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
            </svg>
            <svg v-else-if="idx === 2" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z" />
            </svg>
            <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
            </svg>
          </div>

          <h3 class="pf-eco-title">{{ card.title }}</h3>
          <p class="pf-eco-desc">{{ card.desc }}</p>
          <span class="pf-eco-go">
            <span>{{ card.external ? 'Mở cổng Hub' : 'Xem tài liệu' }}</span>
            <span class="pf-arrow" aria-hidden="true">{{ card.external ? '↗' : '→' }}</span>
          </span>
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-eco-sec {
  overflow: hidden;
}

.pf-eco-grid-bg {
  position: absolute;
  inset: -48px;
  pointer-events: none;
  background-image:
    radial-gradient(640px 360px at 82% 18%, rgba(37, 99, 235, 0.24), transparent 70%),
    linear-gradient(90deg, rgba(148, 163, 184, 0.08) 1px, transparent 1px),
    linear-gradient(rgba(148, 163, 184, 0.08) 1px, transparent 1px);
  background-size: auto, 48px 48px, 48px 48px;
  animation: pf-grid-drift 28s linear infinite;
}

@keyframes pf-grid-drift {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(48px, 48px, 0);
  }
}

.pf-eco-inner {
  position: relative;
  z-index: 1;
}

.pf-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin: 0 0 32px;
  padding: 20px 24px;
  border-radius: var(--pf-r-lg);
  border: 1px solid rgba(148, 163, 184, 0.2);
  background: rgba(15, 23, 42, 0.65);
}

.pf-stat {
  display: flex;
  flex-direction: column-reverse;
  gap: 4px;
}

.pf-stat-num {
  margin: 0;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: clamp(28px, 3vw, 40px);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.05;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

.pf-stat-label {
  font-size: 13.5px;
  color: #cbd5e1;
}

.pf-eco-cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}

.pf-eco-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 22px;
  border-radius: var(--pf-r-lg);
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: rgba(15, 23, 42, 0.78);
  color: #f8fafc;
  transition:
    transform 180ms var(--pf-m-ease),
    border-color 180ms var(--pf-m-ease),
    background-color 180ms var(--pf-m-ease);
}

@media (hover: hover) and (pointer: fine) {
  .pf-eco-card:hover {
    transform: translateY(-2px);
    border-color: var(--pf-amber);
    background: rgba(30, 41, 59, 0.88);
  }

  .pf-eco-card:hover .pf-arrow {
    transform: translateX(3px);
  }
}

.pf-eco-ic {
  width: 40px;
  height: 40px;
  border-radius: var(--pf-r-sm);
  display: grid;
  place-items: center;
  border: 1px solid rgba(148, 163, 184, 0.24);
}

.pf-eco-ic-blue {
  background: rgba(37, 99, 235, 0.22);
  color: #93c5fd;
}

.pf-eco-ic-amber {
  background: rgba(245, 179, 1, 0.18);
  color: #fcd34d;
}

.pf-eco-ic-teal {
  background: rgba(13, 148, 136, 0.22);
  color: #5eead4;
}

.pf-eco-ic-green {
  background: rgba(16, 185, 129, 0.2);
  color: #6ee7b7;
}

.pf-eco-title {
  margin: 4px 0 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #ffffff;
}

.pf-eco-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: #cbd5e1;
}

.pf-eco-go {
  margin-top: auto;
  padding-top: 8px;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 700;
  color: #93c5fd;
}

@media (max-width: 1024px) {
  .pf-stats,
  .pf-eco-cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .pf-eco-cards {
    grid-template-columns: 1fr;
  }
}
</style>
