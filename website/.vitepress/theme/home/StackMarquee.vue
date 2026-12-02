<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref } from 'vue'
import { useInView } from './useInView.ts'
import keycloakIcon from './icons/keycloak.svg'
import postgresqlIcon from './icons/postgresql.svg'
import ollamaIcon from './icons/ollama.svg'
import qwenIcon from './icons/qwen-icon.svg'
import mattermostIcon from './icons/mattermost-icon.svg'
import noderedIcon from './icons/nodered.svg'
import dockerIcon from './icons/docker-icon.svg'
import jsonldIcon from './icons/json-ld.svg'

interface StackItem {
  name: string
  icon?: string
  mono?: string
}

const ITEMS: StackItem[] = [
  { name: 'Keycloak', icon: keycloakIcon },
  { name: 'PostgreSQL', icon: postgresqlIcon },
  { name: 'Apache APISIX', mono: 'AP' },
  { name: 'PostgREST', mono: 'PR' },
  { name: 'Flowable', mono: 'FL' },
  { name: 'SeaweedFS', mono: 'SW' },
  { name: 'Ollama', icon: ollamaIcon },
  { name: 'Qwen3', icon: qwenIcon },
  { name: 'Mattermost', icon: mattermostIcon },
  { name: 'Node-RED', icon: noderedIcon },
  { name: 'Docker Compose', icon: dockerIcon },
  { name: 'JSON-LD', icon: jsonldIcon },
]

const ROW_TWO: StackItem[] = [...ITEMS.slice(6), ...ITEMS.slice(0, 6)]

const rootRef = ref<HTMLElement | null>(null)
const inView = useInView(rootRef, { threshold: 0.05 })
const paused = ref(false)

function togglePause() {
  paused.value = !paused.value
}
</script>

<template>
  <div ref="rootRef" class="pf-stack" aria-label="Thành phần lõi mã nguồn mở chuẩn OSI">
    <div class="pf-wrap pf-stack-inner">
      <div class="pf-stack-meta">
        <div class="pf-stack-lbl">
          <span class="pf-stack-dot" aria-hidden="true" />
          <span>Lõi 100% nguồn mở chuẩn OSI</span>
        </div>

        <button
          type="button"
          class="pf-mq-toggle"
          :aria-pressed="paused"
          :aria-label="paused ? 'Chạy dải logo' : 'Tạm dừng dải logo'"
          @click="togglePause"
        >
          <svg
            v-if="paused"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <polygon points="6,4 20,12 6,20" />
          </svg>
          <svg
            v-else
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <rect x="6" y="4" width="4" height="16" rx="1" />
            <rect x="14" y="4" width="4" height="16" rx="1" />
          </svg>
        </button>
      </div>

      <div class="pf-mq-rows" :class="{ 'is-live': inView, 'is-paused': paused }">
        <div class="pf-mq">
          <ul class="pf-mq-track">
            <li v-for="item in ITEMS" :key="`r1a-${item.name}`" class="pf-mq-item">
              <span v-if="item.icon" class="pf-mq-tile">
                <img :src="item.icon" alt="" width="18" height="18" loading="eager" decoding="async" />
              </span>
              <span v-else class="pf-mq-mono" aria-hidden="true">{{ item.mono }}</span>
              <span>{{ item.name }}</span>
            </li>
            <li
              v-for="item in ITEMS"
              :key="`r1b-${item.name}`"
              class="pf-mq-item pf-mq-dup"
              aria-hidden="true"
            >
              <span v-if="item.icon" class="pf-mq-tile">
                <img :src="item.icon" alt="" width="18" height="18" loading="eager" decoding="async" />
              </span>
              <span v-else class="pf-mq-mono">{{ item.mono }}</span>
              <span>{{ item.name }}</span>
            </li>
          </ul>
        </div>

        <div class="pf-mq pf-mq-rev" aria-hidden="true">
          <ul class="pf-mq-track">
            <li v-for="item in ROW_TWO" :key="`r2a-${item.name}`" class="pf-mq-item">
              <span v-if="item.icon" class="pf-mq-tile">
                <img :src="item.icon" alt="" width="18" height="18" loading="eager" decoding="async" />
              </span>
              <span v-else class="pf-mq-mono">{{ item.mono }}</span>
              <span>{{ item.name }}</span>
            </li>
            <li v-for="item in ROW_TWO" :key="`r2b-${item.name}`" class="pf-mq-item pf-mq-dup">
              <span v-if="item.icon" class="pf-mq-tile">
                <img :src="item.icon" alt="" width="18" height="18" loading="eager" decoding="async" />
              </span>
              <span v-else class="pf-mq-mono">{{ item.mono }}</span>
              <span>{{ item.name }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pf-stack {
  border-top: 1px solid var(--pf-border);
  background: var(--pf-surface);
  padding: 14px 0;
}

.pf-stack-inner {
  display: flex;
  align-items: center;
  gap: 20px;
}

.pf-stack-meta {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding-right: 18px;
  border-right: 1px solid var(--pf-border);
}

.pf-stack-lbl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pf-slate);
  white-space: nowrap;
}

.pf-stack-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--pf-brand);
  flex: none;
}

.pf-mq-toggle {
  width: 44px;
  height: 44px;
  border-radius: var(--pf-r-sm);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface-soft);
  color: var(--pf-slate);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}

@media (hover: hover) and (pointer: fine) {
  .pf-mq-toggle:hover {
    border-color: var(--pf-brand);
    color: var(--pf-brand-deep);
  }
}

.pf-mq-rows {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 8px;
}

.pf-mq {
  overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
  mask-image: linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent);
}

.pf-mq-track {
  display: flex;
  align-items: center;
  gap: 10px;
  width: max-content;
  margin: 0;
  padding: 2px 0;
  list-style: none;
}

.pf-mq-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 12px 5px 7px;
  border-radius: var(--pf-r-sm);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface-soft);
  color: var(--pf-ink);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  flex: none;
}

.pf-mq-tile {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid rgba(11, 19, 36, 0.08);
  display: grid;
  place-items: center;
  padding: 3px;
  flex: none;
}

.pf-mq-tile img {
  width: 18px;
  height: 18px;
  object-fit: contain;
  display: block;
}

.pf-mq-mono {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--pf-surface);
  border: 1px solid var(--pf-border);
  display: grid;
  place-items: center;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  font-weight: 700;
  color: var(--pf-slate);
  flex: none;
}

@media (max-width: 900px) {
  .pf-stack-inner {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .pf-stack-meta {
    justify-content: space-between;
    border-right: 0;
    padding-right: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-mq {
    -webkit-mask-image: none;
    mask-image: none;
  }

  .pf-mq-rev,
  .pf-mq-dup,
  .pf-mq-toggle {
    display: none;
  }

  .pf-mq-track {
    width: auto;
    flex-wrap: wrap;
    animation: none;
  }
}
</style>

<style>
@media (prefers-reduced-motion: no-preference) {
  html.pf-js .pf-home .pf-mq-rows.is-live .pf-mq-track {
    animation: pf-marquee-scroll 40s linear infinite;
  }

  html.pf-js .pf-home .pf-mq-rows.is-live .pf-mq-rev .pf-mq-track {
    animation-duration: 52s;
    animation-direction: reverse;
  }

  .pf-home .pf-mq-rows.is-paused .pf-mq-track,
  .pf-home .pf-mq:hover .pf-mq-track {
    animation-play-state: paused !important;
  }
}

@keyframes pf-marquee-scroll {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(-50%);
  }
}
</style>
