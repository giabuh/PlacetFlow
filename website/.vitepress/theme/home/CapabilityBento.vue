<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, reactive } from 'vue'
import { withBase } from 'vitepress'
import { useInView, useScrollProgress, prefersReducedMotion } from './useInView.ts'
import { vReveal } from './useReveal.ts'

const STATEMENT_WORDS =
  'Dữ liệu ở phòng ban, quyết định ở con người, bằng chứng ở nhật ký.'.split(' ')

const statementRef = ref<HTMLElement | null>(null)
const gridRef = ref<HTMLElement | null>(null)

const progress = useScrollProgress(statementRef, { range: 'center' })
const gridLive = useInView(gridRef, { threshold: 0.12 })

const restartKey = reactive<Record<string, number>>({
  impact: 0,
  blackbox: 0,
  ekg: 0,
  bpmn: 0,
  hub: 0,
  mcp: 0,
})

function restartLoop(id: keyof typeof restartKey) {
  restartKey[id] += 1
}

function onCardPointer(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || prefersReducedMotion()) return
  const card = e.currentTarget as HTMLElement | null
  if (!card) return
  const rect = card.getBoundingClientRect()
  card.style.setProperty('--mx', `${e.clientX - rect.left}px`)
  card.style.setProperty('--my', `${e.clientY - rect.top}px`)
}

function isWordLit(idx: number): boolean {
  const threshold = idx / STATEMENT_WORDS.length
  return progress.value >= threshold
}
</script>

