<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useInView, prefersReducedMotion } from './useInView.ts'
import { vReveal } from './useReveal.ts'

const AI_SUMMARY = 'Nên yêu cầu bổ sung: giá +1771% so với thường lệ'

const secRef = ref<HTMLElement | null>(null)
const inView = useInView(secRef, { threshold: 0.08 })

// SSR & reduced-motion state: all 4 steps complete (stage = 4)
const stage = ref(4)
const typedChars = ref(AI_SUMMARY.length)
const canReplay = ref(true)

let stepTimer: ReturnType<typeof setTimeout> | null = null
let typeTimer: ReturnType<typeof setInterval> | null = null
let running = false

const connectorScale = computed(() => {
  if (stage.value <= 0) return 0
  if (stage.value >= 4) return 1
  return stage.value / 3
})

const typedText = computed(() => AI_SUMMARY.slice(0, typedChars.value))

function clearTimers() {
  if (stepTimer) {
    clearTimeout(stepTimer)
    stepTimer = null
  }
  if (typeTimer) {
    clearInterval(typeTimer)
    typeTimer = null
  }
}

function showFinal() {
  running = false
  clearTimers()
  stage.value = 4
  typedChars.value = AI_SUMMARY.length
}

function typeSummary() {
  if (typeTimer) clearInterval(typeTimer)
  typedChars.value = 0
  typeTimer = setInterval(() => {
    typedChars.value += 2
    if (typedChars.value >= AI_SUMMARY.length) {
      typedChars.value = AI_SUMMARY.length
      if (typeTimer) {
        clearInterval(typeTimer)
        typeTimer = null
      }
    }
  }, 24)
}

function advance(idx: number) {
  clearTimers()
  if (!running || !inView.value || document.hidden || prefersReducedMotion()) {
    showFinal()
    return
  }
  stage.value = idx
  if (idx === 2) {
    typeSummary()
  }
  if (idx < 4) {
    stepTimer = setTimeout(() => {
      advance(idx + 1)
    }, 1100)
  } else {
    stepTimer = setTimeout(() => {
      if (!running || !inView.value || document.hidden || prefersReducedMotion()) {
        showFinal()
        return
      }
      stage.value = -1
      typedChars.value = 0
      stepTimer = setTimeout(() => {
        advance(0)
      }, 450)
    }, 2600)
  }
}

function replay() {
  if (prefersReducedMotion()) {
    showFinal()
    return
  }
  running = true
  typedChars.value = 0
  advance(0)
}

function onVisibilityChange() {
  if (document.hidden) {
    showFinal()
  } else if (inView.value && !prefersReducedMotion() && !running) {
    replay()
  }
}

function stepState(idx: number): 'wait' | 'on' | 'done' {
  if (stage.value > idx) return 'done'
  if (stage.value === idx) return 'on'
  return 'wait'
}

watch(inView, (visible) => {
  if (prefersReducedMotion()) return
  if (visible && !document.hidden) {
    if (!running) replay()
  } else {
    showFinal()
  }
})

