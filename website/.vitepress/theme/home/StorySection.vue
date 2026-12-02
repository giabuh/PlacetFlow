<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { withBase } from 'vitepress'
import { prefersReducedMotion } from './useInView.ts'
import { vReveal } from './useReveal.ts'

interface Hotspot {
  x: number
  y: number
  label: string
  side: 'left' | 'right'
}

interface StoryBeat {
  num: string
  short: string
  kicker: string
  title: string
  desc: string
  img: string
  alt: string
  pathLabel: string
  link: string
  linkText: string
  tone: string
  hot: Hotspot[]
  stamped?: boolean
}

const BEATS: StoryBeat[] = [
  {
    num: '01',
    short: 'Duyệt',
    kicker: 'Kịch bản demo',
    title: 'Duyệt kèm tác động',
    desc: 'Ngân sách 91%, tài sản sắp hết hạn và cảnh báo trùng SĐT hiện sẵn trong 1 giây.',
    img: '/shots/duyet-ho-so.png',
    alt: 'Màn hình Trưởng phòng duyệt Đề nghị mua sắm kèm bảng Tác động nếu duyệt',
    pathLabel: 'Hộp việc / Trưởng phòng duyệt',
    link: '/DEMO_SCRIPT',
    linkText: 'Xem kịch bản demo',
    tone: '#2563eb',
    hot: [
      { x: 34, y: 28, label: 'Giá +1771% so với thường lệ', side: 'right' },
      { x: 84, y: 64, label: 'Tác động nếu duyệt', side: 'left' },
    ],
  },
  {
    num: '02',
    short: 'EKG',
    kicker: 'ADR 0010',
    title: 'Đồ thị tổ chức EKG',
    desc: 'Đồ thị tổ chức lọc quyền RLS, Xem tại ngày và xuất W3C JSON-LD / NGSI-LD.',
    img: '/shots/ekg-do-thi.png',
    alt: 'Màn hình Đồ thị tổ chức EKG lọc quyền RLS và xuất W3C JSON-LD / NGSI-LD',
    pathLabel: 'Thiết kế & vận hành / Đồ thị tổ chức',
    link: '/adr/0010-ban-sao-so',
    linkText: 'Đọc ADR 0010',
    tone: '#0d9488',
    hot: [
      { x: 62, y: 86, label: '132 mục · 166 liên kết', side: 'left' },
      { x: 36, y: 38, label: 'Tải JSON-LD / NGSI-LD', side: 'right' },
    ],
  },
  {
    num: '03',
    short: 'BPMN',
    kicker: 'ADR 0011',
    title: 'Khung vẽ BPMN tiếng Việt',
    desc: 'Kéo thả quy trình tiếng Việt, nhánh Hết giờ an toàn và Chạy thử tại chỗ.',
    img: '/shots/khung-ve.png',
    alt: 'Khung vẽ quy trình BPMN 2.0 và DMN 1.3 bằng tiếng Việt',
    pathLabel: 'Quản lý quy trình / Khung vẽ BPMN',
    link: '/adr/0011-khung-ve-tap-con-bpmn',
    linkText: 'Đọc ADR 0011',
    tone: '#f5b301',
    hot: [
      { x: 76, y: 14, label: 'Chạy thử tại chỗ', side: 'left' },
      { x: 55, y: 58, label: 'Khối tiếng Việt kéo thả', side: 'right' },
    ],
  },
  {
    num: '04',
    short: 'Hộp đen',
    kicker: 'ADR 0009',
    title: 'Hộp đen SHA-256',
    desc: 'Nguyên văn Điều quy chế lúc ký và 3 dấu tích xanh kiểm chứng chuỗi băm SHA-256.',
    img: '/shots/hop-den-sha256.png',
    alt: 'Màn hình Hộp đen quyết định niêm phong nguyên văn Điều quy chế và kiểm tra SHA-256',
    pathLabel: 'Thiết kế & vận hành / Hộp đen quyết định',
    link: '/adr/0009-hop-den-quyet-dinh',
    linkText: 'Đọc ADR 0009',
    tone: '#10b981',
    hot: [
      { x: 40, y: 49, label: 'Điều 4 · Thẩm quyền phê duyệt', side: 'right' },
      { x: 24, y: 79, label: 'Chuỗi sổ ghi nguyên vẹn', side: 'right' },
    ],
    stamped: true,
  },
]

