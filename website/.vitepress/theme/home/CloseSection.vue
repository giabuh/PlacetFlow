<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { withBase } from 'vitepress'
import { vReveal } from './useReveal.ts'
</script>

<template>
  <section id="kiem-chung" class="pf-close-band" aria-labelledby="pf-close-h2">
    <div v-reveal class="pf-wrap pf-close-inner">
      <p class="pf-close-meta">HUTECH-AIDT · Đại học Công nghệ TP.HCM · OLP 2026</p>
      <h2 id="pf-close-h2" class="pf-close-h2">Sẵn sàng kiểm chứng PlacetFlow?</h2>
      <p class="pf-close-desc">
        15 ADR mở · Bảng chấm 100 điểm · API BFF · 20 plugin nguồn mở.
      </p>
      <div class="pf-close-ctas">
        <a :href="withBase('/guides/JUDGING_GUIDE')" class="pf-btn pf-btn-on-dark">
          <span>Đọc hướng dẫn chấm thi</span>
          <span class="pf-arrow" aria-hidden="true">→</span>
        </a>
        <a
          href="https://github.com/giabuh/PlacetFlow"
          target="_blank"
          rel="noopener noreferrer"
          class="pf-btn pf-btn-on-dark-ghost"
        >
          Xem mã nguồn GitHub
        </a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-close-band {
  background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 54%, #1e40af 100%);
  color: #ffffff;
  padding: 68px 0;
}

.pf-close-inner {
  text-align: center;
  max-width: 780px;
}

.pf-close-meta {
  margin: 0 0 12px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #ffffff;
}

.pf-close-h2 {
  margin: 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(30px, 4vw, 48px);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.1;
  color: #ffffff;
}

.pf-close-desc {
  margin: 14px auto 0;
  font-size: 16px;
  color: #ffffff;
  max-width: 56ch;
}

.pf-close-ctas {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 26px;
}

@media (max-width: 639px) {
  .pf-close-ctas .pf-btn {
    width: 100%;
  }
}
</style>

<style>
.dark .pf-home .pf-close-band {
  background: linear-gradient(135deg, #1e3a8a 0%, #1d4ed8 54%, #172554 100%);
}
</style>
