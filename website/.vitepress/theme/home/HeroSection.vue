<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { withBase } from 'vitepress'
import HeroOrbit from './HeroOrbit.vue'
</script>

<template>
  <section id="mo-dau" class="pf-hero" aria-labelledby="pf-hero-h1">
    <div class="pf-hero-inner">
      <div class="pf-eyebrow">
        <span class="pf-eyebrow-dot" aria-hidden="true" />
        <span>OLP 2026 · DX-OS Open-Core · Apache-2.0</span>
      </div>

      <HeroOrbit />

      <h1 id="pf-hero-h1" class="pf-wordmark">PlacetFlow</h1>

      <p class="pf-subheadline">Một lõi nguồn mở, cắm thêm plugin cho mọi quy trình làm việc</p>

      <p class="pf-lede">
        PlacetFlow là một phần mềm số hóa quy trình làm việc thủ công sang có cơ sở và vận hành trực
        tuyến, cho người duyệt xem trước tác động ngân sách và tiền lệ của một đề nghị, rồi lưu lại
        căn cứ tại thời điểm họ quyết định.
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
          Dùng thử trực tuyến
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
  </section>
</template>

<style scoped>
.pf-hero {
  --pf-word-cycle: 3.2s;

  position: relative;
  overflow: hidden;
  min-height: calc(100svh - var(--vp-nav-height, 64px));
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--pf-bg);
  background-image:
    radial-gradient(760px 440px at 50% 32%, rgba(37, 99, 235, 0.11), transparent 72%),
    radial-gradient(480px 300px at 50% 34%, rgba(245, 179, 1, 0.085), transparent 70%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
  background-size: auto, auto, 28px 28px, 28px 28px;
  padding: 18px 24px 36px;
  border-bottom: 1px solid var(--pf-border);
  scroll-margin-top: var(--vp-nav-height, 64px);
}

.pf-hero-inner {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 1080px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.pf-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 5px 14px;
  border-radius: 8px;
  border: 1px solid var(--pf-border);
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 2px 10px rgba(11, 19, 36, 0.04);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  margin-bottom: 6px;
}

.pf-eyebrow-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--pf-green);
  box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.16);
  animation: pf-dot-pulse 2.4s ease-in-out infinite;
}

@keyframes pf-dot-pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.16);
  }
}

.pf-wordmark {
  margin: 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(50px, 8.2vw, 118px);
  font-weight: 800;
  letter-spacing: -0.048em;
  line-height: 0.98;
  color: var(--pf-ink);
  background-image: linear-gradient(
    108deg,
    var(--pf-ink) 0%,
    var(--pf-ink) 39%,
    #2563eb 45%,
    #f5b301 50%,
    #1d4ed8 55%,
    var(--pf-ink) 61%,
    var(--pf-ink) 100%
  );
  background-size: 300% 100%;
  background-position: 100% 50%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: pf-word-rhythm var(--pf-word-cycle) infinite;
}

@keyframes pf-word-rhythm {
  0% {
    background-position: 100% 50%;
    animation-timing-function: cubic-bezier(0.25, 0.55, 0.35, 1);
  }
  42% {
    background-position: 50.9% 50%;
  }
  52% {
    background-position: 50.9% 50%;
    animation-timing-function: cubic-bezier(0.55, 0, 0.8, 0.45);
  }
  78%,
  100% {
    background-position: 0% 50%;
  }
}

.pf-subheadline {
  margin: 12px 0 0;
  font-size: clamp(17px, 1.8vw, 22px);
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
  max-width: 660px;
  text-wrap: balance;
}

.pf-lede {
  margin: 7px 0 0;
  font-size: clamp(14.5px, 1.15vw, 16px);
  line-height: 1.58;
  color: var(--pf-slate);
  max-width: 68ch;
}

.pf-hero-ctas {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

.pf-proof-strip {
  margin-top: 16px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px 14px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--pf-muted);
}

.pf-proof-item {
  font-variant-numeric: tabular-nums;
}

.pf-proof-item strong {
  color: var(--pf-ink);
  font-weight: 700;
}

.pf-proof-sep {
  color: var(--pf-border);
}

@media (max-width: 767px) {
  .pf-hero {
    padding: 16px 16px 36px;
    align-items: flex-start;
  }

  .pf-eyebrow {
    font-size: 10px;
    padding: 5px 10px;
    margin-bottom: 4px;
  }

  .pf-wordmark {
    font-size: clamp(44px, 13.5vw, 62px);
  }

  .pf-subheadline {
    font-size: 16.5px;
  }

  .pf-lede {
    font-size: 14px;
  }

  .pf-hero-ctas {
    width: 100%;
  }

  .pf-hero-ctas .pf-btn {
    flex: 1 1 150px;
    min-height: 44px;
    padding: 0 14px;
    font-size: 13.5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-eyebrow-dot,
  .pf-wordmark {
    animation: none;
  }

  .pf-wordmark {
    background: none;
    -webkit-text-fill-color: var(--pf-ink);
    color: var(--pf-ink);
  }
}
</style>

<style>
.dark .pf-home .pf-hero {
  background-image:
    radial-gradient(760px 440px at 50% 32%, rgba(59, 130, 246, 0.16), transparent 72%),
    radial-gradient(480px 300px at 50% 34%, rgba(251, 191, 36, 0.08), transparent 70%),
    linear-gradient(90deg, var(--pf-ledger-line) 1px, transparent 1px),
    linear-gradient(var(--pf-ledger-line) 1px, transparent 1px);
}

.dark .pf-home .pf-eyebrow {
  background: var(--pf-surface);
  border-color: var(--pf-border);
  color: var(--pf-brand-deep);
}
</style>