const gridRef = ref<HTMLElement | null>(null)
const beatRefs = ref<HTMLElement[]>([])
const activeIdx = ref(0)
const cycle = ref(0)
// SSR & reduced-motion defaults
const progress = ref(1)
const localP = ref(0)

let beatObserver: IntersectionObserver | null = null
let gridObserver: IntersectionObserver | null = null
let rafId = 0
let scrollListening = false
let gridNear = false
let cycleTimer: ReturnType<typeof setInterval> | null = null

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function stepFill(idx: number): number {
  if (idx < activeIdx.value) return 1
  if (idx === activeIdx.value) return localP.value
  return 0
}

function jumpToBeat(idx: number) {
  activeIdx.value = idx
  const target = beatRefs.value[idx]
  if (!target) return
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'center',
  })
}

function computeScroll() {
  rafId = 0
  const grid = gridRef.value
  if (!grid) return
  if (prefersReducedMotion() || window.innerWidth < 960) {
    progress.value = 1
    localP.value = 0
    return
  }
  const rect = grid.getBoundingClientRect()
  const nav =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--vp-nav-height')) || 64
  const total = Math.max(1, rect.height - (window.innerHeight - nav))
  const p = clamp((nav - rect.top) / total, 0, 1)
  progress.value = p
  const f = p * BEATS.length
  localP.value = clamp(f - Math.min(BEATS.length - 1, Math.floor(f)), 0, 1)
}

function onScroll() {
  if (!rafId) rafId = window.requestAnimationFrame(computeScroll)
}

function attachScroll() {
  if (scrollListening || prefersReducedMotion() || window.innerWidth < 960) return
  scrollListening = true
  window.addEventListener('scroll', onScroll, { passive: true })
  computeScroll()
}

function detachScroll() {
  if (!scrollListening) return
  scrollListening = false
  window.removeEventListener('scroll', onScroll)
  if (rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
}

function startCycle() {
  if (cycleTimer || prefersReducedMotion() || document.hidden || !gridNear) return
  cycleTimer = setInterval(() => {
    if (!gridNear || document.hidden || prefersReducedMotion()) {
      stopCycle()
      return
    }
    cycle.value += 1
  }, 4800)
}

function stopCycle() {
  if (cycleTimer) {
    clearInterval(cycleTimer)
    cycleTimer = null
  }
}

function onVisibilityChange() {
  if (document.hidden) {
    stopCycle()
  } else if (gridNear) {
    startCycle()
  }
}

function onResize() {
  if (prefersReducedMotion() || window.innerWidth < 960) {
    detachScroll()
    progress.value = 1
    localP.value = 0
  } else {
    computeScroll()
  }
}

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return

  beatObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const idx = Number((entry.target as HTMLElement).dataset.beat)
        if (!Number.isNaN(idx)) activeIdx.value = idx
      }
    },
    { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
  )
  for (const el of beatRefs.value) {
    if (el) beatObserver.observe(el)
  }

  if (prefersReducedMotion()) {
    progress.value = 1
    localP.value = 0
    return
  }

  window.addEventListener('resize', onResize, { passive: true })
  document.addEventListener('visibilitychange', onVisibilityChange)
  computeScroll()

  const grid = gridRef.value
  if (grid) {
    gridObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        gridNear = entry.isIntersecting
        if (entry.isIntersecting) {
          attachScroll()
          startCycle()
        } else {
          computeScroll()
          detachScroll()
          stopCycle()
        }
      },
      { rootMargin: '200px 0px' },
    )
    gridObserver.observe(grid)
  }
})