<template>
  <section id="nang-luc" class="pf-sec" aria-labelledby="pf-bento-h2">
    <div class="pf-wrap">
      <div v-reveal class="pf-sec-head pf-bento-head">
        <p class="pf-kicker">Kiến trúc 4 không gian</p>
        <h2 id="pf-bento-h2" class="pf-h2">Đủ 4 không gian <span class="pf-nowrap">H · P · D · I</span></h2>
        <p ref="statementRef" class="pf-statement">
          <template v-for="(word, idx) in STATEMENT_WORDS" :key="`${word}-${idx}`">
            <span class="pf-st-word" :class="{ 'is-lit': isWordLit(idx) }">{{ word }}</span>{{ ' ' }}
          </template>
        </p>
      </div>

      <div ref="gridRef" class="pf-bento" :class="{ 'is-live': gridLive }">
        <!-- A: Impact (span 2) -->
        <a
          :href="withBase('/PROBLEM')"
          class="pf-card pf-card-link pf-cell pf-span-2"
          @mouseenter="restartLoop('impact')"
          @focus="restartLoop('impact')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-blue" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <span class="pf-chip">SQL · RLS · AI</span>
          </div>

          <h3 class="pf-cell-title">Tác động nếu duyệt</h3>
          <p class="pf-cell-desc">
            Ngân sách, tài sản và cảnh báo liên phòng hiện trong 1 giây, kiểm chéo từng số.
          </p>

          <div :key="restartKey.impact" class="pf-vis pf-vis-impact" data-visual aria-hidden="true">
            <div class="pf-vi-row">
              <span>Phòng Marketing · 2026</span>
              <strong>91%</strong>
            </div>
            <div class="pf-vi-track">
              <span class="pf-vi-bar" />
            </div>
            <div class="pf-vi-chips">
              <span class="pf-vi-c pf-vi-c1">+1771% giá</span>
              <span class="pf-vi-c pf-vi-c2">91% ngân sách</span>
              <span class="pf-vi-c pf-vi-c3">52,5 tr cộng dồn</span>
            </div>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Xem bài toán</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <!-- B: Blackbox & QR (span 1) -->
        <a
          :href="withBase('/adr/0009-hop-den-quyet-dinh')"
          class="pf-card pf-card-link pf-cell"
          @mouseenter="restartLoop('blackbox')"
          @focus="restartLoop('blackbox')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-green" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <path d="M14 14h3v3h-3zm4 4h3v3h-3z" />
              </svg>
            </div>
            <span class="pf-chip">SHA-256 · QR</span>
          </div>

          <h3 class="pf-cell-title">Nhật ký &amp; Mã QR</h3>
          <p class="pf-cell-desc">
            Niêm phong số liệu và Điều quy chế lúc ký, phát hiện sửa lén từng byte.
          </p>

          <div :key="restartKey.blackbox" class="pf-vis pf-vis-chain" data-visual aria-hidden="true">
            <div class="pf-chain-node">#112</div>
            <div class="pf-chain-link"><i /></div>
            <div class="pf-chain-node">#113</div>
            <div class="pf-chain-link pf-chain-link-2"><i /></div>
            <div class="pf-chain-node pf-chain-active">#114</div>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Đọc ADR 0009</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <!-- C: EKG Graph (span 1) -->
        <a
          :href="withBase('/adr/0010-ban-sao-so')"
          class="pf-card pf-card-link pf-cell"
          @mouseenter="restartLoop('ekg')"
          @focus="restartLoop('ekg')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-teal" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="4.5" r="2.5" />
                <circle cx="4.5" cy="12" r="2.5" />
                <circle cx="19.5" cy="12" r="2.5" />
                <circle cx="12" cy="19.5" r="2.5" />
                <path d="m10.2 6.3-3.9 3.9M7 12h10m-3.2 5.7 3.9-3.9" />
              </svg>
            </div>
            <span class="pf-chip">JSON-LD · NGSI-LD</span>
          </div>

          <h3 class="pf-cell-title">Dữ liệu tổ chức (EKG)</h3>
          <p class="pf-cell-desc">
            Nối dữ liệu 3 mức không bỏ phần mềm cũ, tua theo ngày và xuất chuẩn W3C.
          </p>

          <div :key="restartKey.ekg" class="pf-vis pf-vis-ekg" data-visual aria-hidden="true">
            <svg viewBox="0 0 220 84" class="pf-ekg-svg">
              <line x1="110" y1="42" x2="36" y2="18" class="pf-ekg-edge" />
              <line x1="110" y1="42" x2="184" y2="18" class="pf-ekg-edge" />
              <line x1="110" y1="42" x2="36" y2="66" class="pf-ekg-edge" />
              <line x1="110" y1="42" x2="184" y2="66" class="pf-ekg-edge" />
              <line x1="110" y1="42" x2="36" y2="18" class="pf-ekg-pulse" />
              <line x1="110" y1="42" x2="184" y2="18" class="pf-ekg-pulse pf-ekg-p2" />
              <line x1="110" y1="42" x2="36" y2="66" class="pf-ekg-pulse pf-ekg-p3" />
              <line x1="110" y1="42" x2="184" y2="66" class="pf-ekg-pulse pf-ekg-p4" />
              <rect x="86" y="29" width="48" height="26" rx="7" class="pf-ekg-hub" />
              <text x="110" y="46" text-anchor="middle" class="pf-ekg-hub-t">EKG</text>
              <circle cx="36" cy="18" r="6" class="pf-ekg-node" />
              <circle cx="184" cy="18" r="6" class="pf-ekg-node" />
              <circle cx="36" cy="66" r="6" class="pf-ekg-node" />
              <circle cx="184" cy="66" r="6" class="pf-ekg-node" />
            </svg>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Đọc ADR 0010</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <!-- D: BPMN / DMN (span 1) -->
        <a
          :href="withBase('/adr/0011-khung-ve-tap-con-bpmn')"
          class="pf-card pf-card-link pf-cell"
          @mouseenter="restartLoop('bpmn')"
          @focus="restartLoop('bpmn')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-amber" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="8" height="8" rx="2" />
                <path d="M7 11v4a2 2 0 0 0 2 2h4" />
                <rect x="13" y="13" width="8" height="8" rx="2" />
              </svg>
            </div>
            <span class="pf-chip">BPMN · DMN</span>
          </div>

          <h3 class="pf-cell-title">Quy chế &amp; Quy trình</h3>
          <p class="pf-cell-desc">
            Gắn Điều quy chế vào luật chạy thật, kéo thả hoặc để AI vẽ nháp rồi chạy thử.
          </p>

          <div :key="restartKey.bpmn" class="pf-vis pf-vis-bpmn" data-visual aria-hidden="true">
            <svg viewBox="0 0 220 84" class="pf-bpmn-svg">
              <path d="M26 42 H60 M106 42 H126 M146 32 L162 20 H196 M146 52 L162 64 H196" class="pf-bpmn-wire" />
              <circle cx="20" cy="42" r="7" class="pf-bpmn-start" />
              <rect x="60" y="28" width="46" height="28" rx="6" class="pf-bpmn-task" />
              <polygon points="136,28 150,42 136,56 122,42" class="pf-bpmn-gw" />
              <rect x="172" y="11" width="38" height="18" rx="5" class="pf-bpmn-end" />
              <rect x="172" y="55" width="38" height="18" rx="5" class="pf-bpmn-end" />
              <circle cx="20" cy="42" r="4.5" class="pf-bpmn-token" />
            </svg>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Đọc ADR 0011</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <!-- E: PlacetFlow Hub (span 1) -->
        <a
          :href="withBase('/guides/VIET_PLUGIN')"
          class="pf-card pf-card-link pf-cell"
          @mouseenter="restartLoop('hub')"
          @focus="restartLoop('hub')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-blue" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22v-5M9 8V2m6 6V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
              </svg>
            </div>
            <span class="pf-chip">20 Plugin</span>
          </div>

          <h3 class="pf-cell-title">PlacetFlow Hub</h3>
          <p class="pf-cell-desc">
            20 plugin ký số Ed25519 chạy tách container: lỗi không sập lõi, thu hồi tự tắt.
          </p>

          <div :key="restartKey.hub" class="pf-vis pf-vis-hub" data-visual aria-hidden="true">
            <div class="pf-hub-grid">
              <span
                v-for="n in 20"
                :key="n"
                class="pf-hub-tile"
                :class="{ 'is-revoked': n === 14 }"
                :style="{ '--d': `${(n - 1) * 90}ms` }"
              />
            </div>
            <div class="pf-hub-note">
              <span>19 bật · ký Ed25519</span>
              <span class="pf-hub-rev">1 thu hồi</span>
            </div>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Viết plugin</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>

        <!-- F: MCP & Chat (span 2) -->
        <a
          :href="withBase('/adr/0015-mcp')"
          class="pf-card pf-card-link pf-cell pf-span-2"
          @mouseenter="restartLoop('mcp')"
          @focus="restartLoop('mcp')"
          @pointermove="onCardPointer"
        >
          <div class="pf-cell-top">
            <div class="pf-ic-tile pf-ic-green" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </svg>
            </div>
            <span class="pf-chip">39 tools · OAuth 2.1</span>
          </div>

          <h3 class="pf-cell-title">Cổng MCP &amp; Chat</h3>
          <p class="pf-cell-desc">
            Nối Claude hoặc Codex giữ đúng RLS và che PII; Bot Mattermost nhắc duyệt 1 chạm.
          </p>

          <div :key="restartKey.mcp" class="pf-vis pf-vis-mcp" data-visual aria-hidden="true">
            <div class="pf-mcp-user">Nhắc Trưởng phòng duyệt hồ sơ phòng Marketing</div>
            <div class="pf-mcp-tool">
              <span class="pf-mcp-dot" />
              <code>chuan_bi_nhac_duyet</code>
              <span class="pf-mcp-badge">xac_nhan</span>
            </div>
            <div class="pf-mcp-reply">Đã xác nhận và gửi nhắc duyệt qua Mattermost</div>
          </div>

          <span class="pf-link pf-cell-link">
            <span class="pf-link-text">Đọc ADR 0015</span>
            <span class="pf-arrow" aria-hidden="true">→</span>
          </span>
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-bento-head {
  max-width: 820px;
}

