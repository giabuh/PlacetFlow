<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { withBase } from 'vitepress'
</script>

<template>
  <footer class="pf-footer">
    <div class="pf-footer-main">
      <div class="pf-wrap">
        <div class="pf-footer-grid">
          <div class="pf-footer-brand-col">
            <div class="pf-footer-brand">
              <img :src="withBase('/logo.svg')" alt="PlacetFlow" width="28" height="28" />
              <span>PlacetFlow Docs</span>
            </div>
            <p class="pf-footer-about">
              AI chuẩn bị, người quyết định, nhật ký quyết định SHA-256 ghi lại.
            </p>
          </div>

          <nav aria-label="Tài liệu">
            <h4>Tài liệu</h4>
            <ul>
              <li><a :href="withBase('/USER_GUIDE')">Hướng dẫn sử dụng</a></li>
              <li><a :href="withBase('/ARCHITECTURE')">Kiến trúc 3 tầng</a></li>
              <li><a :href="withBase('/adr/0015-mcp')">Cửa MCP &amp; Plugin</a></li>
              <li><a :href="withBase('/AI_EVALUATION')">Đánh giá AI</a></li>
            </ul>
          </nav>

          <nav aria-label="Hệ sinh thái">
            <h4>Hệ sinh thái</h4>
            <ul>
              <li>
                <a href="https://placetflow.hutech.online:8443" target="_blank" rel="noopener noreferrer">
                  Bản dùng thử live
                </a>
              </li>
              <li>
                <a href="https://placetflow-hub.baoluu674.workers.dev/" target="_blank" rel="noopener noreferrer">
                  PlacetFlow Hub
                </a>
              </li>
              <li>
                <a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener noreferrer">
                  GitHub
                </a>
              </li>
              <li><a :href="withBase('/du-an/ROADMAP')">Lộ trình</a></li>
            </ul>
          </nav>

          <nav aria-label="Chuẩn mở">
            <h4>Chuẩn mở</h4>
            <ul>
              <li>
                <a href="https://github.com/giabuh/PlacetFlow/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">
                  Apache-2.0
                </a>
              </li>
              <li>
                <a href="https://github.com/giabuh/PlacetFlow/blob/main/REUSE.toml" target="_blank" rel="noopener noreferrer">
                  REUSE 3.3
                </a>
              </li>
              <li><a :href="withBase('/du-an/SECURITY')">Bảo mật</a></li>
              <li><a :href="withBase('/THIRD_PARTY_NOTICES')">Giấy phép thứ ba</a></li>
            </ul>
          </nav>
        </div>

        <!-- Giant crisp brand wordmark -->
        <div class="pf-giant" aria-hidden="true" data-text="PlacetFlow">
          <span class="pf-giant-placet">Placet</span><span class="pf-giant-flow">Flow</span>
        </div>

        <div class="pf-footer-bottom">
          <span>© 2026 PlacetFlow · HUTECH-AIDT</span>
          <span>
            Apache-2.0 · Đồng bộ từ <code>docs/</code> · Biểu tượng bên thứ ba thuộc chủ sở hữu tương ứng
          </span>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.pf-footer {
  background: var(--pf-surface);
}

.pf-footer-main {
  padding: 56px 0 32px;
  border-top: 1px solid var(--pf-border);
}

.pf-footer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(0, 1fr));
  gap: 32px;
}

.pf-footer-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
}

.pf-footer-about {
  margin: 12px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--pf-muted);
  max-width: 30ch;
}

.pf-footer-grid h4 {
  margin: 0 0 8px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--pf-muted);
}

.pf-footer-grid ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.pf-footer-grid li a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: 14.5px;
  font-weight: 500;
  color: var(--pf-slate);
  transition: color 150ms ease;
}

@media (hover: hover) and (pointer: fine) {
  .pf-footer-grid li a:hover {
    color: var(--pf-brand-deep);
  }
}

.pf-giant {
  margin-top: 32px;
  padding: 0.04em 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(56px, 14.8vw, 206px);
  font-weight: 800;
  letter-spacing: -0.055em;
  line-height: 0.96;
  text-align: center;
  user-select: none;
  white-space: nowrap;
}

/* One sheen layer over both colored words, so the sweep crosses the whole mark like the hero's. */
.pf-giant {
  position: relative;
}

.pf-giant::after {
  content: attr(data-text);
  position: absolute;
  inset: 0;
  padding: inherit;
  pointer-events: none;
  background-image: linear-gradient(108deg, transparent 0%, transparent 42%, #2563eb 45%, #f5b301 50%, #1d4ed8 55%, transparent 58%, transparent 100%);
  background-size: 300% 100%;
  background-position: 100% 50%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  animation: pf-giant-sheen 6s infinite;
}

@keyframes pf-giant-sheen {
  0% {
    background-position: 100% 50%;
    animation-timing-function: cubic-bezier(0.45, 0, 0.25, 1);
  }
  40% {
    background-position: 50.9% 50%;
    animation-timing-function: cubic-bezier(0.37, 0, 0.63, 1);
  }
  56% {
    background-position: 54% 50%;
    animation-timing-function: cubic-bezier(0.5, 0, 0.3, 1);
  }
  88%,
  100% {
    background-position: 0% 50%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-giant::after {
    display: none;
  }
}

.pf-giant-placet {
  background: linear-gradient(180deg, #2563eb 0%, #1d4ed8 58%, #1e3a8a 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: var(--pf-brand);
}

.pf-giant-flow {
  background: linear-gradient(180deg, #f5b301 0%, #f59e0b 48%, #d97706 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  color: var(--pf-amber-ink);
}

.pf-footer-bottom {
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--pf-border);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 20px;
  font-size: 13px;
  color: var(--pf-muted);
}

@media (min-width: 1024px) {
  .pf-footer-bottom {
    padding-bottom: 68px;
  }
}

.pf-footer-bottom code {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--pf-slate);
}

@media (max-width: 900px) {
  .pf-footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pf-footer-brand-col {
    grid-column: span 2;
  }
}

@media (max-width: 639px) {
  .pf-footer-grid {
    grid-template-columns: 1fr;
    gap: 24px;
  }

  .pf-footer-brand-col {
    grid-column: span 1;
  }
}
</style>

<style>
.dark .pf-home .pf-giant-placet {
  background: linear-gradient(180deg, #60a5fa 0%, #3b82f6 55%, #2563eb 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.dark .pf-home .pf-giant-flow {
  background: linear-gradient(180deg, #fde68a 0%, #fbbf24 50%, #f59e0b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
</style>