onBeforeUnmount(() => {
  detachScroll()
  stopCycle()
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', onResize)
  }
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  if (beatObserver) {
    beatObserver.disconnect()
    beatObserver = null
  }
  if (gridObserver) {
    gridObserver.disconnect()
    gridObserver = null
  }
})
</script>

<template>
  <section id="man-hinh" class="pf-sec pf-sec-soft pf-sec-story" aria-labelledby="pf-story-h2">
    <div class="pf-wrap">
      <div v-reveal class="pf-sec-head">
        <p class="pf-kicker">Giao diện chạy thật</p>
        <h2 id="pf-story-h2" class="pf-h2">Màn hình chạy thật, theo đường đi của một hồ sơ</h2>
      </div>

      <div ref="gridRef" class="pf-story-grid">
        <!-- Centered sticky desktop stage -->
        <div
          class="pf-story-sticky"
          :style="{ '--glow': BEATS[activeIdx]?.tone ?? '#2563eb' }"
        >
          <div class="pf-story-glow" aria-hidden="true" />

          <div class="pf-story-frame" data-visual>
            <div class="pf-frame-bar" aria-hidden="true">
              <div class="pf-frame-dots">
                <span />
                <span />
                <span />
              </div>

              <div class="pf-frame-path-slot">
                <Transition name="pf-swap" mode="out-in">
                  <span :key="activeIdx" class="pf-frame-path">
                    {{ BEATS[activeIdx]?.pathLabel }}
                  </span>
                </Transition>
              </div>

              <span class="pf-frame-idx">
                <Transition name="pf-swap" mode="out-in">
                  <span :key="activeIdx" class="pf-idx-num">{{ BEATS[activeIdx]?.num }}</span>
                </Transition>
                <span class="pf-idx-total"> / 04</span>
              </span>
            </div>

            <div class="pf-frame-progress-track" aria-hidden="true">
              <span
                class="pf-frame-progress"
                :style="{ transform: `scaleX(${progress})` }"
              />
            </div>

            <div class="pf-frame-stage">
              <div
                v-for="(beat, idx) in BEATS"
                :key="beat.num"
                class="pf-layer"
                :class="{
                  'is-active': activeIdx === idx,
                  'is-prev': idx < activeIdx,
                  'is-next': idx > activeIdx,
                }"
              >
                <div
                  class="pf-pan"
                  :style="{ '--lp': idx === activeIdx ? localP : idx < activeIdx ? 1 : 0 }"
                >
                  <img
                    :src="withBase(beat.img)"
                    :alt="beat.alt"
                    width="1440"
                    height="900"
                    :loading="idx === 0 ? 'eager' : 'lazy'"
                    :fetchpriority="idx === 0 ? 'low' : undefined"
                    decoding="async"
                    class="pf-stage-img"
                  />

                  <div
                    v-for="(pt, pIdx) in beat.hot"
                    :key="`${pt.label}-${idx === activeIdx ? cycle : 0}`"
                    class="pf-hot"
                    :class="`side-${pt.side}`"
                    :style="{ left: `${pt.x}%`, top: `${pt.y}%`, '--i': pIdx }"
                    aria-hidden="true"
                  >
                    <span class="pf-hot-ring" />
                    <span class="pf-hot-chip">{{ pt.label }}</span>
                  </div>
                </div>
              </div>

              <div
                :key="`stamp-${cycle}`"
                class="pf-frame-stamp"
                :class="{ 'is-on': BEATS[activeIdx]?.stamped }"
                aria-hidden="true"
              >
                <span class="pf-stamp-ring" />
                <span>ĐÃ NIÊM PHONG</span>
                <small>SHA-256 · 3/3 ĐẠT</small>
              </div>
            </div>
          </div>

          <div class="pf-story-steps" role="group" aria-label="Chọn màn hình sản phẩm">
            <button
              v-for="(beat, idx) in BEATS"
              :key="beat.num"
              type="button"
              class="pf-step-btn"
              :class="{ 'is-active': activeIdx === idx, 'is-done': idx < activeIdx }"
              :aria-label="`Màn hình ${beat.num}: ${beat.title}`"
              :aria-pressed="activeIdx === idx"
              @click="jumpToBeat(idx)"
            >
              <span class="pf-step-btn-head">
                <span class="pf-step-btn-num">{{ beat.num }}</span>
                <span class="pf-step-btn-lbl">{{ beat.short }}</span>
              </span>
              <span class="pf-step-track" aria-hidden="true">
                <span
                  class="pf-step-fill"
                  :style="{ transform: `scaleX(${stepFill(idx)})` }"
                />
              </span>
            </button>
          </div>
        </div>

        <!-- Scrollytelling chapters -->
        <ol class="pf-beats">
          <li
            v-for="(beat, idx) in BEATS"
            :key="beat.num"
            :ref="(el) => { if (el) beatRefs[idx] = el as HTMLElement }"
            :data-beat="idx"
            class="pf-beat"
            :class="{ 'is-active': activeIdx === idx }"
          >
            <a :href="withBase(beat.link)" class="pf-beat-shot-wrap">
              <img
                :src="withBase(beat.img)"
                :alt="beat.alt"
                width="1440"
                height="900"
                loading="lazy"
                decoding="async"
                class="pf-beat-shot"
              />
              <div
                v-for="(pt, pIdx) in beat.hot"
                :key="`m-${pt.label}`"
                class="pf-hot pf-hot-mobile"
                :class="`side-${pt.side}`"
                :style="{ left: `${pt.x}%`, top: `${pt.y}%`, '--i': pIdx }"
                aria-hidden="true"
              >
                <span class="pf-hot-ring" />
                <span class="pf-hot-chip">{{ pt.label }}</span>
              </div>
            </a>

            <span class="pf-beat-num" aria-hidden="true">{{ beat.num }}</span>

            <div class="pf-beat-kicker">
              <span>{{ beat.num }}</span>
              <span aria-hidden="true">·</span>
              <span>{{ beat.kicker }}</span>
            </div>
            <h3 class="pf-beat-title">{{ beat.title }}</h3>
            <p class="pf-beat-desc">{{ beat.desc }}</p>
            <a :href="withBase(beat.link)" class="pf-link">
              <span class="pf-link-text">{{ beat.linkText }}</span>
              <span class="pf-arrow" aria-hidden="true">→</span>
            </a>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pf-story-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 52px;
  align-items: start;
}

