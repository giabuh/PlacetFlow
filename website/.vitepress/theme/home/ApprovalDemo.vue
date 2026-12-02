<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useInView, prefersReducedMotion } from './useInView.ts'

const FULL_HASH = '91d6b1a7e6da5174f7420cf9d62a9836'
const CHIPS = [
  { text: 'Giá +1771% so với thường lệ', tone: 'danger' },
  { text: 'Ngân sách 91% sau khoản này', tone: 'warn' },
  { text: 'Có thể chia nhỏ, cộng lại 52,5 tr', tone: 'warn' },
  { text: 'Sắp có khoản tiếp theo', tone: 'teal' },
] as const

const CHECKS = [
  'Nội dung khớp mã băm',
  'Khớp sổ ghi',
  'Chuỗi sổ ghi nguyên vẹn',
] as const

const rootRef = ref<HTMLElement | null>(null)
const inView = useInView(rootRef, { threshold: 0.2 })

// SSR & reduced-motion start at the complete finished picture (step 8)
const step = ref(8)
const hashChars = ref(FULL_HASH.length)
const isDimming = ref(false)

let stepTimer: ReturnType<typeof setTimeout> | null = null
let hashTimer: ReturnType<typeof setInterval> | null = null
let running = false

const visibleHash = computed(() => FULL_HASH.slice(0, hashChars.value))
const showBar = computed(() => step.value >= 2)
const btnPressed = computed(() => step.value === 5)
const showSeal = computed(() => step.value >= 6)
const showChecks = computed(() => step.value >= 7)
const showStamp = computed(() => step.value >= 8)

function clearTimers() {
  if (stepTimer) {
    clearTimeout(stepTimer)
    stepTimer = null
  }
  if (hashTimer) {
    clearInterval(hashTimer)
    hashTimer = null
  }
}

function startHashTyping() {
  if (hashTimer) clearInterval(hashTimer)
  hashChars.value = 0
  hashTimer = setInterval(() => {
    hashChars.value += 4
    if (hashChars.value >= FULL_HASH.length) {
      hashChars.value = FULL_HASH.length
      if (hashTimer) {
        clearInterval(hashTimer)
        hashTimer = null
      }
    }
  }, 60)
}

function runCycle(fromStep: number) {
  clearTimers()
  if (!running || document.hidden || !inView.value || prefersReducedMotion()) return

  step.value = fromStep
  isDimming.value = false

  if (fromStep === 0) {
    hashChars.value = 0
  }
  if (fromStep === 6) {
    startHashTyping()
  }

  const delays: Record<number, number> = {
    0: 450,
    1: 550,
    2: 550,
    3: 550,
    4: 650,
    5: 650,
    6: 700,
    7: 650,
    8: 2600,
  }

  stepTimer = setTimeout(() => {
    if (fromStep < 8) {
      runCycle(fromStep + 1)
    } else {
      isDimming.value = true
      stepTimer = setTimeout(() => {
        runCycle(0)
      }, 360)
    }
  }, delays[fromStep] ?? 650)
}

function maybeStart(initialDelay = 0) {
  if (prefersReducedMotion() || document.hidden || !inView.value) return
  if (running) return
  running = true
  clearTimers()
  stepTimer = setTimeout(() => {
    if (!running) return
    isDimming.value = true
    stepTimer = setTimeout(() => {
      runCycle(0)
    }, 320)
  }, initialDelay)
}

function pause() {
  running = false
  clearTimers()
  isDimming.value = false
}

function onVisibilityChange() {
  if (document.hidden) {
    pause()
  } else if (inView.value) {
    maybeStart(400)
  }
}

watch(inView, (visible) => {
  if (prefersReducedMotion()) return
  if (visible && !document.hidden) {
    maybeStart(900)
  } else {
    pause()
  }
})

