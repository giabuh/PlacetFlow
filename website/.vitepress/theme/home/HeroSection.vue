<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { withBase } from 'vitepress'
import ApprovalDemo from './ApprovalDemo.vue'
import StackMarquee from './StackMarquee.vue'
import { prefersReducedMotion } from './useInView.ts'

const LEAD_WORDS = ['Mỗi', 'chữ', 'ký', 'duyệt', 'chi', 'đều', 'có'] as const

const heroRef = ref<HTMLElement | null>(null)
const visualRef = ref<HTMLElement | null>(null)

let rafId = 0
let targetX = 0
let targetY = 0
let attached = false

function flushPointer() {
  rafId = 0
  const el = visualRef.value
  if (!el) return
  el.style.setProperty('--px', targetX.toFixed(3))
  el.style.setProperty('--py', targetY.toFixed(3))
}

function onPointerMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const hero = heroRef.value
  if (!hero) return
  const rect = hero.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  targetX = ((e.clientX - rect.left) / rect.width) * 2 - 1
  targetY = ((e.clientY - rect.top) / rect.height) * 2 - 1
  if (!rafId) rafId = window.requestAnimationFrame(flushPointer)
}

function onPointerLeave() {
  targetX = 0
  targetY = 0
  if (!rafId) rafId = window.requestAnimationFrame(flushPointer)
}

onMounted(() => {
  if (prefersReducedMotion()) return
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
  const hero = heroRef.value
  if (!hero) return
  attached = true
  hero.addEventListener('pointermove', onPointerMove, { passive: true })
  hero.addEventListener('pointerleave', onPointerLeave, { passive: true })
})

onBeforeUnmount(() => {
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
  if (attached && heroRef.value) {
    heroRef.value.removeEventListener('pointermove', onPointerMove)
    heroRef.value.removeEventListener('pointerleave', onPointerLeave)
  }
})
</script>

<template>
  <section id="mo-dau" ref="heroRef" class="pf-hero" data-enter aria-labelledby="pf-hero-h1">
    <div class="pf-hero-sweep" aria-hidden="true" />

    <div class="pf-wrap pf-hero-main">
      <div class="pf-hero-grid">
        <div class="pf-hero-copy">
          <div class="pf-eyebrow">
            <span class="pf-eyebrow-dot" aria-hidden="true" />
            <span>OLP 2026 · DX-OS Open-Core · Apache-2.0</span>
          </div>

          <h1 id="pf-hero-h1" class="pf-hero-h1">
            <template v-for="(word, idx) in LEAD_WORDS" :key="`${word}-${idx}`">
              <span class="pf-w" :style="{ '--i': idx }">{{ word }}</span>{{ ' ' }}
            </template>
            <span class="pf-w pf-w-sig" :style="{ '--i': LEAD_WORDS.length }">
              căn&nbsp;cứ.
              <svg
                class="pf-sig-svg"
                viewBox="0 0 220 26"
                fill="none"
                aria-hidden="true"
                focusable="false"
                preserveAspectRatio="none"
              >
                <path
                  class="pf-sig-path"
                  d="M4 19 C 56 6, 146 4, 214 15"
                  stroke="currentColor"
                  stroke-width="5"
                  stroke-linecap="round"
                />
              </svg>
            </span>
          </h1>

          <p class="pf-hero-lede">
            Lớp duyệt chi nguồn mở đặt lên phần mềm sẵn có của doanh nghiệp: AI chuẩn bị số liệu,
            người duyệt quyết định, hộp đen SHA-256 ghi lại.
          </p>

          <div class="pf-hero-ctas">
            <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-primary">
              <span>Đọc tài liệu</span>
              <svg
                class="pf-arrow"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14m-7-7 7 7-7 7" />
              </svg>
            </a>
            <a
              href="https://placetflow.hutech.online:8443"
              target="_blank"
              rel="noopener noreferrer"
              class="pf-btn pf-btn-secondary"
            >
              Mở bản dùng thử
            </a>
          </div>

          <div class="pf-proof-strip" aria-label="Số liệu kiểm chứng">
            <span class="pf-proof-item"><strong>4.535</strong> test pass</span>
            <span class="pf-proof-sep" aria-hidden="true">·</span>
            <span class="pf-proof-item"><strong>15</strong> ADR mở</span>
            <span class="pf-proof-sep" aria-hidden="true">·</span>
            <span class="pf-proof-item"><strong>20</strong> plugin</span>
            <span class="pf-proof-sep" aria-hidden="true">·</span>
            <span class="pf-proof-item"><strong>100%</strong> REUSE 3.3</span>
          </div>
        </div>

        <div ref="visualRef" class="pf-hero-visual">
          <div class="pf-hero-glow" aria-hidden="true" />
          <ApprovalDemo />
        </div>
      </div>
    </div>

    <StackMarquee />
  </section>
</template>