.pf-story-sticky {
  position: sticky;
  top: var(--vp-nav-height, 64px);
  height: calc(100vh - var(--vp-nav-height, 64px));
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
}

.pf-story-glow {
  position: absolute;
  inset: 10% -6%;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--glow, #2563eb) 22%, transparent),
    transparent
  );
  filter: blur(30px);
  transition: background 0.8s ease;
  pointer-events: none;
  z-index: 0;
}

.pf-story-frame {
  position: relative;
  z-index: 1;
  border-radius: var(--pf-r-lg);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  box-shadow:
    0 1px 2px rgba(11, 19, 36, 0.05),
    0 24px 48px -24px rgba(11, 19, 36, 0.24);
  overflow: hidden;
}

.pf-frame-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--pf-border);
  background: var(--pf-surface-soft);
}

.pf-frame-dots {
  display: flex;
  gap: 5px;
  flex: none;
}

.pf-frame-dots span {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--pf-border);
}

.pf-frame-path-slot {
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.pf-frame-path {
  display: block;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  color: var(--pf-slate);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pf-frame-idx {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--pf-brand-deep);
  white-space: nowrap;
  flex: none;
}

.pf-idx-num {
  display: inline-block;
  min-width: 1.4em;
  text-align: right;
}

.pf-idx-total {
  color: var(--pf-muted);
}

.pf-frame-progress-track {
  height: 2px;
  width: 100%;
  background: var(--pf-border);
  overflow: hidden;
}

.pf-frame-progress {
  display: block;
  height: 100%;
  width: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--pf-brand) 0%, var(--pf-amber) 100%);
  will-change: transform;
}