.pf-nowrap {
  white-space: nowrap;
}

.pf-statement {
  margin: 18px 0 0;
  font-size: clamp(20px, 2.2vw, 27px);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.35;
}

.pf-st-word {
  color: var(--pf-muted);
  opacity: 1;
  transition: color 220ms ease;
}

.pf-st-word.is-lit {
  color: var(--pf-ink);
}

.pf-bento {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}

.pf-cell {
  position: relative;
  overflow: hidden;
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pf-cell > * {
  position: relative;
  z-index: 1;
}

.pf-cell::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(
    260px circle at var(--mx, 50%) var(--my, 50%),
    rgba(37, 99, 235, 0.1),
    transparent 60%
  );
  opacity: 0;
  transition: opacity 0.3s ease;
  pointer-events: none;
  z-index: 0;
}

@media (hover: hover) and (pointer: fine) {
  .pf-cell:hover::before {
    opacity: 1;
  }
}

.pf-span-2 {
  grid-column: span 2;
}

.pf-cell-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.pf-cell-title {
  margin: 4px 0 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
}

.pf-cell-desc {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--pf-slate);
}

.pf-cell-link {
  margin-top: auto;
}

/* Shared mini visual panel */
.pf-vis {
  margin: 8px 0 2px;
  padding: 13px 14px;
  border-radius: 10px;
  border: 1px solid var(--pf-border);
  background: var(--pf-surface-soft);
  min-height: 98px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 9px;
}

