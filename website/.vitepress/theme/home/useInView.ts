// SPDX-License-Identifier: Apache-2.0
import { ref, onMounted, onBeforeUnmount, type Ref } from 'vue'

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export interface InViewOptions {
  threshold?: number | number[]
  once?: boolean
  rootMargin?: string
}

export function useInView(
  target: Ref<HTMLElement | null>,
  options: InViewOptions = {},
): Ref<boolean> {
  const { threshold = 0.2, once = false, rootMargin = '0px' } = options
  const inView = ref(false)
  let observer: IntersectionObserver | null = null

  onMounted(() => {
    const el = target.value
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      inView.value = true
      return
    }
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) {
          inView.value = true
          if (once && observer) {
            observer.disconnect()
            observer = null
          }
        } else if (!once) {
          inView.value = false
        }
      },
      { threshold, rootMargin },
    )
    observer.observe(el)
  })

  onBeforeUnmount(() => {
    if (observer) {
      observer.disconnect()
      observer = null
    }
  })

  return inView
}

export interface ScrollProgressOptions {
  range?: 'center' | 'enter'
}

export function useScrollProgress(
  target: Ref<HTMLElement | null>,
  options: ScrollProgressOptions = {},
): Ref<number> {
  const { range = 'center' } = options
  // Start at 1 for SSR / no-JS / reduced-motion final state
  const progress = ref(1)
  let observer: IntersectionObserver | null = null
  let rafId = 0
  let listening = false

  function compute() {
    rafId = 0
    const el = target.value
    if (!el) return
    if (prefersReducedMotion()) {
      progress.value = 1
      return
    }
    const rect = el.getBoundingClientRect()
    const vh = window.innerHeight || 900
    if (range === 'enter') {
      const start = vh
      const travel = Math.max(120, Math.min(rect.height, vh * 0.55))
      const raw = (start - rect.top) / travel
      progress.value = Math.min(1, Math.max(0, raw))
    } else {
      const start = vh * 0.86
      const end = vh * 0.28
      const raw = (start - rect.top) / Math.max(1, start - end)
      progress.value = Math.min(1, Math.max(0, raw))
    }
  }

  function onScroll() {
    if (!rafId) rafId = window.requestAnimationFrame(compute)
  }

  function startListening() {
    if (listening) return
    listening = true
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    compute()
  }

  function stopListening() {
    if (!listening) return
    listening = false
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onScroll)
    if (rafId) {
      window.cancelAnimationFrame(rafId)
      rafId = 0
    }
  }

  onMounted(() => {
    const el = target.value
    if (!el) return
    if (prefersReducedMotion()) {
      progress.value = 1
      return
    }
    compute()
    if (typeof IntersectionObserver === 'undefined') {
      startListening()
      return
    }
    observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) startListening()
        else {
          compute()
          stopListening()
        }
      },
      { rootMargin: '220px 0px 220px 0px' },
    )
    observer.observe(el)
  })

  onBeforeUnmount(() => {
    stopListening()
    if (observer) {
      observer.disconnect()
      observer = null
    }
  })

  return progress
}