.pf-frame-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 10;
  max-height: calc(100vh - var(--vp-nav-height, 64px) - 160px);
  background: var(--pf-bg);
  overflow: hidden;
}

.pf-stage-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top left;
  display: block;
}

/* Stamp on beat 04 */
.pf-frame-stamp {
  position: absolute;
  right: 20px;
  bottom: 20px;
  z-index: 4;
  padding: 8px 14px;
  border-radius: 8px;
  border: 2px solid var(--pf-amber-ink);
  background: rgba(255, 251, 235, 0.94);
  color: var(--pf-amber-ink);
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  text-align: center;
  box-shadow: 0 12px 24px -12px rgba(11, 19, 36, 0.4);
  opacity: 0;
  transform: scale(1.6) rotate(-14deg);
  pointer-events: none;
}

.pf-frame-stamp span:not(.pf-stamp-ring) {
  display: block;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.06em;
}

.pf-frame-stamp small {
  display: block;
  font-size: 10px;
  font-weight: 700;
}

.pf-stamp-ring {
  position: absolute;
  inset: -6px;
  border-radius: 10px;
  border: 2px solid var(--pf-amber);
  opacity: 0;
  transform: scale(0.6);
  pointer-events: none;
}

.pf-frame-stamp.is-on {
  animation: pf-stamp-drop 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.15s forwards;
}

.pf-frame-stamp.is-on .pf-stamp-ring {
  animation: pf-stamp-ring-pop 0.65s ease-out 0.28s forwards;
}

/* 4-segment stepper */
.pf-story-steps {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.pf-step-btn {
  min-height: 44px;
  padding: 8px 10px 7px;
  border-radius: var(--pf-r-sm);
  border: 1px solid var(--pf-border);
  background: var(--pf-surface);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 7px;
  text-align: left;
  cursor: pointer;
  transition: border-color 180ms ease, background-color 180ms ease;
}

.pf-step-btn.is-active {
  border-color: var(--pf-brand);
}

.pf-step-btn-head {
  display: flex;
  align-items: baseline;
  gap: 6px;
  width: 100%;
  min-width: 0;
}

.pf-step-btn-num {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--pf-muted);
}

.pf-step-btn.is-active .pf-step-btn-num,
.pf-step-btn.is-done .pf-step-btn-num {
  color: var(--pf-brand-deep);
}

.pf-step-btn-lbl {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--pf-slate);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pf-step-btn.is-active .pf-step-btn-lbl {
  color: var(--pf-ink);
}

.pf-step-track {
  display: block;
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: var(--pf-border);
  overflow: hidden;
}

.pf-step-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 999px;
  transform-origin: left center;
  background: var(--pf-brand);
  will-change: transform;
}

/* Hotspots base */
.pf-hot {
  position: absolute;
  z-index: 3;
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.pf-hot-ring {
  position: relative;
  display: block;
  width: 10px;
  height: 10px;
  border-radius: 999px;
  background: var(--pf-brand);
  box-shadow: 0 0 0 2px #ffffff;
}

.pf-hot-ring::before,
.pf-hot-ring::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  border: 2px solid var(--pf-brand);
  opacity: 0;
}

.pf-hot-chip {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 4px 10px;
  border-radius: 7px;
  border: 1px solid var(--pf-border);
  background: rgba(255, 255, 255, 0.96);
  color: #0b1324;
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  box-shadow: 0 8px 20px -10px rgba(11, 19, 36, 0.35);
}

.pf-hot-chip::before {
  content: '';
  position: absolute;
  top: 50%;
  width: 14px;
  height: 1px;
  background: var(--pf-brand);
}

.pf-hot.side-right .pf-hot-chip {
  left: calc(100% + 14px);
}

.pf-hot.side-right .pf-hot-chip::before {
  right: 100%;
}

.pf-hot.side-left .pf-hot-chip {
  right: calc(100% + 14px);
}