/* A: Impact loop */
.pf-vi-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--pf-slate);
}

.pf-vi-row strong {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: var(--pf-ink);
}

.pf-vi-track {
  height: 7px;
  border-radius: 999px;
  background: var(--pf-border);
  overflow: hidden;
}

.pf-vi-bar {
  display: block;
  width: 91%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--pf-slate) 82%, var(--pf-brand) 82%);
  transform-origin: left center;
}

.pf-bento.is-live .pf-vi-bar {
  animation: pf-vi-fill 3.2s var(--pf-ease) infinite;
}

@keyframes pf-vi-fill {
  0% {
    transform: scaleX(0.35);
  }
  45%,
  88% {
    transform: scaleX(1);
  }
  100% {
    transform: scaleX(0.35);
  }
}

.pf-vi-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pf-vi-c {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--pf-surface);
  border: 1px solid var(--pf-border);
  color: var(--pf-ink);
}

.pf-bento.is-live .pf-vi-c1 {
  animation: pf-chip-pop 3.2s ease infinite;
}
.pf-bento.is-live .pf-vi-c2 {
  animation: pf-chip-pop 3.2s ease 0.35s infinite;
}
.pf-bento.is-live .pf-vi-c3 {
  animation: pf-chip-pop 3.2s ease 0.7s infinite;
}

@keyframes pf-chip-pop {
  0%,
  12% {
    border-color: var(--pf-border);
    background: var(--pf-surface);
  }
  25%,
  75% {
    border-color: var(--pf-brand);
    background: var(--pf-ic-blue-bg);
  }
  100% {
    border-color: var(--pf-border);
    background: var(--pf-surface);
  }
}

/* B: Hash chain loop */
.pf-vis-chain {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 0;
}

.pf-chain-node {
  padding: 7px 9px;
  border-radius: 7px;
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--pf-ink);
}

.pf-chain-active {
  border-color: var(--pf-green);
  color: var(--pf-green);
}

.pf-chain-link {
  position: relative;
  flex: 1;
  height: 2px;
  background: var(--pf-border);
  overflow: hidden;
}

.pf-chain-link i {
  position: absolute;
  top: -2px;
  left: -18px;
  width: 18px;
  height: 6px;
  border-radius: 999px;
  background: var(--pf-green);
}

.pf-bento.is-live .pf-chain-link i {
  animation: pf-pulse-slide 3s linear infinite;
}

.pf-bento.is-live .pf-chain-link-2 i {
  animation-delay: 0.75s;
}