onMounted(() => {
  if (prefersReducedMotion()) {
    canReplay.value = false
    showFinal()
    return
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (inView.value && !document.hidden) {
    replay()
  }
})

onBeforeUnmount(() => {
  running = false
  clearTimers()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>

<template>
  <section id="quy-trinh" ref="secRef" class="pf-sec" aria-labelledby="pf-pipe-h2">
    <div class="pf-wrap">
      <div class="pf-pipe-head">
        <div v-reveal class="pf-sec-head pf-pipe-head-copy">
          <p class="pf-kicker">Tác động nếu duyệt</p>
          <h2 id="pf-pipe-h2" class="pf-h2">Bốn bước trước khi hồ sơ tới tay người duyệt</h2>
          <p class="pf-lede">
            Số liệu đọc theo quyền của người duyệt, Điều quy chế đối chiếu bằng DMN, AI chỉ tóm tắt,
            nhật ký quyết định ghi lại lúc ký.
          </p>
        </div>

        <button
          v-if="canReplay"
          type="button"
          class="pf-btn pf-btn-secondary pf-replay-btn"
          @click="replay"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span>Chạy lại</span>
        </button>
      </div>

      <div class="pf-pipe-stage">
        <div class="pf-pipe-rail" aria-hidden="true">
          <span class="pf-pipe-rail-fill" :style="{ transform: `scaleX(${connectorScale})` }" />
        </div>

        <ol class="pf-pipe-grid">
          <!-- Step 1 -->
          <li class="pf-card pf-step" :class="`is-${stepState(0)}`">
            <div class="pf-step-top">
              <div class="pf-step-badge" aria-hidden="true">
                <span class="pf-step-ring" />
                <span class="pf-step-core">
                  <svg
                    v-if="stepState(0) === 'done'"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span v-else>01</span>
                </span>
              </div>
              <span class="pf-chip">PostgreSQL RLS · PostgREST</span>
            </div>

            <h3 class="pf-step-title">Đọc số liệu theo quyền</h3>
            <p class="pf-step-desc">Truy vấn trực tiếp ngân sách, tài sản và định mức theo đúng phạm vi vai trò.</p>

            <div class="pf-mini" data-visual aria-hidden="true">
              <div class="pf-mini-bar">
                <span class="pf-mini-used" />
                <span class="pf-mini-add" />
              </div>
              <div class="pf-mini-mono">Đã dùng 525,9 tr · khoản này 25 tr · còn 49,1 tr</div>
            </div>
          </li>

          <!-- Step 2 -->
          <li class="pf-card pf-step" :class="`is-${stepState(1)}`">
            <div class="pf-step-top">
              <div class="pf-step-badge" aria-hidden="true">
                <span class="pf-step-ring" />
                <span class="pf-step-core">
                  <svg
                    v-if="stepState(1) === 'done'"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span v-else>02</span>
                </span>
              </div>
              <span class="pf-chip">Flowable DMN</span>
            </div>

            <h3 class="pf-step-title">Đối chiếu Điều quy chế</h3>
            <p class="pf-step-desc">Bảng quyết định DMN kiểm tra định mức chi, tách nhỏ hồ sơ và đúng cấp duyệt.</p>

            <div class="pf-mini pf-mini-chips" data-visual aria-hidden="true">
              <span class="pf-rule-pill">Điều 2 · Định mức chi</span>
              <span class="pf-rule-pill">Điều 3 · Chia nhỏ</span>
              <span class="pf-rule-pill">Điều 4 · Thẩm quyền</span>
            </div>
          </li>

          <!-- Step 3 -->
          <li class="pf-card pf-step" :class="`is-${stepState(2)}`">
            <div class="pf-step-top">
              <div class="pf-step-badge" aria-hidden="true">
                <span class="pf-step-ring" />
                <span class="pf-step-core">
                  <svg
                    v-if="stepState(2) === 'done'"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span v-else>03</span>
                </span>
              </div>
              <span class="pf-chip">Ollama Qwen3 cục bộ</span>
            </div>

            <h3 class="pf-step-title">AI tóm tắt tác động</h3>
            <p class="pf-step-desc">Diễn giải các yếu tố đã tính sẵn, không tự bịa số liệu và không quyết thay người.</p>

            <div class="pf-mini pf-mini-quote" data-visual aria-hidden="true">
              <span class="pf-mini-quote-text">
                {{ typedText || 'Đang tổng hợp các yếu tố...' }}
                <span v-if="stepState(2) === 'on'" class="pf-mini-caret" />
              </span>
            </div>
          </li>

          <!-- Step 4 -->
          <li class="pf-card pf-step" :class="`is-${stepState(3)}`">
            <div class="pf-step-top">
              <div class="pf-step-badge" aria-hidden="true">
                <span class="pf-step-ring" />
                <span class="pf-step-core">
                  <svg
                    v-if="stepState(3) === 'done'"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span v-else>04</span>
                </span>
              </div>
              <span class="pf-chip">SHA-256</span>
            </div>

            <h3 class="pf-step-title">Người ký, nhật ký ghi</h3>
            <p class="pf-step-desc">Niêm phong nguyên văn Điều quy chế và con số lúc bấm duyệt vào chuỗi sổ ghi.</p>

            <div class="pf-mini pf-mini-checks" data-visual aria-hidden="true">
              <span><strong>Đạt</strong> Nội dung khớp mã băm</span>
              <span><strong>Đạt</strong> Khớp sổ ghi</span>
              <span><strong>Đạt</strong> Chuỗi sổ ghi nguyên vẹn</span>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-pipe-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 36px;
}

.pf-pipe-head-copy {
  margin-bottom: 0;
}

.pf-replay-btn {
  flex: none;
}

.pf-pipe-stage {
  position: relative;
}

.pf-pipe-rail {
  display: none;
}

@media (min-width: 1025px) {
  .pf-pipe-rail {
    display: block;
    position: absolute;
    top: 38px;
    left: 44px;
    right: 44px;
    height: 2px;
    background: var(--pf-border);
    z-index: 0;
  }

  .pf-pipe-rail-fill {
    display: block;
    height: 100%;
    width: 100%;
    transform-origin: left center;
    background: linear-gradient(90deg, var(--pf-brand) 0%, var(--pf-green) 100%);
    transition: transform 650ms var(--pf-ease);
  }
}

.pf-pipe-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pf-step {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  opacity: 0.84;
  transition: opacity 320ms var(--pf-ease), border-color 320ms var(--pf-ease), box-shadow 320ms var(--pf-ease);
}

.pf-step.is-on,
.pf-step.is-done {
  opacity: 1;
}

.pf-step.is-on {
  border-color: var(--pf-brand);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.14);
}

.pf-step.is-done {
  border-color: rgba(15, 118, 110, 0.36);
}

.pf-step-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pf-step-badge {
  position: relative;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  padding: 2px;
  display: grid;
  place-items: center;
  background: var(--pf-border);
  flex: none;
  overflow: hidden;
}

.pf-step-ring {
  position: absolute;
  inset: -40%;
  opacity: 0;
  background: conic-gradient(from 0deg, var(--pf-brand), var(--pf-amber), transparent 65%);
}

.pf-step.is-on .pf-step-ring {
  opacity: 1;
  animation: pf-ring-spin 1.1s linear infinite;
}

@keyframes pf-ring-spin {
  to {
    transform: rotate(360deg);
  }
}

.pf-step-core {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  border-radius: 8px;
  background: var(--pf-surface);
  display: grid;
  place-items: center;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  color: var(--pf-ink);
  transition: background-color 240ms ease, color 240ms ease;
}

.pf-step.is-done .pf-step-core {
  background: var(--pf-green);
  color: #ffffff;
}

.pf-step-title {
  margin: 2px 0 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--pf-ink);
}

