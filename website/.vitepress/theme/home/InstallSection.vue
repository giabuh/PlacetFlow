<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { withBase } from 'vitepress'
import { useInView, prefersReducedMotion } from './useInView.ts'
import { vReveal } from './useReveal.ts'

type ModeKey = 'demo' | 'clean'

const SERVICES = [
  'postgres',
  'keycloak',
  'postgrest',
  'flowable',
  'storage',
  'gateway',
  'mattermost',
  'nodered',
  'ollama',
  'app',
] as const

const CMDS: Record<
  ModeKey,
  {
    label: string
    commands: string[]
    ok: string
  }
> = {
  demo: {
    label: 'Bản Demo mẫu',
    commands: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --doanh-nghiep',
      './scripts/up.sh',
    ],
    ok: '✓ Sẵn sàng tại http://localhost:9080',
  },
  clean: {
    label: 'Bản Sạch (--sach)',
    commands: [
      'git clone https://github.com/giabuh/PlacetFlow.git && cd PlacetFlow',
      './scripts/init-env.sh --sach "Công ty Cổ phần Minh Khang"',
      './scripts/up.sh',
    ],
    ok: '✓ Bản sạch sẵn sàng nhập Gói ngành CSV / ZIP',
  },
}

const REQS = [
  { name: 'Docker Engine', value: '>= 24.0', check: 'docker version' },
  { name: 'Docker Compose', value: '>= v2.20', check: 'docker compose version' },
  { name: 'RAM khả dụng', value: '>= 4 GB (8 GB khi bật Ollama)', check: './scripts/doctor.sh' },
  { name: 'Ổ đĩa trống', value: '>= 5 GB', check: './scripts/doctor.sh' },
] as const

const secRef = ref<HTMLElement | null>(null)
const tabRefs = ref<HTMLButtonElement[]>([])
const inView = useInView(secRef, { threshold: 0.25 })

const activeMode = ref<ModeKey>('demo')
const copied = ref(false)

// SSR & reduced-motion state: everything fully displayed
const cmdLengths = ref<number[]>([
  CMDS.demo.commands[0]!.length,
  CMDS.demo.commands[1]!.length,
  CMDS.demo.commands[2]!.length,
])
const svcCount = ref<number>(SERVICES.length)
const showOk = ref<boolean>(true)
const typingActive = ref<boolean>(false)

let timers: Array<ReturnType<typeof setTimeout>> = []
let copyTimer: ReturnType<typeof setTimeout> | null = null

const currentCmd = computed(() => CMDS[activeMode.value])
const visibleServices = computed(() => SERVICES.slice(0, svcCount.value))

function clearAnimTimers() {
  for (const t of timers) clearTimeout(t)
  timers = []
}

function showAllFinal(mode: ModeKey) {
  clearAnimTimers()
  const cmds = CMDS[mode].commands
  cmdLengths.value = cmds.map((c) => c.length)
  svcCount.value = SERVICES.length
  showOk.value = true
  typingActive.value = false
}

function startTyping(mode: ModeKey) {
  if (prefersReducedMotion()) {
    showAllFinal(mode)
    return
  }
  clearAnimTimers()
  const cmds = CMDS[mode].commands
  cmdLengths.value = [0, 0, 0]
  svcCount.value = 0
  showOk.value = false
  typingActive.value = true

  let delay = 140
  cmds.forEach((cmd, idx) => {
    for (let c = 1; c <= cmd.length; c += 2) {
      const charCount = Math.min(cmd.length, c + 1)
      timers.push(
        setTimeout(() => {
          const next = [...cmdLengths.value]
          next[idx] = charCount
          cmdLengths.value = next
        }, delay),
      )
      delay += 26
    }
    delay += 180
  })

  SERVICES.forEach((_, idx) => {
    timers.push(
      setTimeout(() => {
        svcCount.value = idx + 1
      }, delay),
    )
    delay += 70
  })

  timers.push(
    setTimeout(() => {
      showOk.value = true
      typingActive.value = false
      if (inView.value && !document.hidden && !prefersReducedMotion()) {
        timers.push(
          setTimeout(() => {
            if (inView.value && !document.hidden && !prefersReducedMotion()) {
              startTyping(activeMode.value)
            }
          }, 3500),
        )
      }
    }, delay + 140),
  )
}

function onVisibilityChange() {
  if (document.hidden) {
    showAllFinal(activeMode.value)
  } else if (inView.value && !prefersReducedMotion()) {
    startTyping(activeMode.value)
  }
}

function selectMode(mode: ModeKey) {
  if (activeMode.value === mode) return
  activeMode.value = mode
  startTyping(mode)
}