<style scoped>
.pf-hero {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid var(--pf-border);
  background-color: var(--pf-bg);
  background-image:
    radial-gradient(680px 440px at 74% 44%, var(--pf-ledger-glow), transparent 70%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
  background-size: auto, 28px 28px, 28px 28px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  scroll-margin-top: var(--vp-nav-height, 64px);
}

@media (min-width: 1024px) {
  .pf-hero {
    min-height: calc(100svh - var(--vp-nav-height, 64px));
  }
}

.pf-hero-sweep {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.pf-hero-sweep::after {
  content: '';
  position: absolute;
  top: -30%;
  bottom: -30%;
  left: -35%;
  width: 28%;
  background: linear-gradient(90deg, transparent, rgba(37, 99, 235, 0.06), transparent);
  transform: translateX(-100%) skewX(-22deg);
  opacity: 0;
  animation: pf-hero-sweep 9s ease-in-out infinite;
}

@keyframes pf-hero-sweep {
  0%,
  60% {
    transform: translateX(-100%) skewX(-22deg);
    opacity: 0;
  }
  70% {
    opacity: 1;
  }
  100% {
    transform: translateX(520%) skewX(-22deg);
    opacity: 0;
  }
}

.pf-hero-main {
  position: relative;
  z-index: 1;
  padding-top: 40px;
  padding-bottom: 36px;
  margin: auto;
}

@media (min-width: 1024px) {
  .pf-hero-main {
    padding-top: 36px;
    padding-bottom: 28px;
  }
}

.pf-hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
  gap: 44px;
  align-items: center;
}

.pf-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 6px 13px;
  border-radius: var(--pf-r-sm);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  margin-bottom: 20px;
}

.pf-eyebrow-dot {
  position: relative;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--pf-green);
  flex: none;
}

.pf-eyebrow-dot::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--pf-green);
  animation: pf-dot-ring 2.4s ease-out infinite;
}

.pf-hero-h1 {
  margin: 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(38px, 4.9vw, 64px);
  font-weight: 800;
  line-height: 1.08;
  letter-spacing: -0.034em;
  color: var(--pf-ink);
  text-wrap: balance;
}

.pf-w {
  display: inline-block;
}

.pf-w-sig {
  position: relative;
  color: var(--pf-brand);
  padding-bottom: 6px;
}

.pf-sig-svg {
  position: absolute;
  left: -2px;
  right: -2px;
  bottom: -4px;
  width: calc(100% + 4px);
  height: 16px;
  color: var(--pf-amber);
  pointer-events: none;
  overflow: visible;
}

.pf-sig-path {
  stroke-dasharray: 240;
  stroke-dashoffset: 0;
}

.pf-hero-lede {
  margin: 22px 0 0;
  max-width: 52ch;
  font-size: clamp(16px, 1.3vw, 18px);
  line-height: 1.58;
  color: var(--pf-slate);
}

.pf-hero-ctas {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 26px;
}

.pf-proof-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid var(--pf-border);
  font-size: 13.5px;
  color: var(--pf-slate);
}

.pf-proof-item {
  font-variant-numeric: tabular-nums;
}

.pf-proof-item strong {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  color: var(--pf-ink);
}

.pf-proof-sep {
  color: var(--pf-border);
}

.pf-hero-visual {
  position: relative;
  min-width: 0;
}

.pf-hero-glow {
  display: none;
}

@media (min-width: 1024px) {
  .pf-hero-glow {
    display: block;
    position: absolute;
    inset: -8% -6%;
    border-radius: 50%;
    background: radial-gradient(closest-side, var(--pf-ledger-glow), transparent 72%);
    filter: blur(28px);
    pointer-events: none;
    z-index: 0;
    transform: translate3d(calc(var(--px, 0) * 24px), calc(var(--py, 0) * 24px), 0);
    transition: transform 0.55s var(--pf-ease);
  }
}

.pf-hero-visual > :not(.pf-hero-glow) {
  position: relative;
  z-index: 1;
  transform: translate3d(calc(var(--px, 0) * 6px), calc(var(--py, 0) * 6px), 0);
  transition: transform 0.4s var(--pf-ease);
}

@media (max-width: 1023px) {
  .pf-hero-grid {
    grid-template-columns: 1fr;
    gap: 32px;
  }
}

@media (max-width: 639px) {
  .pf-hero-main {
    padding-top: 28px;
    padding-bottom: 28px;
  }

  .pf-hero-ctas .pf-btn {
    width: 100%;
  }
}
</style>

<style>
@media (prefers-reduced-motion: no-preference) {
  html.pf-js .pf-home .pf-w {
    animation: pf-word-in 0.85s var(--pf-ease) both;
    animation-delay: calc(var(--i) * 80ms + 100ms);
  }

  html.pf-js .pf-home .pf-sig-path {
    stroke-dashoffset: 240;
    animation: pf-sig-loop 6s cubic-bezier(0.65, 0, 0.35, 1) 0.9s infinite;
  }

  html.pf-js .pf-home .pf-hero-lede {
    animation: pf-fade-up 0.55s var(--pf-ease) 0.68s both;
  }

  html.pf-js .pf-home .pf-hero-ctas {
    animation: pf-fade-up 0.55s var(--pf-ease) 0.78s both;
  }

  html.pf-js .pf-home .pf-proof-strip {
    animation: pf-fade-up 0.55s var(--pf-ease) 0.88s both;
  }

  html.pf-js .pf-home .pf-hero-visual {
    animation: pf-visual-settle 0.9s var(--pf-ease) 0.16s both;
  }
}

@keyframes pf-word-in {
  from {
    opacity: 0;
    filter: blur(12px);
    transform: translateY(0.45em);
  }
  to {
    opacity: 1;
    filter: blur(0);
    transform: translateY(0);
  }
}

@keyframes pf-sig-loop {
  0% {
    stroke-dashoffset: 240;
  }
  22% {
    stroke-dashoffset: 0;
  }
  78% {
    stroke-dashoffset: 0;
  }
  96%,
  100% {
    stroke-dashoffset: -240;
  }
}

@keyframes pf-fade-up {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pf-visual-settle {
  from {
    transform: scale(0.985);
  }
  to {
    transform: scale(1);
  }
}
</style>
