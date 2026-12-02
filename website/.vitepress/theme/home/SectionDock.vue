<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { prefersReducedMotion } from './useInView.ts'

const ITEMS = [
  { id: 'mo-dau', label: 'Mở đầu' },
  { id: 'quy-trinh', label: 'Quy trình' },
  { id: 'man-hinh', label: 'Vận hành' },
  { id: 'nang-luc', label: 'Năng lực' },
  { id: 'cai-dat', label: 'Cài đặt' },
  { id: 'mo-rong', label: 'Mở rộng' },
] as const

const dockRef = ref<HTMLElement | null>(null)
const visible = ref(false)
const activeId = ref<string>('mo-dau')
const linkRefs = ref<Record<string, HTMLAnchorElement>>({})
const thumbX = ref(0)
const thumbW = ref(0)

let heroObserver: IntersectionObserver | null = null
let secObserver: IntersectionObserver | null = null

function updateThumb() {
  const el = linkRefs.value[activeId.value]
  if (!el) return
  thumbX.value = el.offsetLeft
  thumbW.value = el.offsetWidth
}

function releaseDockFocus() {
  const active = document.activeElement
  if (active instanceof HTMLElement && dockRef.value?.contains(active)) {
    active.blur()
  }
}

function scrollToSection(id: string) {
  const target = document.getElementById(id)
  if (!target) return
  activeId.value = id
  updateThumb()
  target.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  })
  if (id === 'mo-dau') {
    const prevTabIndex = target.getAttribute('tabindex')
    target.setAttribute('tabindex', '-1')
    target.focus({ preventScroll: true })
    target.addEventListener(
      'blur',
      () => {
        if (prevTabIndex === null) target.removeAttribute('tabindex')
        else target.setAttribute('tabindex', prevTabIndex)
      },
      { once: true },
    )
  }
}

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return

  const hero = document.getElementById('mo-dau')
  if (hero) {
    heroObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        const nextVisible = !entry.isIntersecting
        if (!nextVisible) releaseDockFocus()
        visible.value = nextVisible
        if (nextVisible) {
          void nextTick(() => updateThumb())
        }
      },
      { threshold: 0.12 },
    )
    heroObserver.observe(hero)
  }

  secObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const id = entry.target.id
        if (id) {
          activeId.value = id
          updateThumb()
        }
      }
    },
    { rootMargin: '-45% 0px -45% 0px', threshold: 0 },
  )

  for (const item of ITEMS) {
    const el = document.getElementById(item.id)
    if (el) secObserver.observe(el)
  }

  window.addEventListener('resize', updateThumb, { passive: true })
  void nextTick(() => updateThumb())
})

onBeforeUnmount(() => {
  if (heroObserver) {
    heroObserver.disconnect()
    heroObserver = null
  }
  if (secObserver) {
    secObserver.disconnect()
    secObserver = null
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updateThumb)
  }
})
</script>

<template>
  <nav
    ref="dockRef"
    class="pf-dock"
    :class="{ 'is-visible': visible }"
    aria-label="Mục trên trang"
    :aria-hidden="!visible"
    :inert="!visible"
  >
    <div class="pf-dock-inner">
      <span
        v-if="thumbW > 0"
        class="pf-dock-thumb"
        :style="{ transform: `translateX(${thumbX}px) scaleX(${thumbW / 100})` }"
        aria-hidden="true"
      />
      <a
        v-for="item in ITEMS"
        :key="item.id"
        :ref="(el) => { if (el) linkRefs[item.id] = el as HTMLAnchorElement }"
        :href="`#${item.id}`"
        class="pf-dock-link"
        :class="{ 'is-active': activeId === item.id }"
        :tabindex="visible ? 0 : -1"
        :aria-current="activeId === item.id ? 'true' : undefined"
        @click.prevent="scrollToSection(item.id)"
      >
        {{ item.label }}
      </a>
    </div>
  </nav>
</template>

<style scoped>
.pf-dock {
  display: none;
}

@media (min-width: 1024px) {
  .pf-dock {
    display: block;
    position: fixed;
    left: 50%;
    bottom: 16px;
    z-index: 30;
    transform: translate3d(-50%, calc(100% + 28px), 0);
    opacity: 0;
    pointer-events: none;
    transition: transform 320ms var(--pf-ease), opacity 240ms ease;
  }

  .pf-dock.is-visible {
    transform: translate3d(-50%, 0, 0);
    opacity: 1;
    pointer-events: auto;
  }

  .pf-dock-inner {
    position: relative;
    display: inline-flex;
    align-items: center;
    padding: 4px;
    border-radius: 12px;
    border: 1px solid var(--pf-border);
    background: rgba(255, 255, 255, 0.86);
    -webkit-backdrop-filter: saturate(1.4) blur(12px);
    backdrop-filter: saturate(1.4) blur(12px);
    box-shadow: 0 14px 36px -14px rgba(11, 19, 36, 0.28);
  }

  .pf-dock-thumb {
    position: absolute;
    left: 0;
    top: 4px;
    bottom: 4px;
    width: 100px;
    border-radius: 8px;
    background: var(--pf-brand-fill);
    transform-origin: left center;
    transition: transform 240ms var(--pf-ease);
    pointer-events: none;
  }

  .pf-dock-link {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 14px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 700;
    color: var(--pf-slate);
    white-space: nowrap;
    transition: color 180ms ease;
  }

  .pf-dock-link.is-active {
    color: #ffffff;
  }

  @media (hover: hover) and (pointer: fine) {
    .pf-dock-link:not(.is-active):hover {
      color: var(--pf-ink);
    }
  }
}
</style>

<style>
@media (min-width: 1024px) {
  .dark .pf-home .pf-dock-inner {
    background: rgba(15, 23, 42, 0.86);
    box-shadow: 0 16px 40px -14px rgba(0, 0, 0, 0.65);
  }
}
</style>