.pf-hot.side-left .pf-hot-chip::before {
  left: 100%;
}

/* Beats column */
.pf-beats {
  margin: 0;
  padding: 0;
  list-style: none;
}

.pf-beat {
  position: relative;
  min-height: calc(100vh - var(--vp-nav-height, 64px));
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 32px 0;
}

.pf-beat-num {
  position: absolute;
  top: calc(50% - 1.55em);
  left: -4px;
  z-index: 0;
  font-family: 'Be Vietnam Pro', ui-sans-serif, system-ui, sans-serif;
  font-size: 120px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.05em;
  color: transparent;
  -webkit-text-stroke: 1.5px var(--pf-border);
  opacity: 0.5;
  pointer-events: none;
  user-select: none;
  transition: opacity 0.5s ease, -webkit-text-stroke-color 0.5s ease;
}

.pf-beat.is-active .pf-beat-num {
  opacity: 1;
  -webkit-text-stroke-color: color-mix(in srgb, var(--pf-brand) 28%, transparent);
}

.pf-beat-shot-wrap {
  display: none;
}

.pf-beat-kicker,
.pf-beat-title,
.pf-beat-desc,
.pf-beat .pf-link {
  position: relative;
  z-index: 1;
}

.pf-beat-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pf-brand-deep);
  margin-bottom: 10px;
}

.pf-beat-title {
  margin: 0;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.22;
  color: var(--pf-ink);
  transition: color 160ms ease;
}

@media (hover: hover) and (pointer: fine) {
  .pf-beat:hover .pf-link-text {
    background-size: 100% 1.5px;
  }

  .pf-beat:hover .pf-arrow {
    transform: translateX(3px);
  }

  .pf-beat:hover .pf-beat-title {
    color: var(--pf-brand-deep);
  }
}

.pf-beat-desc {
  margin: 12px 0 14px;
  font-size: 16px;
  line-height: 1.62;
  color: var(--pf-slate);
  max-width: 44ch;
}