onMounted(() => {
  if (prefersReducedMotion()) {
    step.value = 8
    hashChars.value = FULL_HASH.length
    return
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (inView.value && !document.hidden) {
    maybeStart(1100)
  }
})

onBeforeUnmount(() => {
  pause()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>

<template>
  <div
    ref="rootRef"
    class="pf-demo"
    :class="{ 'is-dimming': isDimming }"
    data-visual
    role="img"
    aria-label="Mô phỏng giao diện duyệt hồ sơ PlacetFlow: phân tích tác động ngân sách 91%, cảnh báo giá tăng 1771% và niêm phong chuỗi băm SHA-256"
  >
    <!-- Window chrome -->
    <div class="pf-demo-bar" aria-hidden="true">
      <div class="pf-demo-dots">
        <span />
        <span />
        <span />
      </div>
      <span class="pf-demo-crumb">Hộp việc / <strong>Trưởng phòng duyệt</strong></span>
      <span class="pf-demo-sso">
        <i class="pf-sso-dot" />
        SSO · Đã xác thực
      </span>
    </div>

    <!-- Request meta -->
    <div class="pf-demo-body" aria-hidden="true">
      <div class="pf-demo-req">
        <span class="pf-req-title">Mua 2 máy in màu cho phòng Marketing</span>
        <span class="pf-req-meta">25 tr · Phòng Marketing</span>
      </div>

      <!-- AI suggestion card -->
      <div class="pf-ai-card">
        <div class="pf-ai-kicker">GỢI Ý CỦA TRỢ LÝ</div>
        <div class="pf-ai-headline">Nên trả lại: giá +1771% so với thường lệ</div>

        <div class="pf-ai-chips">
          <span
            v-for="(chip, idx) in CHIPS"
            :key="chip.text"
            class="pf-ai-chip"
            :class="[`pf-tone-${chip.tone}`, { 'is-on': step >= idx + 1 }]"
          >
            {{ chip.text }}
          </span>
        </div>

        <!-- Budget utilization meter -->
        <div class="pf-meter">
          <div class="pf-meter-track">
            <span class="pf-meter-used" :class="{ 'is-on': showBar }" />
            <span class="pf-meter-add" :class="{ 'is-on': showBar }" />
          </div>
          <div class="pf-meter-row">
            <span>Đã dùng 525,9 tr · khoản này 25 tr · còn 49,1 tr</span>
            <strong class="pf-meter-pct">91%</strong>
          </div>
        </div>

        <!-- Mock action buttons -->
        <div class="pf-mock-actions">
          <span class="pf-mock-btn pf-mock-btn-primary" :class="{ 'is-pressed': btnPressed }">
            Trả lại kèm câu hỏi đã soạn
          </span>
          <span class="pf-mock-btn pf-mock-btn-ghost">Duyệt</span>
        </div>
      </div>

      <!-- SHA-256 Blackbox seal row -->
      <div class="pf-seal" :class="{ 'is-on': showSeal }">
        <div class="pf-seal-head">
          <span class="pf-seal-label">Hộp đen · dòng 114</span>
          <code class="pf-seal-hash">
            {{ visibleHash }}<span v-if="showSeal && hashChars < FULL_HASH.length" class="pf-hash-caret" />
          </code>
        </div>

        <div class="pf-seal-checks">
          <span
            v-for="(label, idx) in CHECKS"
            :key="label"
            class="pf-seal-check"
            :class="{ 'is-on': showChecks }"
            :style="{ transitionDelay: `${idx * 90}ms` }"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {{ label }}
          </span>
        </div>

        <div class="pf-stamp" :class="{ 'is-on': showStamp }">
          <span>ĐÃ NIÊM PHONG</span>
          <small>SHA-256</small>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pf-demo {
  position: relative;
  border-radius: var(--pf-r-lg);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  box-shadow:
    0 1px 2px rgba(11, 19, 36, 0.06),
    0 24px 48px -22px rgba(11, 19, 36, 0.22);
  overflow: hidden;
  text-align: left;
  transition: opacity 280ms ease;
}

.pf-demo.is-dimming {
  opacity: 0.72;
}

.pf-demo-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  background: var(--pf-surface-soft);
  border-bottom: 1px solid var(--pf-border);
  font-size: 12px;
}

.pf-demo-dots {
  display: flex;
  gap: 5px;
  flex: none;
}

.pf-demo-dots span {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--pf-border);
}

.pf-demo-crumb {
  color: var(--pf-slate);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pf-demo-crumb strong {
  color: var(--pf-ink);
  font-weight: 700;
}

.pf-demo-sso {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--pf-green);
  white-space: nowrap;
}

.pf-sso-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--pf-green);
}

.pf-demo-body {
  padding: 14px 16px 16px;
  display: grid;
  gap: 12px;
}

.pf-demo-req {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
}

.pf-req-title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--pf-ink);
}

.pf-req-meta {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: var(--pf-muted);
}

.pf-ai-card {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--pf-border);
  border-left: 3.5px solid var(--pf-red);
  background: var(--pf-bg);
  display: grid;
  gap: 10px;
}

.pf-ai-kicker {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--pf-slate);
}

.pf-ai-headline {
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--pf-red);
  line-height: 1.25;
}

.pf-ai-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pf-ai-chip {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 6px;
  opacity: 0.22;
  transform: translateY(4px) scale(0.96);
  transition: opacity 240ms var(--pf-ease), transform 240ms var(--pf-ease);
}

.pf-ai-chip.is-on {
  opacity: 1;
  transform: translateY(0) scale(1);
}

.pf-tone-danger {
  background: rgba(220, 38, 38, 0.1);
  color: #b91c1c;
}