function onTabKeydown(e: KeyboardEvent) {
  const keys: ModeKey[] = ['demo', 'clean']
  const cur = keys.indexOf(activeMode.value)
  let nextIdx: number | null = null
  if (e.key === 'ArrowRight') nextIdx = (cur + 1) % keys.length
  else if (e.key === 'ArrowLeft') nextIdx = (cur - 1 + keys.length) % keys.length
  else if (e.key === 'Home') nextIdx = 0
  else if (e.key === 'End') nextIdx = keys.length - 1
  if (nextIdx === null) return
  e.preventDefault()
  const nextMode = keys[nextIdx]!
  selectMode(nextMode)
  tabRefs.value[nextIdx]?.focus()
}

async function copyCommand() {
  const text = currentCmd.value.commands.join('\n')
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
  }
  copied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copied.value = false
  }, 1800)
}

watch(inView, (visible) => {
  if (prefersReducedMotion()) return
  if (visible && !document.hidden) {
    startTyping(activeMode.value)
  } else {
    showAllFinal(activeMode.value)
  }
})

onMounted(() => {
  if (prefersReducedMotion()) {
    showAllFinal(activeMode.value)
    return
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  if (inView.value && !document.hidden) {
    startTyping(activeMode.value)
  }
})

onBeforeUnmount(() => {
  clearAnimTimers()
  if (copyTimer) clearTimeout(copyTimer)
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
})
</script>

<template>
  <section id="cai-dat" ref="secRef" class="pf-sec pf-sec-soft" aria-labelledby="pf-install-h2">
    <div class="pf-wrap">
      <div v-reveal class="pf-sec-head">
        <p class="pf-kicker">Triển khai nhanh</p>
        <h2 id="pf-install-h2" class="pf-h2">Chạy trọn bộ trong một lệnh</h2>
        <p class="pf-lede">
          Đủ lõi mở, dữ liệu mẫu và Nhật ký quyết định SHA-256 tại cổng :9080.
        </p>
      </div>

      <div class="pf-inst-grid">
        <!-- Terminal column -->
        <div class="pf-term-col">
          <div class="pf-tabs" role="tablist" aria-label="Chọn kịch bản khởi chạy" @keydown="onTabKeydown">
            <button
              v-for="(key, idx) in (['demo', 'clean'] as const)"
              :key="key"
              :ref="(el) => { if (el) tabRefs[idx] = el as HTMLButtonElement }"
              type="button"
              role="tab"
              :id="`pf-cmd-tab-${key}`"
              :aria-selected="activeMode === key"
              :tabindex="activeMode === key ? 0 : -1"
              aria-controls="pf-cmd-panel"
              class="pf-tab"
              :class="{ 'is-active': activeMode === key }"
              @click="selectMode(key)"
            >
              {{ CMDS[key].label }}
            </button>
          </div>

          <div
            id="pf-cmd-panel"
            role="tabpanel"
            :aria-labelledby="`pf-cmd-tab-${activeMode}`"
            class="pf-terminal"
            data-visual
          >
            <div class="pf-term-bar">
              <div class="pf-term-dots" aria-hidden="true">
                <span />
                <span />
                <span />
                <span class="pf-term-path">~/PlacetFlow · bash</span>
              </div>

              <button type="button" class="pf-copy-btn" @click="copyCommand">
                <span aria-live="polite">{{ copied ? 'Đã chép ✓' : 'Sao chép' }}</span>
              </button>
            </div>

            <div class="pf-term-body">
              <div
                v-for="(cmd, idx) in currentCmd.commands"
                :key="`${activeMode}-${idx}`"
                class="pf-term-line"
                :class="{ 'is-hidden': (cmdLengths[idx] ?? 0) === 0 && idx > 0 && (cmdLengths[idx - 1] ?? 0) < (currentCmd.commands[idx - 1]?.length ?? 0) }"
              >
                <span class="pf-prompt" aria-hidden="true">$</span>
                <span class="pf-cmd-text">{{ cmd.slice(0, cmdLengths[idx] ?? 0) }}</span>
              </div>

              <div v-if="visibleServices.length > 0" class="pf-svc-grid" aria-label="Các dịch vụ khởi chạy">
                <span v-for="svc in visibleServices" :key="svc" class="pf-svc-item">
                  <span class="pf-svc-ok" aria-hidden="true">✓</span> {{ svc }}
                </span>
              </div>

              <div v-if="showOk" class="pf-term-ok">
                {{ currentCmd.ok }}
                <span class="pf-term-caret" aria-hidden="true" />
              </div>
              <div v-else-if="typingActive" class="pf-term-ok pf-term-waiting" aria-hidden="true">
                <span class="pf-term-caret" />
              </div>
            </div>
          </div>
        </div>

        <!-- Requirements column -->
        <div class="pf-card pf-reqs">
          <h3 class="pf-reqs-title">Yêu cầu máy cài đặt</h3>
          <ul class="pf-req-list">
            <li v-for="req in REQS" :key="req.name" class="pf-req-item">
              <div class="pf-req-ic" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </div>
              <div class="pf-req-body">
                <div class="pf-req-row">
                  <strong>{{ req.name }}</strong>
                  <span class="pf-req-val">{{ req.value }}</span>
                </div>
                <code class="pf-req-cmd">{{ req.check }}</code>
              </div>
            </li>
          </ul>

          <div class="pf-reqs-foot">
            <p class="pf-reqs-note">Cấu hình môi trường &amp; triển khai thực tế</p>
            <a :href="withBase('/guides/DEPLOY_FOR_ORGANIZATION')" class="pf-link">
              <span class="pf-link-text">Hướng dẫn triển khai cho tổ chức</span>
              <span class="pf-arrow" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-inst-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr);
  gap: 24px;
  align-items: start;
}