@media (max-width: 959px) {
  .pf-story-grid {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .pf-story-sticky,
  .pf-beat-num {
    display: none;
  }

  .pf-beats {
    display: grid;
    gap: 36px;
  }

  .pf-beat {
    min-height: auto;
    padding: 0;
  }

  .pf-beat-shot-wrap {
    position: relative;
    display: block;
    border-radius: var(--pf-r-lg);
    border: 1px solid var(--pf-border);
    overflow: hidden;
    margin-bottom: 16px;
    background: var(--pf-surface);
  }

  .pf-beat-shot {
    width: 100%;
    height: auto;
    display: block;
    transition: transform 500ms var(--pf-ease);
  }

  .pf-hot-mobile .pf-hot-chip {
    max-width: 46vw;
    white-space: normal;
  }

  @media (hover: hover) and (pointer: fine) {
    .pf-beat-shot-wrap:hover .pf-beat-shot {
      transform: scale(1.025);
    }
  }
}

@media (max-width: 479px) {
  .pf-hot-mobile .pf-hot-chip {
    display: none;
  }
}
</style>

<style>
/* Non-scoped motion & dark overrides for StorySection (avoids Vue :global() selector drop) */
.pf-home .pf-layer {
  position: absolute;
  inset: 0;
  z-index: 1;
  clip-path: inset(100% 0 0 0);
  transition:
    clip-path 0.8s cubic-bezier(0.65, 0, 0.35, 1),
    transform 0.8s var(--pf-ease),
    opacity 0.6s ease 0.2s;
  will-change: clip-path, transform, opacity;
}

.pf-home .pf-layer.is-active {
  clip-path: inset(0 0 0 0);
  z-index: 3;
  transform: none;
  opacity: 1;
}

.pf-home .pf-layer.is-prev {
  clip-path: inset(0 0 0 0);
  transform: scale(0.94);
  opacity: 0;
  z-index: 2;
}

.pf-home .pf-pan {
  position: absolute;
  inset: 0;
  transform-origin: 18% 0;
  transform: scale(1.04) translate3d(0, calc(var(--lp, 0) * -3.5%), 0);
  transition: transform 0.25s linear;
  will-change: transform;
}

/* Frame bar text swap */
.pf-swap-enter-active,
.pf-swap-leave-active {
  transition: opacity 220ms ease, transform 220ms var(--pf-ease);
}

.pf-swap-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.pf-swap-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* Dark overrides */
.dark .pf-home .pf-frame-stamp {
  border-color: var(--pf-amber);
  background: rgba(15, 23, 42, 0.92);
  color: var(--pf-amber);
}

.dark .pf-home .pf-hot-chip {
  background: rgba(15, 23, 42, 0.94);
  color: var(--pf-ink);
  border-color: var(--pf-border);
}

@media (prefers-reduced-motion: no-preference) {
  .pf-home .pf-story-glow {
    animation: pf-glow-drift 9s ease-in-out infinite alternate;
  }

  .pf-home .pf-layer.is-active .pf-hot-ring::before,
  .pf-home .pf-hot-mobile .pf-hot-ring::before {
    animation: pf-hot-pulse 2.4s ease-out infinite;
  }

  .pf-home .pf-layer.is-active .pf-hot-ring::after,
  .pf-home .pf-hot-mobile .pf-hot-ring::after {
    animation: pf-hot-pulse 2.4s ease-out 1.2s infinite;
  }

  html.pf-js .pf-home .pf-hot:not(.pf-hot-mobile) {
    opacity: 0;
    transform: translate(-50%, -50%) translateY(6px) scale(0.96);
  }

  html.pf-js .pf-home .pf-layer.is-active .pf-hot:not(.pf-hot-mobile) {
    opacity: 1;
    transform: translate(-50%, -50%);
    animation: pf-hot-in 0.5s var(--pf-ease) both;
    animation-delay: calc(0.35s + var(--i, 0) * 0.18s);
  }
}

@media (min-width: 960px) and (prefers-reduced-motion: no-preference) {
  html.pf-js .pf-home .pf-beat .pf-beat-kicker,
  html.pf-js .pf-home .pf-beat .pf-beat-title,
  html.pf-js .pf-home .pf-beat .pf-beat-desc,
  html.pf-js .pf-home .pf-beat .pf-link {
    opacity: 0.72;
    transform: translateY(14px);
    transition: opacity 0.5s ease, transform 0.6s var(--pf-ease);
  }

  html.pf-js .pf-home .pf-beat.is-active .pf-beat-kicker {
    opacity: 1;
    transform: none;
    transition-delay: 0ms;
  }

  html.pf-js .pf-home .pf-beat.is-active .pf-beat-title {
    opacity: 1;
    transform: none;
    transition-delay: 70ms;
  }

  html.pf-js .pf-home .pf-beat.is-active .pf-beat-desc {
    opacity: 1;
    transform: none;
    transition-delay: 140ms;
  }

  html.pf-js .pf-home .pf-beat.is-active .pf-link {
    opacity: 1;
    transform: none;
    transition-delay: 210ms;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pf-home .pf-layer {
    clip-path: none !important;
    transition: none !important;
    opacity: 0;
    transform: none !important;
  }

  .pf-home .pf-layer.is-active {
    opacity: 1;
  }

  .pf-home .pf-pan {
    transform: none !important;
  }
}

@keyframes pf-glow-drift {
  from {
    transform: translate3d(-10px, -6px, 0);
  }
  to {
    transform: translate3d(12px, 8px, 0);
  }
}

@keyframes pf-hot-pulse {
  0% {
    transform: scale(1);
    opacity: 0.75;
  }
  100% {
    transform: scale(2.6);
    opacity: 0;
  }
}

@keyframes pf-hot-in {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) translateY(6px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%);
  }
}

@keyframes pf-stamp-ring-pop {
  0% {
    opacity: 0.8;
    transform: scale(0.6);
  }
  100% {
    opacity: 0;
    transform: scale(1.8);
  }
}
</style>