@keyframes pf-pulse-slide {
  0% {
    transform: translateX(0);
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
  70% {
    transform: translateX(72px);
    opacity: 1;
  }
  100% {
    transform: translateX(72px);
    opacity: 0;
  }
}

/* C: EKG hub & branches */
.pf-vis-ekg {
  padding: 8px;
}

.pf-ekg-svg {
  width: 100%;
  height: 80px;
}

.pf-ekg-edge {
  stroke: var(--pf-border);
  stroke-width: 1.6;
}

.pf-ekg-pulse {
  stroke: var(--pf-brand);
  stroke-width: 2.2;
  stroke-dasharray: 12 72;
  stroke-dashoffset: 84;
}

.pf-bento.is-live .pf-ekg-pulse {
  animation: pf-ekg-flow 3.2s linear infinite;
}
.pf-bento.is-live .pf-ekg-p2 {
  animation-delay: 0.4s;
}
.pf-bento.is-live .pf-ekg-p3 {
  animation-delay: 0.8s;
}
.pf-bento.is-live .pf-ekg-p4 {
  animation-delay: 1.2s;
}

@keyframes pf-ekg-flow {
  to {
    stroke-dashoffset: 0;
  }
}

.pf-ekg-hub {
  fill: var(--pf-brand);
}

.pf-ekg-hub-t {
  fill: #ffffff;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 11px;
  font-weight: 700;
}

.pf-ekg-node {
  fill: var(--pf-surface);
  stroke: var(--pf-green);
  stroke-width: 2;
}

/* D: BPMN mini diagram */
.pf-vis-bpmn {
  padding: 8px;
}

.pf-bpmn-svg {
  width: 100%;
  height: 80px;
}

.pf-bpmn-wire {
  fill: none;
  stroke: var(--pf-border);
  stroke-width: 1.8;
}

.pf-bpmn-start {
  fill: var(--pf-surface);
  stroke: var(--pf-green);
  stroke-width: 2;
}

.pf-bpmn-task,
.pf-bpmn-end {
  fill: var(--pf-surface);
  stroke: var(--pf-slate);
  stroke-width: 1.5;
}

.pf-bpmn-gw {
  fill: var(--pf-ic-amber-bg);
  stroke: var(--pf-amber-ink);
  stroke-width: 1.6;
}

.pf-bpmn-token {
  fill: var(--pf-brand);
}

.pf-bento.is-live .pf-bpmn-token {
  animation: pf-bpmn-move 3.4s ease-in-out infinite;
}

@keyframes pf-bpmn-move {
  0% {
    transform: translate(0, 0);
  }
  30% {
    transform: translate(63px, 0);
  }
  58% {
    transform: translate(116px, 0);
  }
  85%,
  100% {
    transform: translate(170px, -22px);
  }
}

/* E: 20 plugin tiles */
.pf-hub-grid {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 5px;
}

.pf-hub-tile {
  aspect-ratio: 1;
  border-radius: 4px;
  background: var(--pf-brand);
  opacity: 0.72;
}

.pf-bento.is-live .pf-hub-tile {
  animation: pf-tile-wave 3.6s ease-in-out var(--d) infinite;
}

.pf-hub-tile.is-revoked {
  background: var(--pf-muted);
  opacity: 0.35;
}

.pf-bento.is-live .pf-hub-tile.is-revoked {
  animation: pf-tile-revoke 3.6s ease-in-out infinite;
}

@keyframes pf-tile-wave {
  0%,
  100% {
    opacity: 0.5;
  }
  35% {
    opacity: 1;
  }
}

@keyframes pf-tile-revoke {
  0%,
  30% {
    background: var(--pf-brand);
    opacity: 0.8;
  }
  45%,
  90% {
    background: var(--pf-muted);
    opacity: 0.3;
  }
  100% {
    background: var(--pf-brand);
    opacity: 0.8;
  }
}

.pf-hub-note {
  display: flex;
  justify-content: space-between;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  color: var(--pf-muted);
}

.pf-hub-rev {
  color: var(--pf-amber-ink);
  font-weight: 700;
}

/* F: MCP & Chat loop */
.pf-vis-mcp {
  gap: 7px;
}

.pf-mcp-user {
  align-self: flex-start;
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--pf-surface);
  border: 1px solid var(--pf-border);
  font-size: 12px;
  color: var(--pf-ink);
}

.pf-mcp-tool {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border-radius: 7px;
  background: var(--pf-ic-blue-bg);
  border: 1px solid rgba(37, 99, 235, 0.28);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  color: var(--pf-ic-blue-fg);
}

.pf-mcp-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--pf-brand);
}

.pf-mcp-badge {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--pf-surface);
  color: var(--pf-ink);
  font-size: 10px;
  font-weight: 700;
}

.pf-mcp-reply {
  align-self: flex-end;
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--pf-ic-green-bg);
  color: var(--pf-ic-green-fg);
  font-size: 12px;
  font-weight: 600;
}

.pf-bento.is-live .pf-mcp-tool {
  animation: pf-mcp-step 3.6s ease 0.3s infinite;
}

.pf-bento.is-live .pf-mcp-reply {
  animation: pf-mcp-step 3.6s ease 1s infinite;
}

@keyframes pf-mcp-step {
  0%,
  15% {
    opacity: 0.42;
    transform: translateY(3px);
  }
  30%,
  85% {
    opacity: 1;
    transform: translateY(0);
  }
  100% {
    opacity: 0.42;
    transform: translateY(3px);
  }
}

@media (max-width: 1024px) {
  .pf-bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pf-span-2 {
    grid-column: span 1;
  }
}

@media (max-width: 640px) {
  .pf-bento {
    grid-template-columns: 1fr;
  }
}
</style>