.pf-tone-warn {
  background: rgba(245, 179, 1, 0.16);
  color: var(--pf-amber-ink);
}

.pf-tone-teal {
  background: rgba(15, 118, 110, 0.12);
  color: var(--pf-green);
}

.pf-meter {
  display: grid;
  gap: 5px;
}

.pf-meter-track {
  position: relative;
  height: 7px;
  border-radius: 999px;
  background: var(--pf-border);
  overflow: hidden;
  display: flex;
}

.pf-meter-used {
  width: 86%;
  height: 100%;
  background: var(--pf-slate);
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 650ms var(--pf-ease);
}

.pf-meter-add {
  width: 5%;
  height: 100%;
  background: var(--pf-brand);
  transform-origin: left center;
  transform: scaleX(0);
  transition: transform 450ms var(--pf-ease) 280ms;
}

.pf-meter-used.is-on,
.pf-meter-add.is-on {
  transform: scaleX(1);
}

.pf-meter-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--pf-muted);
}

.pf-meter-pct {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: var(--pf-ink);
  font-variant-numeric: tabular-nums;
}

.pf-mock-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 2px;
}

.pf-mock-btn {
  display: inline-flex;
  align-items: center;
  padding: 6px 12px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 700;
  transition: transform 120ms ease, box-shadow 120ms ease;
}

.pf-mock-btn-primary {
  background: var(--pf-brand-fill);
  color: #ffffff;
  box-shadow: 0 2px 0 0 #1e40af;
}

.pf-mock-btn-primary.is-pressed {
  transform: translateY(1.5px) scale(0.97);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.28);
}

.pf-mock-btn-ghost {
  background: var(--pf-surface);
  color: var(--pf-ink);
  border: 1px solid var(--pf-border);
}

/* Seal panel */
.pf-seal {
  position: relative;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--pf-border);
  background: var(--pf-surface-soft);
  display: grid;
  gap: 8px;
  opacity: 0.45;
  transition: opacity 280ms ease, border-color 280ms ease;
}

.pf-seal.is-on {
  opacity: 1;
  border-color: rgba(15, 118, 110, 0.35);
}

.pf-seal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}

.pf-seal-label {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--pf-ink);
}

.pf-seal-hash {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  color: var(--pf-muted);
  word-break: break-all;
}

.pf-hash-caret {
  display: inline-block;
  width: 6px;
  height: 11px;
  margin-left: 2px;
  vertical-align: middle;
  background: var(--pf-brand);
  animation: pf-caret 0.9s steps(1) infinite;
}

.pf-seal-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  padding-right: 112px;
}

.pf-seal-check {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--pf-green);
  opacity: 0.2;
  transform: translateY(3px);
  transition: opacity 220ms ease, transform 220ms var(--pf-ease);
}

.pf-seal-check.is-on {
  opacity: 1;
  transform: translateY(0);
}

.pf-stamp {
  position: absolute;
  right: 12px;
  bottom: 10px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1.5px solid var(--pf-amber-ink);
  background: rgba(245, 179, 1, 0.14);
  color: var(--pf-amber-ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  text-align: center;
  line-height: 1.15;
  opacity: 0;
  transform: scale(1.6) rotate(-14deg);
  pointer-events: none;
}

.pf-stamp span {
  display: block;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.05em;
}

.pf-stamp small {
  display: block;
  font-size: 8.5px;
  font-weight: 700;
  opacity: 0.9;
}

.pf-stamp.is-on {
  animation: pf-stamp-drop 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@media (max-width: 479px) {
  .pf-seal-checks {
    padding-right: 0;
  }

  .pf-stamp {
    position: static;
    justify-self: start;
    transform: none;
  }

  .pf-stamp.is-on {
    animation: none;
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-ai-chip,
  .pf-seal,
  .pf-seal-check,
  .pf-stamp {
    opacity: 1;
    transform: none;
  }

  .pf-stamp {
    transform: rotate(-8deg);
  }

  .pf-meter-used,
  .pf-meter-add {
    transform: scaleX(1);
  }
}
</style>

<style>
.dark .pf-home .pf-tone-danger {
  background: rgba(248, 113, 113, 0.16);
  color: #fca5a5;
}

.dark .pf-home .pf-tone-warn {
  background: rgba(251, 191, 36, 0.16);
  color: #fde68a;
}

.dark .pf-home .pf-tone-teal {
  background: rgba(45, 212, 191, 0.16);
  color: #5eead4;
}

.dark .pf-home .pf-seal-check {
  color: #5eead4;
}

.dark .pf-home .pf-stamp {
  border-color: var(--pf-amber);
  background: rgba(251, 191, 36, 0.14);
  color: var(--pf-amber);
}
</style>