.pf-term-col {
  min-width: 0;
  display: grid;
  gap: 12px;
}

.pf-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pf-tab {
  min-height: 44px;
  padding: 0 16px;
  border-radius: var(--pf-r-sm);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  color: var(--pf-slate);
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
}

.pf-tab.is-active {
  background: var(--pf-navy);
  border-color: var(--pf-navy);
  color: #ffffff;
}

.pf-terminal {
  border-radius: var(--pf-r-lg);
  border: 1px solid #1e293b;
  border-top: 2px solid var(--pf-brand);
  background: #0b1324;
  color: #e2e8f0;
  box-shadow: 0 20px 44px -22px rgba(11, 19, 36, 0.48);
  overflow: hidden;
}

.pf-term-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 14px;
  background: #111c33;
  border-bottom: 1px solid #1e293b;
}

.pf-term-dots {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pf-term-dots > span:not(.pf-term-path) {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: #334155;
}

.pf-term-path {
  margin-left: 6px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: #94a3b8;
}

.pf-copy-btn {
  min-height: 44px;
  padding: 0 14px;
  border-radius: 7px;
  border: 1px solid #334155;
  background: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 150ms ease, border-color 150ms ease;
}

@media (hover: hover) and (pointer: fine) {
  .pf-copy-btn:hover {
    background: rgba(37, 99, 235, 0.28);
    border-color: #60a5fa;
  }
}

.pf-term-body {
  padding: 20px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.75;
  min-height: 254px;
  overflow-x: auto;
}

.pf-term-line {
  display: flex;
  gap: 10px;
  word-break: break-word;
}

.pf-term-line.is-hidden {
  visibility: hidden;
}

.pf-prompt {
  color: #60a5fa;
  user-select: none;
  flex: none;
}

.pf-cmd-text {
  color: #f8fafc;
}

.pf-svc-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed rgba(148, 163, 184, 0.24);
  font-size: 12px;
  color: #cbd5e1;
}

.pf-svc-ok {
  color: #34d399;
  font-weight: 700;
}

.pf-term-ok {
  margin-top: 14px;
  color: #34d399;
  font-weight: 600;
}

.pf-term-caret {
  display: inline-block;
  width: 7px;
  height: 14px;
  margin-left: 4px;
  vertical-align: middle;
  background: var(--pf-amber);
  animation: pf-caret 1s steps(1) infinite;
}

/* Requirements card */
.pf-reqs {
  padding: 22px;
  display: grid;
  gap: 16px;
}

.pf-reqs-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--pf-ink);
}

.pf-req-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 12px;
}

.pf-req-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--pf-border);
}

.pf-req-item:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.pf-req-ic {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: var(--pf-ic-green-bg);
  color: var(--pf-ic-green-fg);
  display: grid;
  place-items: center;
  flex: none;
  margin-top: 1px;
}

.pf-req-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 3px;
}

.pf-req-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 10px;
  font-size: 14px;
}

.pf-req-row strong {
  color: var(--pf-ink);
  font-weight: 700;
}

.pf-req-val {
  color: var(--pf-slate);
  font-size: 13.5px;
}

.pf-req-cmd {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: var(--pf-muted);
}

.pf-reqs-foot {
  padding-top: 14px;
  border-top: 1px solid var(--pf-border);
  display: grid;
  gap: 2px;
}

.pf-reqs-note {
  margin: 0;
  font-size: 13.5px;
  color: var(--pf-muted);
}

@media (max-width: 959px) {
  .pf-inst-grid {
    grid-template-columns: 1fr;
  }
}
</style>

<style>
.dark .pf-home .pf-tab.is-active {
  background: var(--pf-brand-fill);
  border-color: var(--pf-brand-fill-hover);
  color: #ffffff;
}
</style>