.pf-step-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.55;
  color: var(--pf-slate);
}

.pf-mini {
  margin-top: auto;
  padding: 11px 12px;
  border-radius: 10px;
  background: var(--pf-surface-soft);
  border: 1px solid var(--pf-border);
  display: grid;
  gap: 7px;
}

.pf-mini-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--pf-border);
  overflow: hidden;
  display: flex;
}

.pf-mini-used {
  width: 86%;
  height: 100%;
  background: var(--pf-slate);
}

.pf-mini-add {
  width: 5%;
  height: 100%;
  background: var(--pf-brand);
}

.pf-mini-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.45;
  color: var(--pf-slate);
}

.pf-mini-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.pf-rule-pill {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  font-weight: 600;
  padding: 3px 7px;
  border-radius: 6px;
  background: var(--pf-surface);
  border: 1px solid var(--pf-border);
  color: var(--pf-ink);
}

.pf-mini-quote-text {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--pf-red);
}

.pf-mini-caret {
  display: inline-block;
  width: 6px;
  height: 12px;
  margin-left: 2px;
  vertical-align: middle;
  background: var(--pf-brand);
  animation: pf-caret 0.9s steps(1) infinite;
}

.pf-mini-checks {
  gap: 5px;
}

.pf-mini-checks span {
  font-size: 11.5px;
  color: var(--pf-slate);
  display: flex;
  align-items: center;
  gap: 6px;
}

.pf-mini-checks strong {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--pf-ic-green-bg);
  color: var(--pf-ic-green-fg);
}

@media (max-width: 1024px) {
  .pf-pipe-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .pf-pipe-grid {
    grid-template-columns: 1fr;
  }

  .pf-replay-btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-step {
    opacity: 1;
  }
}
</style>
